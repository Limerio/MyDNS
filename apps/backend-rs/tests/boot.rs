//! Runs the real binary, as systemd or Docker would.
#![cfg(unix)]

use std::{
    ffi::OsStr,
    io::{BufRead, BufReader, Read, Write},
    net::TcpStream,
    os::unix::ffi::OsStrExt,
    process::{Child, ChildStdout, Command, Stdio},
};

struct Server {
    child: Child,
    logs: BufReader<ChildStdout>,
}

impl Server {
    fn start<V: AsRef<OsStr> + Copy>(vars: &[(&str, V)]) -> Self {
        let mut child = Command::new(env!("CARGO_BIN_EXE_mydns"))
            .env_clear()
            .envs(vars.iter().copied())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let logs = BufReader::new(child.stdout.take().unwrap());
        Self { child, logs }
    }

    fn terminate(&mut self) {
        let pid = self.child.id().to_string();
        assert!(Command::new("kill").arg(pid).status().unwrap().success());
        self.logs_until("stopped");
        assert!(self.child.wait().unwrap().success());
    }

    /// Reads logs until a line contains `needle`, returning everything read.
    fn logs_until(&mut self, needle: &str) -> String {
        let mut seen = String::new();
        loop {
            let start = seen.len();
            let read = self.logs.read_line(&mut seen).unwrap();
            assert_ne!(read, 0, "exited before logging {needle:?}:\n{seen}");
            if seen[start..].contains(needle) {
                return seen;
            }
        }
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[test]
fn boots_on_sqlite_serves_health_and_stops_on_sigterm() {
    let dir = tempfile::tempdir().unwrap();
    let data_dir = dir.path().join("data");
    let mut server = Server::start(&[
        ("HTTP_PORT", "0"),
        ("DNS_PORT", "0"),
        ("DNS_BIND", "127.0.0.1"),
        ("DATA_DIR", data_dir.to_str().unwrap()),
        ("ADMIN_PASSWORD", "hunter2"),
    ]);

    let logs = server.logs_until("http server listening");
    assert!(logs.contains("backend=sqlite"), "{logs}");
    assert!(
        logs.contains("JWT_SECRET is a public example value"),
        "{logs}"
    );
    assert!(!logs.contains("hunter2"), "{logs}");
    assert!(data_dir.join("mydns.db").exists());

    let port = logs.trim_end().rsplit(':').next().unwrap();
    let mut stream = TcpStream::connect(format!("127.0.0.1:{port}")).unwrap();
    stream
        .write_all(b"GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
        .unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).unwrap();
    assert!(response.starts_with("HTTP/1.1 200 OK"), "{response}");

    server.terminate();
}

#[test]
fn sigterm_stops_it_while_the_database_does_not_answer() {
    let mut server = Server::start(&[
        ("DB_BACKEND", "mongodb"),
        ("MONGODB_URI", "mongodb://127.0.0.1:1/mydns"),
    ]);

    server.logs_until("starting");
    server.terminate();
}

#[test]
fn a_value_that_is_not_unicode_is_refused() {
    let password = OsStr::from_bytes(b"caf\xe9");
    let mut server = Server::start(&[("ADMIN_PASSWORD", password)]);

    let logs = server.logs_until("ERROR");
    assert!(logs.contains("ADMIN_PASSWORD"), "{logs}");
    assert_eq!(server.child.wait().unwrap().code(), Some(1));
}

#[test]
fn invalid_configuration_exits_with_the_reason() {
    let mut server = Server::start(&[("DB_BACKEND", "mysql")]);

    let logs = server.logs_until("ERROR");
    assert!(logs.contains("DB_BACKEND"), "{logs}");
    assert_eq!(server.child.wait().unwrap().code(), Some(1));
}

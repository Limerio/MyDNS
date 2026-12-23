use std::{
    io::{self, IsTerminal},
    process::ExitCode,
};

use mydns::{
    app::{App, BoxError},
    config::Config,
};
use tokio::signal;
use tracing::{error, info, warn};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> ExitCode {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .with_ansi(io::stdout().is_terminal())
        .init();

    match run().await {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            error!(%err, "fatal error");
            ExitCode::FAILURE
        }
    }
}

async fn run() -> Result<(), BoxError> {
    // Before anything slow: a database that does not answer can hold up startup.
    let mut shutdown = Box::pin(shutdown_signal()?);

    let config = Config::from_env()?;
    info!(
        version = env!("CARGO_PKG_VERSION"),
        dns_addr = %config.dns_addr,
        http_port = config.http_port,
        data_dir = %config.data_dir.display(),
        "starting"
    );
    for warning in &config.warnings {
        warn!("{warning}");
    }

    let app = tokio::select! {
        app = App::start(&config) => app?,
        () = &mut shutdown => {
            info!("stopped");
            return Ok(());
        }
    };
    shutdown.await;
    app.stop().await;
    info!("stopped");
    Ok(())
}

/// Installs the handlers right away and returns a future that resolves on
/// Ctrl-C, or on the SIGTERM that systemd and Docker send.
fn shutdown_signal() -> io::Result<impl Future<Output = ()> + Send + 'static> {
    #[cfg(unix)]
    {
        use signal::unix::{SignalKind, signal};
        let mut sigint = signal(SignalKind::interrupt())?;
        let mut sigterm = signal(SignalKind::terminate())?;
        Ok(async move {
            tokio::select! {
                _ = sigint.recv() => {}
                _ = sigterm.recv() => {}
            }
        })
    }
    #[cfg(not(unix))]
    Ok(async {
        let _ = signal::ctrl_c().await;
    })
}

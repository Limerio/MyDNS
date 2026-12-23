use std::{
    error::Error,
    io::{self, IsTerminal},
    net::Ipv4Addr,
    process::ExitCode,
    sync::Arc,
};

use mydns::{
    api,
    blocklists::Blocklists,
    config::Config,
    db,
    dns::{Engine, Server},
    filter::{Filter, RuleSet},
};
use tokio::{
    net::TcpListener,
    signal,
    sync::{mpsc, oneshot},
};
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

async fn run() -> Result<(), Box<dyn Error + Send + Sync>> {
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

    let storage = tokio::select! {
        storage = db::connect(&config.database) => storage?,
        () = &mut shutdown => {
            info!("stopped");
            return Ok(());
        }
    };
    let settings = db::seed(
        &*storage,
        &config.admin_username,
        config.admin_password.expose(),
    )
    .await?;
    info!(backend = %config.database.backend(), "storage ready");

    let filter = Arc::new(Filter::default());
    filter.set_rules(RuleSet::new(&storage.rules(None).await?));
    let blocklists = Blocklists::new(storage.clone(), filter.clone(), &config.data_dir)?;
    blocklists.load().await?;

    let (events, _) = mpsc::channel(1);
    let check = move |domain: &str| filter.check(domain).reason;
    let engine = Arc::new(Engine::new(settings, Box::new(check), events));
    let dns = Server::bind(config.dns_addr)
        .await
        .map_err(|err| format!("cannot listen for DNS on {}: {err}", config.dns_addr))?;
    info!(addr = %dns.address(), "dns server listening");
    let (stop, stopped) = oneshot::channel::<()>();
    let dns = tokio::spawn(dns.run(engine, async {
        let _ = stopped.await;
    }));
    let schedule = tokio::spawn(async move { blocklists.run_schedule().await });

    let listener = TcpListener::bind((Ipv4Addr::UNSPECIFIED, config.http_port)).await?;
    info!(addr = %listener.local_addr()?, "http server listening");
    axum::serve(listener, api::router(storage.clone()))
        .with_graceful_shutdown(shutdown)
        .await?;

    schedule.abort();
    let _ = stop.send(());
    dns.await?;
    storage.close().await;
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

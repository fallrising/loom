//! `loom-core` — backend runtime for Loom. Shared by all B-tracks.
//!
//! Each B-track owns one or more module subtrees declared below. The rule
//! for editing this file is **append-only**: a track adds its own `pub mod
//! xxx;` line and never touches another track's line. See `README.md` for
//! the full coordination rule.

// B1 (P0 risk #1 — re-attach fidelity)
pub mod pty;
pub mod session_store;

// B2 (P0 risk #2 — fs echo-loop / save-doesn't-overwrite)
pub mod fs;

// V (vertical slice): Tauri shell wiring B1/B2 to a real window.
pub mod ipc;

// B3 appends `pub mod mcp;` and `pub mod gate;`.
// B4 appends `pub mod ai;`.
// D1 appends `pub mod plugin;`.

use std::sync::Arc;

/// Entry point invoked by `src/main.rs`. Initializes tracing, the
/// `PtyManager` with Tauri-backed sinks, and starts the desktop shell.
pub fn run() {
    init_tracing();

    // PtySession internally calls `tokio::task::spawn_blocking` and
    // `tokio::spawn`. Tauri commands run on Tauri's async runtime by
    // default, which isn't tokio — so we install a multi-threaded tokio
    // runtime as Tauri's runtime up-front. The runtime is intentionally
    // leaked: it must outlive the entire app.
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("build tokio runtime");
    tauri::async_runtime::set(rt.handle().clone());
    std::mem::forget(rt);

    tauri::Builder::default()
        .setup(|app| {
            use tauri::Manager;
            let handle = app.handle().clone();
            let batch_sink = Arc::new(ipc::TauriBatchSink::new(handle.clone()));
            let event_sink = Arc::new(ipc::TauriEventSink::new(handle.clone()));
            let pty = Arc::new(pty::PtyManager::new(batch_sink, event_sink));
            handle.manage(ipc::commands::AppState { pty });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ipc::commands::pty_spawn,
            ipc::commands::pty_kill,
            ipc::commands::pty_resize,
            ipc::commands::pty_write_stdin,
            ipc::commands::pty_subscribe,
            ipc::commands::pty_detach,
            ipc::commands::pty_list_sessions,
            ipc::commands::pty_session_meta,
            ipc::commands::home_dir,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Loom");
}

fn init_tracing() {
    use tracing_subscriber::EnvFilter;
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    let _ = tracing_subscriber::fmt().with_env_filter(filter).try_init();
}

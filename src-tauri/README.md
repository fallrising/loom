# `src-tauri/` — reserved

This directory is the future home of the Tauri Rust app and the `loom-core`
crate. A0 does **not** populate it.

Population order:

- **B1** writes `src-tauri/src/pty/**` + `src-tauri/src/session_store/**`.
- **B2** writes `src-tauri/src/fs/**`.
- **B3** writes `src-tauri/src/mcp/**` + `src-tauri/src/gate/**`.
- **B4** writes `src-tauri/src/ai/**`.
- **D1** writes `src-tauri/src/plugin/**`.

When B1 starts, add `src-tauri` to the workspace members in the root
`Cargo.toml`. Until then, leaving it empty keeps `cargo build` fast and the
contract surface unambiguous.

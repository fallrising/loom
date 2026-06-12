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

// B3 appends `pub mod mcp;` and `pub mod gate;`.
// B4 appends `pub mod ai;`.
// D1 appends `pub mod plugin;`.

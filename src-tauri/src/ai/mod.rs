//! AI bridge — Anthropic API client + streaming infrastructure.
//!
//! v1 scope (see chat history for full design rationale):
//! - Text completion only (no tool use, no agentic loop — those layer
//!   onto B3's approve gate).
//! - One in-flight request per session via cancellable token.
//! - System prompt cached via `cache_control: ephemeral` for repeat
//!   calls within the 5-minute TTL.
//! - Streamed via SSE so the user can cancel mid-response and stop
//!   spending output tokens.
//!
//! The actual Tauri command surface lives in `crate::ipc::ai_commands`.

pub mod client;
pub mod error;
pub mod service;

pub use error::{AiError, AiResult};
pub use service::{AiChunk, AiRequestId, AiService, AiStatus};

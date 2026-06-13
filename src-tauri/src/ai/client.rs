//! Anthropic API client. Streams `messages.create` responses as a stream
//! of text deltas; everything else (usage stats, stop reason) is parsed
//! and surfaced separately.
//!
//! Token-economy choices baked in here:
//!   - `system` prompt carries `cache_control: ephemeral` so repeat calls
//!     within the 5-minute TTL pay 10% on the cached portion.
//!   - We don't cache user `messages` content because doc bodies change
//!     between calls.
//!   - `stream: true` + cancellation lets the user kill output mid-flight.
//!
//! TODO(multi-provider): extract a `Provider` trait covering (a) auth
//! header + request body shape, (b) SSE event parsing. OpenAI and
//! DeepSeek use the OpenAI chat-completions stream format with
//! `Authorization: Bearer …` instead of `x-api-key`. The split is
//! mostly mechanical — about 30 lines move into a trait — but YAGNI'd
//! for v1 since the user only has one provider on the way.

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};

use super::error::{AiError, AiResult};

const API_URL: &str = "https://api.anthropic.com/v1/messages";
const API_VERSION: &str = "2023-06-01";
/// Required header for the prompt-caching feature.
const CACHE_BETA: &str = "prompt-caching-2024-07-31";

#[derive(Debug, Clone)]
pub struct AnthropicConfig {
    pub api_key: String,
    pub model: String,
    pub system_prompt: String,
    pub max_tokens: u32,
}

#[derive(Debug, Clone)]
pub struct CompletionRequest {
    /// The user's instruction.
    pub prompt: String,
    /// Verbatim document the assistant should ground its answer in. May
    /// be empty when the user is asking a standalone question.
    pub context_doc: Option<String>,
}

#[derive(Debug, Clone)]
pub enum StreamEvent {
    /// A piece of text the assistant just produced.
    TextDelta(String),
    /// Final usage stats (when Anthropic sends them). Present even when
    /// the request stops early due to max_tokens.
    Usage(Usage),
    /// Terminal event — stream is done (either naturally or aborted).
    Done,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Usage {
    #[serde(default)]
    pub input_tokens: u32,
    #[serde(default)]
    pub output_tokens: u32,
    /// Tokens that were served from cache (cheaper).
    #[serde(default)]
    pub cache_read_input_tokens: u32,
    /// Tokens that were written to cache on this call.
    #[serde(default)]
    pub cache_creation_input_tokens: u32,
}

// ── Request/response shapes ────────────────────────────────────────────

#[derive(Serialize)]
struct RequestBody<'a> {
    model: &'a str,
    max_tokens: u32,
    stream: bool,
    system: Vec<SystemBlock<'a>>,
    messages: Vec<Message<'a>>,
}

#[derive(Serialize)]
struct SystemBlock<'a> {
    #[serde(rename = "type")]
    block_type: &'a str,
    text: &'a str,
    cache_control: CacheControl,
}

#[derive(Serialize)]
struct CacheControl {
    #[serde(rename = "type")]
    cc_type: &'static str,
}

#[derive(Serialize)]
struct Message<'a> {
    role: &'a str,
    content: Vec<ContentBlock<'a>>,
}

#[derive(Serialize)]
struct ContentBlock<'a> {
    #[serde(rename = "type")]
    block_type: &'a str,
    text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    cache_control: Option<CacheControl>,
}

// ── SSE event payloads ─────────────────────────────────────────────────

#[derive(Deserialize)]
#[serde(tag = "type")]
enum SseEvent {
    #[serde(rename = "message_start")]
    MessageStart { message: MessageStartPayload },
    #[serde(rename = "content_block_delta")]
    ContentBlockDelta { delta: ContentDelta },
    #[serde(rename = "message_delta")]
    MessageDelta { usage: Option<Usage> },
    #[serde(rename = "message_stop")]
    MessageStop,
    #[serde(rename = "error")]
    Error { error: ApiErrorPayload },
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
struct MessageStartPayload {
    #[serde(default)]
    usage: Option<Usage>,
}

#[derive(Deserialize)]
#[serde(tag = "type")]
enum ContentDelta {
    #[serde(rename = "text_delta")]
    TextDelta { text: String },
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
struct ApiErrorPayload {
    message: String,
}

// ── Streamer ───────────────────────────────────────────────────────────

pub struct Streamer {
    cfg: AnthropicConfig,
}

impl Streamer {
    #[must_use]
    pub fn new(cfg: AnthropicConfig) -> Self {
        Self { cfg }
    }

    /// Drive a streamed completion to completion, invoking `on_event`
    /// once per logical `StreamEvent`. Honors the supplied `cancel`
    /// future: when it resolves the stream is dropped and the function
    /// returns `Err(AiError::Cancelled)`.
    pub async fn stream<E>(
        &self,
        req: CompletionRequest,
        cancel_token: tokio_util::sync::CancellationToken,
        request_id: String,
        mut on_event: E,
    ) -> AiResult<Usage>
    where
        E: FnMut(StreamEvent),
    {
        let user_text = build_user_message(&req);
        let body = RequestBody {
            model: &self.cfg.model,
            max_tokens: self.cfg.max_tokens,
            stream: true,
            system: vec![SystemBlock {
                block_type: "text",
                text: &self.cfg.system_prompt,
                cache_control: CacheControl {
                    cc_type: "ephemeral",
                },
            }],
            messages: vec![Message {
                role: "user",
                content: vec![ContentBlock {
                    block_type: "text",
                    text: user_text,
                    cache_control: None,
                }],
            }],
        };

        let client = reqwest::Client::builder().build()?;
        let resp = tokio::select! {
            r = client
                .post(API_URL)
                .header("x-api-key", &self.cfg.api_key)
                .header("anthropic-version", API_VERSION)
                .header("anthropic-beta", CACHE_BETA)
                .header("content-type", "application/json")
                .json(&body)
                .send() => r?,
            () = cancel_token.cancelled() => return Err(AiError::Cancelled(request_id)),
        };

        if !resp.status().is_success() {
            let status = resp.status().as_u16();
            let body = resp.text().await.unwrap_or_default();
            return Err(AiError::Api { status, body });
        }

        let mut byte_stream = resp.bytes_stream();
        let mut buf = String::new();
        let mut usage = Usage::default();

        loop {
            tokio::select! {
                chunk = byte_stream.next() => {
                    let Some(chunk) = chunk else { break };
                    let bytes = chunk?;
                    buf.push_str(&String::from_utf8_lossy(&bytes));
                    while let Some(idx) = buf.find("\n\n") {
                        let event_str: String = buf.drain(..=idx + 1).collect();
                        if let Some(payload) = extract_data_payload(&event_str) {
                            match serde_json::from_str::<SseEvent>(&payload) {
                                Ok(SseEvent::MessageStart { message }) => {
                                    if let Some(u) = message.usage {
                                        usage = merge_usage(&usage, &u);
                                    }
                                }
                                Ok(SseEvent::ContentBlockDelta {
                                    delta: ContentDelta::TextDelta { text },
                                }) => on_event(StreamEvent::TextDelta(text)),
                                Ok(SseEvent::MessageDelta { usage: Some(u) }) => {
                                    usage = merge_usage(&usage, &u);
                                }
                                Ok(SseEvent::Error { error }) => {
                                    return Err(AiError::Stream(error.message));
                                }
                                // Remaining no-op variants: ContentBlockDelta
                                // with non-text content, MessageDelta without
                                // usage, MessageStop, Other.
                                Ok(_) => {}
                                Err(e) => {
                                    return Err(AiError::Stream(format!(
                                        "parse SSE event: {e}; payload={payload}"
                                    )));
                                }
                            }
                        }
                    }
                }
                () = cancel_token.cancelled() => {
                    return Err(AiError::Cancelled(request_id));
                }
            }
        }

        on_event(StreamEvent::Usage(usage.clone()));
        on_event(StreamEvent::Done);
        Ok(usage)
    }
}

/// Pull the `data:` line(s) out of an SSE event. Returns `None` for
/// keep-alives / event-only lines.
fn extract_data_payload(event: &str) -> Option<String> {
    let mut out = String::new();
    for line in event.lines() {
        if let Some(rest) = line.strip_prefix("data:") {
            if !out.is_empty() {
                out.push('\n');
            }
            out.push_str(rest.trim_start());
        }
    }
    if out.is_empty() {
        None
    } else {
        Some(out)
    }
}

fn build_user_message(req: &CompletionRequest) -> String {
    match &req.context_doc {
        Some(doc) if !doc.trim().is_empty() => {
            format!(
                "The following is the user's current document:\n\n---\n{doc}\n---\n\nUser's instruction:\n{}",
                req.prompt
            )
        }
        _ => req.prompt.clone(),
    }
}

fn merge_usage(a: &Usage, b: &Usage) -> Usage {
    Usage {
        input_tokens: a.input_tokens.max(b.input_tokens),
        output_tokens: a.output_tokens + b.output_tokens,
        cache_read_input_tokens: a.cache_read_input_tokens.max(b.cache_read_input_tokens),
        cache_creation_input_tokens: a
            .cache_creation_input_tokens
            .max(b.cache_creation_input_tokens),
    }
}

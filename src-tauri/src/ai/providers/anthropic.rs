//! Anthropic provider — /v1/messages with prompt caching beta. The
//! system prompt is wrapped in a `cache_control: ephemeral` block so
//! repeat calls within the 5-minute TTL pay 10% on the cached portion.

use serde::{Deserialize, Serialize};

use crate::ai::error::AiError;
use crate::ai::provider::{
    CompletionInput, PreparedRequest, Provider, ProviderConfig, ProviderKind, StreamEvent,
    Usage as ProviderUsage,
};

const API_URL: &str = "https://api.anthropic.com/v1/messages";
const API_VERSION: &str = "2023-06-01";
const CACHE_BETA: &str = "prompt-caching-2024-07-31";

pub struct AnthropicProvider;

impl Provider for AnthropicProvider {
    fn kind(&self) -> ProviderKind {
        ProviderKind::Anthropic
    }

    fn prepare(&self, cfg: &ProviderConfig, input: &CompletionInput) -> PreparedRequest {
        let user_text = build_user_message(input);
        let body = serde_json::json!({
            "model": cfg.model,
            "max_tokens": cfg.max_tokens,
            "stream": true,
            "system": [{
                "type": "text",
                "text": cfg.system_prompt,
                "cache_control": { "type": "ephemeral" },
            }],
            "messages": [{
                "role": "user",
                "content": [{
                    "type": "text",
                    "text": user_text,
                }],
            }],
        });
        PreparedRequest {
            url: API_URL.to_string(),
            headers: vec![
                ("x-api-key".into(), cfg.api_key.clone()),
                ("anthropic-version".into(), API_VERSION.into()),
                ("anthropic-beta".into(), CACHE_BETA.into()),
                ("content-type".into(), "application/json".into()),
            ],
            body,
        }
    }

    fn parse_event(&self, data: &str) -> Result<Vec<StreamEvent>, AiError> {
        let parsed: SseEvent = match serde_json::from_str(data) {
            Ok(v) => v,
            Err(e) => {
                return Err(AiError::Stream(format!(
                    "anthropic SSE parse: {e}; payload={data}"
                )));
            }
        };
        Ok(match parsed {
            SseEvent::MessageStart { message } => message
                .usage
                .map(|u| vec![StreamEvent::Usage(u.into())])
                .unwrap_or_default(),
            SseEvent::ContentBlockDelta {
                delta: ContentDelta::TextDelta { text },
            } => vec![StreamEvent::TextDelta(text)],
            SseEvent::MessageDelta { usage: Some(u) } => vec![StreamEvent::Usage(u.into())],
            SseEvent::MessageStop => vec![StreamEvent::StreamDone],
            SseEvent::Error { error } => return Err(AiError::Stream(error.message)),
            _ => vec![],
        })
    }
}

// ── SSE payload shapes ─────────────────────────────────────────────────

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

#[derive(Deserialize, Serialize, Default, Clone)]
#[allow(clippy::struct_field_names)]
struct Usage {
    #[serde(default)]
    input_tokens: u32,
    #[serde(default)]
    output_tokens: u32,
    #[serde(default)]
    cache_read_input_tokens: u32,
    #[serde(default)]
    cache_creation_input_tokens: u32,
}

impl From<Usage> for ProviderUsage {
    fn from(u: Usage) -> Self {
        Self {
            input_tokens: u.input_tokens,
            output_tokens: u.output_tokens,
            cache_read_input_tokens: u.cache_read_input_tokens,
            cache_creation_input_tokens: u.cache_creation_input_tokens,
        }
    }
}

fn build_user_message(input: &CompletionInput) -> String {
    match &input.context_doc {
        Some(doc) if !doc.trim().is_empty() => format!(
            "The following is the user's current document:\n\n---\n{doc}\n---\n\nUser's instruction:\n{}",
            input.prompt
        ),
        _ => input.prompt.clone(),
    }
}

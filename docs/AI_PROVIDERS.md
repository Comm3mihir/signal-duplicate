# AI providers

| Priority | Routine | Complex | Eligibility |
| --- | --- | --- | --- |
| Groq | `openai/gpt-oss-20b` | `openai/gpt-oss-120b` | The official rate-limit table lists both for the free plan. Both support strict structured output. |
| Gemini | `gemini-3.1-flash-lite` | `gemini-3.1-flash-lite` | The official pricing page lists free input and output for standard inference. The free account and regional terms apply. |
| OpenRouter | `openrouter/free` | `openrouter/free` | Zero-priced router or an explicitly configured `:free` variant. Requests require structured output support, so unavailable combinations can fail. |

Use accounts without billing enabled for Groq and Gemini, and a dedicated OpenRouter key restricted to
free models. Verify these upstream settings before setting each `*_FREE_TIER_CONFIRMED=1`.
The flag attests to account configuration. SIGNAL cannot verify billing state from a general inference
response. The gateway has no paid fallback and does not request paid tools or service tiers.

Each stage uses a validated structured response. Failed, rate-limited, and schema-invalid requests
move to the next eligible provider. Repeated recent failures temporarily open that provider's circuit.
No eligible response leaves the durable job queued with bounded exponential backoff. A successful
response can be reused for identical validated stage inputs. A conservative local token reservation
counts UTF-8 prompt bytes plus the output cap and is shared across workers; it is not a provider quota.
Token totals only include values returned by providers.

Optional cloud embeddings use Gemini `gemini-embedding-001` with 768 dimensions and a single
model namespace. Perform an explicit re-embedding migration before moving to another vector space.
There is no NVIDIA NIM dependency. Check applicable terms before sending content or enabling billing.

Official documentation follows.

- [Groq rate limits](https://console.groq.com/docs/rate-limits) and [structured outputs](https://console.groq.com/docs/structured-outputs).
- [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) and [embeddings](https://ai.google.dev/gemini-api/docs/embeddings).
- [OpenRouter free router](https://openrouter.ai/openrouter/free) and [API limits](https://openrouter.ai/docs/api_reference/limits).

## Render workstation configuration

Set `LLM_PROVIDER=groq` and use GPT-OSS 20B for conversational latency and GPT-OSS 120B for
forecast challenge and synthesis. The hosted model call returns schema-validated JSON before
display. This release does not stream partial model text. Configure `LLM_API_KEY`,
`LLM_FREE_TIER_CONFIRMED=1`, and optionally `LLM_MODEL`, `ASSISTANT_MODEL`, and `FORECAST_MODEL`
on Render. Provider-specific key and free-tier variables support fallback for the other adapters.

Cerebras is opt-in with `LLM_PROVIDER=cerebras` and a shared-inference model verified for the
account, such as `qwen-3.8-27b` or `gpt-oss-120b` if listed for that key. For another eligible
OpenAI-compatible hosted service use `LLM_PROVIDER=compatible`, `LLM_BASE_URL`, and the
model name. These routes require JSON schema support. Verify free eligibility in the provider
account. [Cerebras structured outputs](https://inference-docs.cerebras.ai/capabilities/structured-outputs)

## Assistant, article briefings, and forecasts

Groq is the default deployment choice because both GPT-OSS models offer strict schema output on
the free plan. GPT-OSS 20B serves interactive Assistant turns and article briefings. GPT-OSS 120B
handles scenario generation and critique, where the larger model is worth the extra latency.
Groq lists generation speeds of 1,000 and 500 tokens per second respectively. These are
published model speeds. End-to-end latency includes network time, reasoning, retries and response
validation. Groq's published Free Plan limits for both are 30 requests/minute, 1,000 requests/day,
8,000 tokens/minute and 200,000 tokens/day. Organisation limits can differ.
[Groq models](https://console.groq.com/docs/models) · [Groq rate limits](https://console.groq.com/docs/rate-limits)

Gemini 3.1 Flash-Lite offers a low-latency free fallback with structured output and configurable
thinking. Its effective quotas are project-, model- and tier-dependent in AI Studio. Free-tier use
is subject to regional availability and Google's free-tier data terms.
[Gemini model](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) · [Gemini rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) · [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing)

OpenRouter's free router filters for compatible free models. Availability, throughput and
reasoning quality vary by selected upstream route. The current free-model limits are 20 requests per
minute and 50 daily requests for accounts that have purchased less than USD 10 in credits.
[OpenRouter free router](https://openrouter.ai/openrouter/free) · [OpenRouter API limits](https://openrouter.ai/docs/api-reference/limits)

Set `BRIEFING_MODEL` to override the preferred provider's briefing model and
`SIGNAL_BRIEFING_PER_HOUR` to change the workspace's default limit of 20 new briefing requests
per hour. Legacy Assistant history and citation handling use the same gateway and archive.

# AI Providers

The agent automatically detects the best available provider on startup and
when messages arrive. In `auto` mode it tries local services first and then
the cloud; if a provider fails, it uses the detected alternatives and scans
again.

## Ollama

- Default URLs: `http://127.0.0.1:11434` and `http://127.0.0.1:11435`.
- Variables: `OLLAMA_URL` / `OLLAMA_HOST` (preferred URL), `OLLAMA_MODEL`
  (force the model).
- Preferred models when installed: `qwen2.5:3b`, `qwen2.5:1.5b`,
  `qwen2.5:7b`, `llama3.2:3b`, `llama3.1:8b`, `qwen3:4b`, `gemma3:4b`,
  `gemma2:2b`, `mistral:7b`, `phi3:mini`.
- If no model is installed: `ollama pull qwen2.5:3b`.

## Local OpenAI-compatible servers

These URLs are probed by default:

| Provider | id | Default URL | Variables |
|---|---|---|---|
| LM Studio | `lmstudio` | `http://127.0.0.1:1234/v1` | `LMSTUDIO_URL`, `LMSTUDIO_API_KEY`, `LMSTUDIO_MODEL` |
| llama.cpp | `llamacpp` | `http://127.0.0.1:8080/v1` | `LLAMACPP_URL`, `LLAMACPP_API_KEY`, `LLAMACPP_MODEL` |
| vLLM | `vllm` | `http://127.0.0.1:8000/v1` | `VLLM_URL`, `VLLM_API_KEY`, `VLLM_MODEL` |
| Jan | `jan` | `http://127.0.0.1:1337/v1` | `JAN_URL`, `JAN_API_KEY`, `JAN_MODEL` |
| LocalAI | `localai` | `http://127.0.0.1:8080/v1` | `LOCALAI_URL`, `LOCALAI_API_KEY`, `LOCALAI_MODEL` |

The model is chosen automatically by querying `/models`.

## Custom endpoint

Any OpenAI-compatible API:

```bash
whatsapp-agent install --provider openai-compatible \
  --url http://my-server:8080/v1 --model my-model --api-key optional
```

Or with environment variables: `AI_URL`, `AI_API_KEY`, `AI_MODEL` (and
`AI_PROVIDER=custom` to force it). In configuration:

```json
{
  "provider": "custom",
  "url": "http://127.0.0.1:1234/v1",
  "model": "my-model",
  "apiKey": "",
  "providers": { "custom": { "url": "http://127.0.0.1:1234/v1" } }
}
```

## Cloud providers

They are detected when the matching environment variable is set or when
`providers.<id>.apiKey` exists in `config.json`. You can also pass
`--api-key` to `install` / `ai set`.

| Provider | id | Environment variable | Default model |
|---|---|---|---|
| OpenAI | `openai` | `OPENAI_API_KEY` (optional `OPENAI_BASE_URL`) | `gpt-4o-mini` |
| Anthropic (Claude) | `anthropic` | `ANTHROPIC_API_KEY` | `claude-3-5-haiku-latest` |
| Google Gemini | `gemini` | `GEMINI_API_KEY` or `GOOGLE_API_KEY` | `gemini-2.5-flash` |
| OpenRouter | `openrouter` | `OPENROUTER_API_KEY` | `openai/gpt-4o-mini` |
| Groq | `groq` | `GROQ_API_KEY` | `llama-3.3-70b-versatile` |
| DeepSeek | `deepseek` | `DEEPSEEK_API_KEY` | `deepseek-chat` |
| Mistral | `mistral` | `MISTRAL_API_KEY` | `mistral-small-latest` |
| Together | `together` | `TOGETHER_API_KEY` | `meta-llama/Llama-3.3-70B-Instruct-Turbo` |
| xAI (Grok) | `xai` | `XAI_API_KEY` | `grok-3-mini` |
| Cerebras | `cerebras` | `CEREBRAS_API_KEY` | `llama-3.3-70b` |
| Fireworks | `fireworks` | `FIREWORKS_API_KEY` | `accounts/fireworks/models/llama-v3p3-70b-instruct` |
| DeepInfra | `deepinfra` | `DEEPINFRA_API_KEY` | `meta-llama/Llama-3.3-70B-Instruct-Turbo` |

Exact model names can vary with each provider's current catalog; detection
queries `/models` when the API allows it and picks an available preferred
model or the configured one.

Examples:

```bash
# OpenAI
OPENAI_API_KEY=sk-... whatsapp-agent install --provider openai --model gpt-4o-mini

# Anthropic Claude
whatsapp-agent ai set anthropic --api-key sk-ant-... --model claude-3-5-haiku-latest
whatsapp-agent restart

# Groq
GROQ_API_KEY=gsk_... whatsapp-agent install --provider groq

# OpenAI-compatible endpoint
whatsapp-agent install --provider custom --url http://127.0.0.1:1234/v1 --model local-model
```

## Fallback and re-detection

- `fallback: true` (default): if the current provider fails, it tries the next
  detected candidate and then detects again (in case a service started or
  changed model).
- `fallback: false`: only the configured provider is used.
- `timeoutMs` (or `AI_TIMEOUT_MS`): maximum time per request (default
  60000 ms).
- For Ollama, `/api/chat` is used with `format: "json"`.
- For OpenAI-compatible APIs, `/chat/completions` is used with
  `response_format` JSON and a retry without that field if the server does not
  support it.
- For Anthropic, `/messages` is used with `x-api-key` and
  `anthropic-version: 2023-06-01`.

## Provider diagnostics

```bash
whatsapp-agent ai           # list providers detected right now
whatsapp-agent ai test      # test the current provider
whatsapp-agent status       # mode, provider and last service detection
whatsapp-agent logs -n 50   # detection or call errors
```

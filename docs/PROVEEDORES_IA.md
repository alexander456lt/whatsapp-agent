# Proveedores de IA

El agente detecta automáticamente el mejor proveedor disponible al arrancar y
al recibir mensajes. En modo `auto` prueba primero servicios locales y luego la
nube; si un proveedor falla, usa las alternativas detectadas y vuelve a
escanear.

## Ollama

- URLs por defecto: `http://127.0.0.1:11434` y `http://127.0.0.1:11435`.
- Variables: `OLLAMA_URL` / `OLLAMA_HOST` (prioriza una URL), `OLLAMA_MODEL`
  (fuerza el modelo).
- Modelos preferidos si están instalados: `qwen2.5:3b`, `qwen2.5:1.5b`,
  `qwen2.5:7b`, `llama3.2:3b`, `llama3.1:8b`, `qwen3:4b`, `gemma3:4b`,
  `gemma2:2b`, `mistral:7b`, `phi3:mini`.
- Si no hay modelo instalado: `ollama pull qwen2.5:3b`.

## Servidores locales OpenAI-compatible

Se sondean estas URLs por defecto:

| Proveedor | id | URL por defecto | Variables |
|---|---|---|---|
| LM Studio | `lmstudio` | `http://127.0.0.1:1234/v1` | `LMSTUDIO_URL`, `LMSTUDIO_API_KEY`, `LMSTUDIO_MODEL` |
| llama.cpp | `llamacpp` | `http://127.0.0.1:8080/v1` | `LLAMACPP_URL`, `LLAMACPP_API_KEY`, `LLAMACPP_MODEL` |
| vLLM | `vllm` | `http://127.0.0.1:8000/v1` | `VLLM_URL`, `VLLM_API_KEY`, `VLLM_MODEL` |
| Jan | `jan` | `http://127.0.0.1:1337/v1` | `JAN_URL`, `JAN_API_KEY`, `JAN_MODEL` |
| LocalAI | `localai` | `http://127.0.0.1:8080/v1` | `LOCALAI_URL`, `LOCALAI_API_KEY`, `LOCALAI_MODEL` |

El modelo se elige automáticamente consultando `/models`.

## Endpoint personalizado

Cualquier API OpenAI-compatible:

```bash
agente-whatsapp install --provider openai-compatible \
  --url http://mi-servidor:8080/v1 --model mi-modelo --api-key opcional
```

O en variables de entorno: `AI_URL`, `AI_API_KEY`, `AI_MODEL` (y
`AI_PROVIDER=custom` si quieres forzarlo). En configuración:

```json
{
  "provider": "custom",
  "url": "http://127.0.0.1:1234/v1",
  "model": "mi-modelo",
  "apiKey": "",
  "providers": { "custom": { "url": "http://127.0.0.1:1234/v1" } }
}
```

## Proveedores en la nube

Se detectan si la variable de entorno correspondiente está definida o si
`providers.<id>.apiKey` existe en `config.json`. También puedes pasar
`--api-key` a `install` / `ai set`.

| Proveedor | id | Variable de entorno | Modelo por defecto |
|---|---|---|---|
| OpenAI | `openai` | `OPENAI_API_KEY` (opcional `OPENAI_BASE_URL`) | `gpt-4o-mini` |
| Anthropic (Claude) | `anthropic` | `ANTHROPIC_API_KEY` | `claude-3-5-haiku-latest` |
| Google Gemini | `gemini` | `GEMINI_API_KEY` o `GOOGLE_API_KEY` | `gemini-2.5-flash` |
| OpenRouter | `openrouter` | `OPENROUTER_API_KEY` | `openai/gpt-4o-mini` |
| Groq | `groq` | `GROQ_API_KEY` | `llama-3.3-70b-versatile` |
| DeepSeek | `deepseek` | `DEEPSEEK_API_KEY` | `deepseek-chat` |
| Mistral | `mistral` | `MISTRAL_API_KEY` | `mistral-small-latest` |
| Together | `together` | `TOGETHER_API_KEY` | `meta-llama/Llama-3.3-70B-Instruct-Turbo` |
| xAI (Grok) | `xai` | `XAI_API_KEY` | `grok-3-mini` |
| Cerebras | `cerebras` | `CEREBRAS_API_KEY` | `llama-3.3-70b` |
| Fireworks | `fireworks` | `FIREWORKS_API_KEY` | `accounts/fireworks/models/llama-v3p3-70b-instruct` |
| DeepInfra | `deepinfra` | `DEEPINFRA_API_KEY` | `meta-llama/Llama-3.3-70B-Instruct-Turbo` |

Los modelos exactos pueden variar según el catálogo vigente del proveedor; la
detección consulta `/models` cuando la API lo permite y elige un modelo
preferido disponible o el configurado.

Ejemplos:

```bash
# OpenAI
OPENAI_API_KEY=sk-... agente-whatsapp install --provider openai --model gpt-4o-mini

# Anthropic Claude
agente-whatsapp ai set anthropic --api-key sk-ant-... --model claude-3-5-haiku-latest
agente-whatsapp restart

# Groq
GROQ_API_KEY=gsk_... agente-whatsapp install --provider groq

# Endpoint compatible con OpenAI
agente-whatsapp install --provider custom --url http://127.0.0.1:1234/v1 --model local-model
```

## Respaldo y redetección

- `fallback: true` (por defecto): si el proveedor actual falla, intenta el
  siguiente candidato detectado y luego vuelve a detectar (por si el servicio
  arrancó o cambió el modelo).
- `fallback: false`: solo usa el proveedor configurado.
- `timeoutMs` (o `AI_TIMEOUT_MS`): tiempo máximo por petición (por defecto
  60000 ms).
- Para Ollama se usa `/api/chat` con `format: "json"`.
- Para OpenAI-compatible se usa `/chat/completions` con `response_format` JSON
  y un reintento sin ese campo si el servidor no lo soporta.
- Para Anthropic se usa `/messages` con `x-api-key` y
  `anthropic-version: 2023-06-01`.

## Diagnóstico de proveedores

```bash
agente-whatsapp ai           # lista proveedores detectados ahora
agente-whatsapp ai test      # prueba el proveedor actual
agente-whatsapp status       # modo, proveedor y última detección del servicio
agente-whatsapp logs -n 50   # errores de detección o de llamadas
```

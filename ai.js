'use strict'

// AI service detection and calls: Ollama, local OpenAI-compatible servers and
// cloud providers.

const { loadConfig } = require('./config')

const DETECTION_TIMEOUT_MS = 1500
const CLOUD_TIMEOUT_MS = 3500
const DEFAULT_AI_TIMEOUT_MS = 60_000

const PREFERRED_OLLAMA_MODELS = [
  'qwen2.5:3b',
  'qwen2.5:1.5b',
  'qwen2.5:7b',
  'llama3.2:3b',
  'llama3.1:8b',
  'qwen3:4b',
  'gemma3:4b',
  'gemma2:2b',
  'mistral:7b',
  'phi3:mini'
]

const LOCAL_OPENAI_PROVIDERS = [
  {
    id: 'lmstudio',
    name: 'LM Studio',
    envUrl: 'LMSTUDIO_URL',
    envKey: 'LMSTUDIO_API_KEY',
    envModel: 'LMSTUDIO_MODEL',
    url: 'http://127.0.0.1:1234/v1'
  },
  {
    id: 'llamacpp',
    name: 'llama.cpp',
    envUrl: 'LLAMACPP_URL',
    envKey: 'LLAMACPP_API_KEY',
    envModel: 'LLAMACPP_MODEL',
    url: 'http://127.0.0.1:8080/v1'
  },
  {
    id: 'vllm',
    name: 'vLLM',
    envUrl: 'VLLM_URL',
    envKey: 'VLLM_API_KEY',
    envModel: 'VLLM_MODEL',
    url: 'http://127.0.0.1:8000/v1'
  },
  {
    id: 'jan',
    name: 'Jan',
    envUrl: 'JAN_URL',
    envKey: 'JAN_API_KEY',
    envModel: 'JAN_MODEL',
    url: 'http://127.0.0.1:1337/v1'
  },
  {
    id: 'localai',
    name: 'LocalAI',
    envUrl: 'LOCALAI_URL',
    envKey: 'LOCALAI_API_KEY',
    envModel: 'LOCALAI_MODEL',
    url: 'http://127.0.0.1:8080/v1'
  }
]

const CLOUD_PROVIDERS = [
  {
    id: 'openai',
    name: 'OpenAI',
    type: 'openai',
    url: 'https://api.openai.com/v1',
    envKeys: ['OPENAI_API_KEY'],
    defaultModel: 'gpt-4o-mini',
    preferred: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1-nano', 'gpt-5-mini', 'gpt-4o']
  },
  {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    type: 'anthropic',
    url: 'https://api.anthropic.com/v1',
    envKeys: ['ANTHROPIC_API_KEY'],
    defaultModel: 'claude-3-5-haiku-latest',
    preferred: [
      'claude-3-5-haiku',
      'claude-haiku-4',
      'claude-3-5-sonnet',
      'claude-sonnet-4',
      'claude-3-7-sonnet'
    ]
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    type: 'openai',
    url: 'https://generativelanguage.googleapis.com/v1beta/openai',
    envKeys: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    defaultModel: 'gemini-2.5-flash',
    preferred: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash', 'gemini-1.5-flash']
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    type: 'openai',
    url: 'https://openrouter.ai/api/v1',
    envKeys: ['OPENROUTER_API_KEY'],
    defaultModel: 'openai/gpt-4o-mini',
    preferred: [
      'google/gemini-2.0-flash-001',
      'google/gemini-2.5-flash',
      'openai/gpt-4o-mini',
      'anthropic/claude-3.5-haiku',
      'meta-llama/llama-3.3-70b-instruct'
    ],
    extraHeaders: {
      'HTTP-Referer': 'https://localhost',
      'X-Title': 'WhatsApp Agent'
    }
  },
  {
    id: 'groq',
    name: 'Groq',
    type: 'openai',
    url: 'https://api.groq.com/openai/v1',
    envKeys: ['GROQ_API_KEY'],
    defaultModel: 'llama-3.3-70b-versatile',
    preferred: [
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'openai/gpt-oss-20b',
      'qwen/qwen3-32b'
    ]
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    type: 'openai',
    url: 'https://api.deepseek.com/v1',
    envKeys: ['DEEPSEEK_API_KEY'],
    defaultModel: 'deepseek-chat',
    preferred: ['deepseek-chat', 'deepseek-reasoner']
  },
  {
    id: 'mistral',
    name: 'Mistral',
    type: 'openai',
    url: 'https://api.mistral.ai/v1',
    envKeys: ['MISTRAL_API_KEY'],
    defaultModel: 'mistral-small-latest',
    preferred: [
      'mistral-small-latest',
      'mistral-medium-latest',
      'mistral-large-latest',
      'open-mistral-nemo'
    ]
  },
  {
    id: 'together',
    name: 'Together AI',
    type: 'openai',
    url: 'https://api.together.xyz/v1',
    envKeys: ['TOGETHER_API_KEY'],
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    preferred: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo',
      'Qwen/Qwen2.5-72B-Instruct-Turbo',
      'mistralai/Mixtral-8x7B-Instruct-v0.1'
    ]
  },
  {
    id: 'xai',
    name: 'xAI (Grok)',
    type: 'openai',
    url: 'https://api.x.ai/v1',
    envKeys: ['XAI_API_KEY'],
    defaultModel: 'grok-3-mini',
    preferred: ['grok-3-mini', 'grok-4-fast', 'grok-3']
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    type: 'openai',
    url: 'https://api.cerebras.ai/v1',
    envKeys: ['CEREBRAS_API_KEY'],
    defaultModel: 'llama-3.3-70b',
    preferred: [
      'llama-3.3-70b',
      'qwen-3-235b-a22b-instruct-2507',
      'gpt-oss-120b',
      'llama3.1-8b'
    ]
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    type: 'openai',
    url: 'https://api.fireworks.ai/inference/v1',
    envKeys: ['FIREWORKS_API_KEY'],
    defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    preferred: [
      'accounts/fireworks/models/llama-v3p3-70b-instruct',
      'accounts/fireworks/models/qwen3-235b-a22b'
    ]
  },
  {
    id: 'deepinfra',
    name: 'DeepInfra',
    type: 'openai',
    url: 'https://api.deepinfra.com/v1/openai',
    envKeys: ['DEEPINFRA_API_KEY'],
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    preferred: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo',
      'Qwen/Qwen2.5-72B-Instruct'
    ]
  }
]

const PROVIDER_ALIASES = {
  claude: 'anthropic',
  google: 'gemini',
  'google-gemini': 'gemini',
  grok: 'xai',
  'openai-compatible': 'custom',
  compatible: 'custom',
  ollama: 'ollama',
  'lm-studio': 'lmstudio',
  'llama.cpp': 'llamacpp'
}

function normalizeProviderName(value) {
  const id = String(value || '').trim().toLowerCase()
  return PROVIDER_ALIASES[id] || id
}

function normalizeOllamaUrl(value) {
  let url = String(value || '').trim()
  if (!url) return ''
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`
  url = url.replace(/\/+$/, '')
  url = url.replace(/\/+/g, '/').replace(/^([^:]+:)\//, '$1//')
  url = url.replace(/\/(api\/chat|api|v1\/chat\/completions|v1|chat\/completions)$/i, '')
  return url
}

function normalizeOpenAIUrl(value) {
  let text = String(value || '').trim()
  if (!text) return ''
  if (!/^https?:\/\//i.test(text)) {
    const local = /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(
      text
    )
    text = `${local ? 'http' : 'https'}://${text}`
  }
  text = text.replace(/\/+$/, '')
  text = text.replace(/\/chat\/completions$/i, '')
  try {
    const url = new URL(text)
    if (!url.pathname || url.pathname === '/') {
      url.pathname = '/v1'
    }
    return url.toString().replace(/\/+$/, '')
  } catch {
    return text
  }
}

async function httpRequest(url, options = {}, timeoutMs = DETECTION_TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...options, signal: controller.signal })
    const text = await res.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      // Non-JSON response.
    }
    return { ok: res.ok, status: res.status, data, text }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      text: '',
      error: err.name === 'AbortError' ? 'timeout' : err.message
    }
  } finally {
    clearTimeout(timer)
  }
}

function chooseModel(available, preferred, requested) {
  const list = (available || []).map(m => String(m || '').trim()).filter(Boolean)
  if (!list.length) return requested || ''
  if (requested) {
    if (list.includes(requested)) return requested
    const withoutTag = requested.replace(/:latest$/i, '')
    const match = list.find(
      m => m === withoutTag || m.replace(/:latest$/i, '') === withoutTag
    )
    if (match) return match
  }
  for (const wanted of preferred || []) {
    const exact = list.find(m => m === wanted)
    if (exact) return exact
    const byPrefix = list.find(m => m.startsWith(wanted))
    if (byPrefix) return byPrefix
  }
  const withoutEmbeddings = list.filter(
    m => !/(embed|embedding|bge-|nomic-embed|rerank)/i.test(m)
  )
  return withoutEmbeddings[0] || list[0] || requested || ''
}

function requestedModel(id, description, config, options = {}) {
  const cfg = (config.providers && config.providers[id]) || {}
  const fromProviderEnv =
    description && description.envModel && process.env[description.envModel]
      ? process.env[description.envModel]
      : ''
  const fromOptions =
    options.model && (!options.provider || options.provider === id)
      ? options.model
      : ''
  return (
    ((config.provider || 'auto') === id && config.model) ||
    fromOptions ||
    cfg.model ||
    (config.provider === 'auto' ? config.model : '') ||
    fromProviderEnv ||
    process.env.AI_MODEL ||
    ''
  )
}

function providerApiKey(id, description, config) {
  const cfg = (config.providers && config.providers[id]) || {}
  if ((config.provider || 'auto') === id && config.apiKey) return config.apiKey
  if (cfg.apiKey) return cfg.apiKey
  const envKeys = (description && description.envKeys) || []
  for (const name of envKeys) {
    if (process.env[name]) return process.env[name]
  }
  return ''
}

function providerUrl(id, description, config) {
  const cfg = (config.providers && config.providers[id]) || {}
  if ((config.provider || 'auto') === id && config.url) return config.url
  if (cfg.url) return cfg.url
  return (description && description.url) || ''
}

function openAIHeaders(description, apiKey) {
  const headers = { 'Content-Type': 'application/json' }
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  if (description && description.extraHeaders) {
    Object.assign(headers, description.extraHeaders)
  }
  return headers
}

function anthropicHeaders(apiKey) {
  return {
    'Content-Type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01'
  }
}

function extractModels(data) {
  if (!data) return []
  const raw = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.models)
      ? data.models
      : Array.isArray(data)
        ? data
        : []
  return raw
    .map(m => {
      if (typeof m === 'string') return m
      const id = m.id || m.name || m.model || ''
      return String(id).replace(/^models\//, '')
    })
    .filter(Boolean)
    .filter(
      id =>
        !/(embedding|embed-|tts-|whisper|dall-e|audio|realtime|image|moderation|transcrib|rerank)/i.test(
          id
        )
    )
}

function createCandidate(description, fields) {
  return {
    id: description.id,
    name: description.name,
    type: description.type,
    url: fields.url,
    model: fields.model,
    apiKey: fields.apiKey || '',
    local: Boolean(description.local),
    apiVersion: description.apiVersion || '',
    extraHeaders: description.extraHeaders || null
  }
}

async function detectOllama(config, options = {}) {
  const urls = []
  const add = value => {
    const normalized = normalizeOllamaUrl(value)
    if (normalized && !urls.includes(normalized)) urls.push(normalized)
  }
  const cfg = (config.providers && config.providers.ollama) || {}

  // Order: explicit environment variables, configuration, then usual ports.
  if (process.env.OLLAMA_URL) add(process.env.OLLAMA_URL)
  if (process.env.OLLAMA_HOST) add(process.env.OLLAMA_HOST)
  if ((config.provider || 'auto') === 'ollama' && config.url) add(config.url)
  if (cfg.url) add(cfg.url)
  add('http://127.0.0.1:11434')
  add('http://127.0.0.1:11435')

  const results = await Promise.all(
    urls.map(async url => {
      const res = await httpRequest(`${url}/api/tags`, {}, DETECTION_TIMEOUT_MS)
      if (!res.ok || !res.data || !Array.isArray(res.data.models)) return null
      const names = res.data.models
        .map(m => m.name || m.model)
        .filter(Boolean)
      if (!names.length) return null
      const requested = requestedModel(
        'ollama',
        { envModel: 'OLLAMA_MODEL' },
        config,
        options
      )
      const model = chooseModel(names, PREFERRED_OLLAMA_MODELS, requested)
      if (!model) return null
      return createCandidate(
        { id: 'ollama', name: 'Ollama', type: 'ollama', local: true },
        {
          url,
          model,
          apiKey:
            ((config.provider || 'auto') === 'ollama' && config.apiKey) ||
            cfg.apiKey ||
            ''
        }
      )
    })
  )

  return results.filter(Boolean)
}

async function detectLocalOpenAI(description, config, options = {}) {
  const cfg = (config.providers && config.providers[description.id]) || {}
  const explicitUrl = process.env[description.envUrl] || cfg.url || ''
  const url = normalizeOpenAIUrl(explicitUrl || description.url)
  if (!url) return null

  const apiKey =
    process.env[description.envKey] ||
    cfg.apiKey ||
    ((config.provider || 'auto') === description.id ? config.apiKey : '') ||
    ''
  const res = await httpRequest(
    `${url}/models`,
    { headers: openAIHeaders(description, apiKey) },
    DETECTION_TIMEOUT_MS
  )

  const models = res.ok ? extractModels(res.data) : []
  const requested = requestedModel(description.id, description, config, options)

  if (!models.length) {
    // If the user explicitly configured this server and a model, trust the
    // configuration even if the server does not list models.
    if (explicitUrl && requested) {
      return createCandidate(
        { ...description, type: 'openai', local: true },
        { url, model: requested, apiKey }
      )
    }
    return null
  }

  const model = chooseModel(models, description.preferred || [], requested)
  if (!model) return null
  return createCandidate(
    { ...description, type: 'openai', local: true },
    { url, model, apiKey }
  )
}

async function detectCustom(config, options = {}) {
  const cfg = (config.providers && config.providers.custom) || {}
  const provider = normalizeProviderName(config.provider)
  const configured = config.provider || 'auto'
  const isCustom =
    provider === 'custom' || (configured === 'auto' && Boolean(config.url))
  const rawUrl =
    process.env.AI_URL ||
    cfg.url ||
    (isCustom ? config.url : '') ||
    process.env.OPENAI_BASE_URL ||
    ''
  if (!rawUrl) return null

  const url = normalizeOpenAIUrl(rawUrl)
  const apiKey =
    process.env.AI_API_KEY ||
    cfg.apiKey ||
    (isCustom ? config.apiKey : '') ||
    ''
  const requested =
    options.model ||
    process.env.AI_MODEL ||
    cfg.model ||
    (isCustom || configured === 'auto' ? config.model : '') ||
    ''

  const res = await httpRequest(
    `${url}/models`,
    { headers: openAIHeaders({}, apiKey) },
    DETECTION_TIMEOUT_MS
  )
  const models = res.ok ? extractModels(res.data) : []
  const model = chooseModel(models, [], requested)
  if (!model) return null

  return createCandidate(
    {
      id: 'custom',
      name: 'Custom AI (OpenAI-compatible)',
      type: 'openai',
      local: /^https?:\/\/(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.)/i.test(url)
    },
    { url, model, apiKey }
  )
}

async function detectCloud(description, config, options = {}) {
  const apiKey = providerApiKey(description.id, description, config)
  if (!apiKey) return null

  const url = normalizeOpenAIUrl(providerUrl(description.id, description, config))
  if (!url) return null

  const headers =
    description.type === 'anthropic'
      ? anthropicHeaders(apiKey)
      : openAIHeaders(description, apiKey)
  const res = await httpRequest(`${url}/models`, { headers }, CLOUD_TIMEOUT_MS)
  if (res.status === 401 || res.status === 403) return null

  const models = res.ok ? extractModels(res.data) : []
  const requested = requestedModel(description.id, description, config, options)
  const model =
    chooseModel(models, description.preferred || [], requested) ||
    requested ||
    description.defaultModel
  if (!model) return null

  return createCandidate(
    { ...description, local: false },
    { url, model, apiKey }
  )
}

function candidateKey(candidate) {
  return `${candidate.type}|${candidate.url}|${candidate.model}|${candidate.id}`
}

function endpointKey(candidate) {
  return `${candidate.type}|${candidate.url}`
}

async function detectProviders(configOriginal = null, options = {}) {
  const config = configOriginal || loadConfig()
  const requested = normalizeProviderName(
    options.provider || process.env.AI_PROVIDER || config.provider || 'auto'
  )

  const ollama = await detectOllama(config, options)
  const local = (
    await Promise.all(
      LOCAL_OPENAI_PROVIDERS.map(d => detectLocalOpenAI(d, config, options))
    )
  ).filter(Boolean)
  const custom = await detectCustom(config, options)
  const cloud = (
    await Promise.all(
      CLOUD_PROVIDERS.map(d => detectCloud(d, config, options))
    )
  ).filter(Boolean)

  const all = [...ollama, ...local, ...(custom ? [custom] : []), ...cloud]

  // Remove duplicates from the same server (e.g. llama.cpp and LocalAI on the
  // same port).
  const seen = new Set()
  let candidates = []
  for (const candidate of all) {
    const key = endpointKey(candidate)
    if (seen.has(key)) continue
    seen.add(key)
    candidates.push(candidate)
  }

  if (requested && requested !== 'auto') {
    const preferred = candidates.filter(c => c.id === requested)
    const rest = candidates.filter(c => c.id !== requested)
    const withFallback =
      config.fallback === false ? preferred : [...preferred, ...rest]
    // When a specific provider is requested, put its candidates first.
    candidates = withFallback
  }

  // Deduplicate by full candidate just in case.
  const seenFull = new Set()
  candidates = candidates.filter(c => {
    const key = candidateKey(c)
    if (seenFull.has(key)) return false
    seenFull.add(key)
    return true
  })

  return { candidates, requested }
}

async function callOllama(candidate, { messages, temperature, json, timeoutMs }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const headers = { 'Content-Type': 'application/json' }
  if (candidate.apiKey) headers.Authorization = `Bearer ${candidate.apiKey}`

  try {
    const body = {
      model: candidate.model,
      messages,
      stream: false,
      options: { temperature },
      ...(json ? { format: 'json' } : {})
    }
    const res = await fetch(`${candidate.url}/api/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    })
    const responseText = await res.text()
    if (!res.ok) {
      throw new Error(
        `HTTP ${res.status}${responseText ? `: ${responseText.slice(0, 200)}` : ''}`
      )
    }
    let data
    try {
      data = JSON.parse(responseText)
    } catch {
      throw new Error('non-JSON response')
    }
    const content = data?.message?.content ?? data?.response
    if (typeof content !== 'string') {
      throw new Error('empty response')
    }
    return content
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`timeout after ${Math.round(timeoutMs / 1000)}s`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

function extractOpenAIContent(data) {
  const content =
    data?.choices?.[0]?.message?.content ??
    data?.choices?.[0]?.text ??
    data?.message?.content ??
    ''
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map(part =>
        typeof part === 'string' ? part : part?.text || part?.content || ''
      )
      .join('')
  }
  return ''
}

async function callOpenAICompatible(
  candidate,
  { messages, temperature, json, timeoutMs }
) {
  const baseBody = {
    model: candidate.model,
    messages,
    temperature,
    stream: false
  }
  const body = json
    ? { ...baseBody, response_format: { type: 'json_object' } }
    : { ...baseBody }

  const attempt = async payload => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetch(`${candidate.url}/chat/completions`, {
        method: 'POST',
        headers: openAIHeaders(candidate, candidate.apiKey),
        body: JSON.stringify(payload),
        signal: controller.signal
      })
      const responseText = await res.text()
      let data = null
      try {
        data = responseText ? JSON.parse(responseText) : null
      } catch {
        // Non-JSON response.
      }
      return { res, responseText, data }
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error(`timeout after ${Math.round(timeoutMs / 1000)}s`)
      }
      throw err
    } finally {
      clearTimeout(timer)
    }
  }

  let { res, responseText, data } = await attempt(body)

  // Some models/servers do not accept response_format or temperature.
  for (let i = 0; i < 2 && !res.ok; i++) {
    const detail = `${responseText}`.toLowerCase()
    if (
      (res.status === 400 || res.status === 422) &&
      'response_format' in body &&
      /response_format|json/.test(detail)
    ) {
      delete body.response_format
      ;({ res, responseText, data } = await attempt(body))
      continue
    }
    if (
      (res.status === 400 || res.status === 422) &&
      'temperature' in body &&
      /temperature/.test(detail)
    ) {
      delete body.temperature
      ;({ res, responseText, data } = await attempt(body))
      continue
    }
    break
  }

  if (!res.ok) {
    throw new Error(
      `HTTP ${res.status}${responseText ? `: ${responseText.slice(0, 200)}` : ''}`
    )
  }
  const content = extractOpenAIContent(data)
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('empty response')
  }
  return content
}

async function callAnthropic(candidate, { messages, temperature, timeoutMs }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const systemPrompt = messages
      .filter(m => m.role === 'system')
      .map(m => (typeof m.content === 'string' ? m.content : ''))
      .filter(Boolean)
      .join('\n\n')
    const rest = []
    for (const m of messages) {
      if (m.role === 'system') continue
      const role = m.role === 'assistant' ? 'assistant' : 'user'
      const content = typeof m.content === 'string' ? m.content : ''
      if (rest.length && rest[rest.length - 1].role === role) {
        rest[rest.length - 1].content += `\n\n${content}`
      } else {
        rest.push({ role, content })
      }
    }
    if (!rest.length || rest[0].role !== 'user') {
      rest.unshift({ role: 'user', content: 'Continue.' })
    }

    const res = await fetch(`${candidate.url}/messages`, {
      method: 'POST',
      headers: anthropicHeaders(candidate.apiKey),
      body: JSON.stringify({
        model: candidate.model,
        max_tokens: 2048,
        temperature,
        ...(systemPrompt ? { system: systemPrompt } : {}),
        messages: rest
      }),
      signal: controller.signal
    })
    const responseText = await res.text()
    if (!res.ok) {
      throw new Error(
        `HTTP ${res.status}${responseText ? `: ${responseText.slice(0, 200)}` : ''}`
      )
    }
    let data
    try {
      data = JSON.parse(responseText)
    } catch {
      throw new Error('non-JSON response')
    }
    const content = Array.isArray(data?.content)
      ? data.content
          .filter(block => block && block.type === 'text')
          .map(block => block.text || '')
          .join('')
      : ''
    if (!content.trim()) throw new Error('empty response')
    return content
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`timeout after ${Math.round(timeoutMs / 1000)}s`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

async function callProvider(candidate, options) {
  if (candidate.type === 'ollama') return callOllama(candidate, options)
  if (candidate.type === 'anthropic') return callAnthropic(candidate, options)
  return callOpenAICompatible(candidate, options)
}

function createAIClient({
  config = loadConfig(),
  logger = console,
  timeoutMs = 0
} = {}) {
  let candidates = []
  let initialized = false
  let lastDetection = 0
  let lastDetectionError = null

  const timeout =
    Number(timeoutMs) ||
    Number(process.env.AI_TIMEOUT_MS) ||
    Number(config.timeoutMs) ||
    DEFAULT_AI_TIMEOUT_MS

  async function detect({ silent = false, force = false } = {}) {
    const now = Date.now()
    if (!force && initialized && now - lastDetection < 15_000) return candidates
    try {
      const { candidates: list } = await detectProviders(config)
      candidates = list
      lastDetectionError = null
    } catch (err) {
      lastDetectionError = err
      candidates = []
    }
    lastDetection = Date.now()
    initialized = true
    if (!silent) {
      if (candidates.length) {
        const first = candidates[0]
        const extra =
          candidates.length > 1
            ? ` (+${candidates.length - 1} alternative(s))`
            : ''
        logger.log(
          `🧠 AI detected: ${first.name} · ${first.model} @ ${first.url}${extra}`
        )
      } else {
        const detail = lastDetectionError ? ` (${lastDetectionError.message})` : ''
        logger.error(
          `⚠️ No AI service detected${detail}. Will retry when messages arrive. Configure one with: whatsapp-agent install`
        )
      }
    }
    return candidates
  }

  async function chat({ messages, temperature = 0.2, json = true } = {}) {
    if (!candidates.length) await detect({ silent: true, force: true })
    if (!candidates.length) {
      throw new Error(
        'No AI service is available. Check that Ollama or another provider is running and configured (whatsapp-agent status).'
      )
    }

    const attempts = [...candidates]
    let lastError = null

    for (const candidate of attempts) {
      try {
        const text = await callProvider(candidate, {
          messages,
          temperature,
          json,
          timeoutMs: timeout
        })
        const position = candidates.indexOf(candidate)
        if (position > 0) {
          candidates.splice(position, 1)
          candidates.unshift(candidate)
        }
        return { text, provider: candidate }
      } catch (err) {
        lastError = err
        if (attempts.length > 1) {
          logger.error(
            `⚠️ ${candidate.name} (${candidate.model}) failed: ${err.message}`
          )
        }
      }
    }

    // Everything failed: maybe the service started or changed model.
    const previousKeys = new Set(candidates.map(candidateKey))
    await detect({ silent: true, force: true })
    const fresh = candidates.filter(c => !previousKeys.has(candidateKey(c)))
    for (const candidate of fresh) {
      try {
        const text = await callProvider(candidate, {
          messages,
          temperature,
          json,
          timeoutMs: timeout
        })
        return { text, provider: candidate }
      } catch (err) {
        lastError = err
      }
    }

    throw new Error(
      `No AI provider responded. Last error: ${lastError?.message || 'unknown'}`
    )
  }

  return {
    init: () => detect({}),
    redetect: () => detect({ force: true }),
    chat,
    info: () => [...candidates],
    current: () => candidates[0] || null,
    timeout
  }
}

module.exports = {
  LOCAL_OPENAI_PROVIDERS,
  CLOUD_PROVIDERS,
  normalizeProviderName,
  normalizeOllamaUrl,
  normalizeOpenAIUrl,
  detectProviders,
  createAIClient,
  callProvider
}

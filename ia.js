'use strict'

// Detección y llamadas a servicios de IA: Ollama, servidores locales
// compatibles con OpenAI y proveedores en la nube.

const { cargarConfig } = require('./config')

const TIMEOUT_DETECCION_MS = 1500
const TIMEOUT_NUBE_MS = 3500
const TIMEOUT_IA_DEFECTO_MS = 60_000

const PREFERIDOS_OLLAMA = [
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

const PROVEEDORES_LOCALES_OPENAI = [
  {
    id: 'lmstudio',
    nombre: 'LM Studio',
    envUrl: 'LMSTUDIO_URL',
    envKey: 'LMSTUDIO_API_KEY',
    envModel: 'LMSTUDIO_MODEL',
    url: 'http://127.0.0.1:1234/v1'
  },
  {
    id: 'llamacpp',
    nombre: 'llama.cpp',
    envUrl: 'LLAMACPP_URL',
    envKey: 'LLAMACPP_API_KEY',
    envModel: 'LLAMACPP_MODEL',
    url: 'http://127.0.0.1:8080/v1'
  },
  {
    id: 'vllm',
    nombre: 'vLLM',
    envUrl: 'VLLM_URL',
    envKey: 'VLLM_API_KEY',
    envModel: 'VLLM_MODEL',
    url: 'http://127.0.0.1:8000/v1'
  },
  {
    id: 'jan',
    nombre: 'Jan',
    envUrl: 'JAN_URL',
    envKey: 'JAN_API_KEY',
    envModel: 'JAN_MODEL',
    url: 'http://127.0.0.1:1337/v1'
  },
  {
    id: 'localai',
    nombre: 'LocalAI',
    envUrl: 'LOCALAI_URL',
    envKey: 'LOCALAI_API_KEY',
    envModel: 'LOCALAI_MODEL',
    url: 'http://127.0.0.1:8080/v1'
  }
]

const PROVEEDORES_NUBE = [
  {
    id: 'openai',
    nombre: 'OpenAI',
    tipo: 'openai',
    url: 'https://api.openai.com/v1',
    envKeys: ['OPENAI_API_KEY'],
    defaultModel: 'gpt-4o-mini',
    preferidos: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1-nano', 'gpt-5-mini', 'gpt-4o']
  },
  {
    id: 'anthropic',
    nombre: 'Anthropic (Claude)',
    tipo: 'anthropic',
    url: 'https://api.anthropic.com/v1',
    envKeys: ['ANTHROPIC_API_KEY'],
    defaultModel: 'claude-3-5-haiku-latest',
    preferidos: [
      'claude-3-5-haiku',
      'claude-haiku-4',
      'claude-3-5-sonnet',
      'claude-sonnet-4',
      'claude-3-7-sonnet'
    ]
  },
  {
    id: 'gemini',
    nombre: 'Google Gemini',
    tipo: 'openai',
    url: 'https://generativelanguage.googleapis.com/v1beta/openai',
    envKeys: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    defaultModel: 'gemini-2.5-flash',
    preferidos: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash', 'gemini-1.5-flash']
  },
  {
    id: 'openrouter',
    nombre: 'OpenRouter',
    tipo: 'openai',
    url: 'https://openrouter.ai/api/v1',
    envKeys: ['OPENROUTER_API_KEY'],
    defaultModel: 'openai/gpt-4o-mini',
    preferidos: [
      'google/gemini-2.0-flash-001',
      'google/gemini-2.5-flash',
      'openai/gpt-4o-mini',
      'anthropic/claude-3.5-haiku',
      'meta-llama/llama-3.3-70b-instruct'
    ],
    extraHeaders: {
      'HTTP-Referer': 'https://localhost',
      'X-Title': 'Agente WhatsApp'
    }
  },
  {
    id: 'groq',
    nombre: 'Groq',
    tipo: 'openai',
    url: 'https://api.groq.com/openai/v1',
    envKeys: ['GROQ_API_KEY'],
    defaultModel: 'llama-3.3-70b-versatile',
    preferidos: [
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'openai/gpt-oss-20b',
      'qwen/qwen3-32b'
    ]
  },
  {
    id: 'deepseek',
    nombre: 'DeepSeek',
    tipo: 'openai',
    url: 'https://api.deepseek.com/v1',
    envKeys: ['DEEPSEEK_API_KEY'],
    defaultModel: 'deepseek-chat',
    preferidos: ['deepseek-chat', 'deepseek-reasoner']
  },
  {
    id: 'mistral',
    nombre: 'Mistral',
    tipo: 'openai',
    url: 'https://api.mistral.ai/v1',
    envKeys: ['MISTRAL_API_KEY'],
    defaultModel: 'mistral-small-latest',
    preferidos: [
      'mistral-small-latest',
      'mistral-medium-latest',
      'mistral-large-latest',
      'open-mistral-nemo'
    ]
  },
  {
    id: 'together',
    nombre: 'Together AI',
    tipo: 'openai',
    url: 'https://api.together.xyz/v1',
    envKeys: ['TOGETHER_API_KEY'],
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    preferidos: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo',
      'Qwen/Qwen2.5-72B-Instruct-Turbo',
      'mistralai/Mixtral-8x7B-Instruct-v0.1'
    ]
  },
  {
    id: 'xai',
    nombre: 'xAI (Grok)',
    tipo: 'openai',
    url: 'https://api.x.ai/v1',
    envKeys: ['XAI_API_KEY'],
    defaultModel: 'grok-3-mini',
    preferidos: ['grok-3-mini', 'grok-4-fast', 'grok-3']
  },
  {
    id: 'cerebras',
    nombre: 'Cerebras',
    tipo: 'openai',
    url: 'https://api.cerebras.ai/v1',
    envKeys: ['CEREBRAS_API_KEY'],
    defaultModel: 'llama-3.3-70b',
    preferidos: [
      'llama-3.3-70b',
      'qwen-3-235b-a22b-instruct-2507',
      'gpt-oss-120b',
      'llama3.1-8b'
    ]
  },
  {
    id: 'fireworks',
    nombre: 'Fireworks AI',
    tipo: 'openai',
    url: 'https://api.fireworks.ai/inference/v1',
    envKeys: ['FIREWORKS_API_KEY'],
    defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    preferidos: [
      'accounts/fireworks/models/llama-v3p3-70b-instruct',
      'accounts/fireworks/models/qwen3-235b-a22b'
    ]
  },
  {
    id: 'deepinfra',
    nombre: 'DeepInfra',
    tipo: 'openai',
    url: 'https://api.deepinfra.com/v1/openai',
    envKeys: ['DEEPINFRA_API_KEY'],
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    preferidos: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo',
      'Qwen/Qwen2.5-72B-Instruct'
    ]
  }
]

const ALIAS_PROVEEDOR = {
  claude: 'anthropic',
  google: 'gemini',
  'google-gemini': 'gemini',
  grok: 'xai',
  'openai-compatible': 'custom',
  compatible: 'custom',
  personalizado: 'custom',
  ollama: 'ollama',
  'lm-studio': 'lmstudio',
  'llama.cpp': 'llamacpp'
}

function normalizarNombreProveedor(valor) {
  const id = String(valor || '').trim().toLowerCase()
  return ALIAS_PROVEEDOR[id] || id
}

function normalizarUrlOllama(valor) {
  let url = String(valor || '').trim()
  if (!url) return ''
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`
  url = url.replace(/\/+$/, '')
  url = url.replace(/\/(api\/chat|api|v1\/chat\/completions|v1|chat\/completions)$/i, '')
  return url
}

function normalizarUrlOpenAI(valor) {
  let texto = String(valor || '').trim()
  if (!texto) return ''
  if (!/^https?:\/\//i.test(texto)) {
    const local = /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(
      texto
    )
    texto = `${local ? 'http' : 'https'}://${texto}`
  }
  texto = texto.replace(/\/+$/, '')
  texto = texto.replace(/\/chat\/completions$/i, '')
  try {
    const url = new URL(texto)
    if (!url.pathname || url.pathname === '/') {
      url.pathname = '/v1'
    }
    return url.toString().replace(/\/+$/, '')
  } catch {
    return texto
  }
}

async function consultar(url, opciones = {}, timeoutMs = TIMEOUT_DETECCION_MS) {
  const control = new AbortController()
  const temporizador = setTimeout(() => control.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...opciones, signal: control.signal })
    const texto = await res.text()
    let data = null
    try {
      data = texto ? JSON.parse(texto) : null
    } catch {
      // Respuesta no JSON.
    }
    return { ok: res.ok, status: res.status, data, texto }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      texto: '',
      error: err.name === 'AbortError' ? 'timeout' : err.message
    }
  } finally {
    clearTimeout(temporizador)
  }
}

function elegirModelo(disponibles, preferidos, solicitado) {
  const lista = (disponibles || []).map(m => String(m || '').trim()).filter(Boolean)
  if (!lista.length) return solicitado || ''
  if (solicitado) {
    if (lista.includes(solicitado)) return solicitado
    const sinTag = solicitado.replace(/:latest$/i, '')
    const coincide = lista.find(m => m === sinTag || m.replace(/:latest$/i, '') === sinTag)
    if (coincide) return coincide
  }
  for (const preferido of preferidos || []) {
    const exacto = lista.find(m => m === preferido)
    if (exacto) return exacto
    const porPrefijo = lista.find(m => m.startsWith(preferido))
    if (porPrefijo) return porPrefijo
  }
  const sinEmbeddings = lista.filter(m => !/(embed|embedding|bge-|nomic-embed|rerank)/i.test(m))
  return (sinEmbeddings[0] || lista[0]) || solicitado || ''
}

function modeloPedido(id, descripcion, config, opciones = {}) {
  const cfg = (config.providers && config.providers[id]) || {}
  const envPorProveedor =
    descripcion && descripcion.envModel && process.env[descripcion.envModel]
      ? process.env[descripcion.envModel]
      : ''
  const deOpciones =
    opciones.modelo && (!opciones.proveedor || opciones.proveedor === id)
      ? opciones.modelo
      : ''
  return (
    ((config.provider || 'auto') === id && config.model) ||
    deOpciones ||
    cfg.model ||
    (config.provider === 'auto' ? config.model : '') ||
    envPorProveedor ||
    process.env.AI_MODEL ||
    ''
  )
}

function clavePorProveedor(id, descripcion, config) {
  const cfg = (config.providers && config.providers[id]) || {}
  if ((config.provider || 'auto') === id && config.apiKey) return config.apiKey
  if (cfg.apiKey) return cfg.apiKey
  const envKeys = (descripcion && descripcion.envKeys) || []
  for (const nombre of envKeys) {
    if (process.env[nombre]) return process.env[nombre]
  }
  return ''
}

function urlPorProveedor(id, descripcion, config) {
  const cfg = (config.providers && config.providers[id]) || {}
  if ((config.provider || 'auto') === id && config.url) return config.url
  if (cfg.url) return cfg.url
  return (descripcion && descripcion.url) || ''
}

function encabezadosOpenAI(descripcion, apiKey) {
  const headers = { 'Content-Type': 'application/json' }
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  if (descripcion && descripcion.extraHeaders) {
    Object.assign(headers, descripcion.extraHeaders)
  }
  return headers
}

function encabezadosAnthropic(apiKey) {
  return {
    'Content-Type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01'
  }
}

function extraerModelos(data, tipo) {
  if (!data) return []
  const crudos = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.models)
      ? data.models
      : Array.isArray(data)
        ? data
        : []
  return crudos
    .map(m => {
      if (typeof m === 'string') return m
      const id = m.id || m.name || m.model || ''
      return String(id).replace(/^models\//, '')
    })
    .filter(Boolean)
    .filter(id => !/(embedding|embed-|tts-|whisper|dall-e|audio|realtime|image|moderation|transcrib|rerank)/i.test(id))
}

function crearCandidato(descripcion, campos) {
  return {
    id: descripcion.id,
    nombre: descripcion.nombre,
    tipo: descripcion.tipo,
    url: campos.url,
    model: campos.model,
    apiKey: campos.apiKey || '',
    local: Boolean(descripcion.local),
    apiVersion: descripcion.apiVersion || '',
    extraHeaders: descripcion.extraHeaders || null
  }
}

async function detectarOllama(config, opciones = {}) {
  const urls = []
  const agregar = valor => {
    const normalizada = normalizarUrlOllama(valor)
    if (normalizada && !urls.includes(normalizada)) urls.push(normalizada)
  }
  const cfg = (config.providers && config.providers.ollama) || {}

  // Orden: variables explícitas, configuración y luego los puertos habituales.
  if (process.env.OLLAMA_URL) agregar(process.env.OLLAMA_URL)
  if (process.env.OLLAMA_HOST) agregar(process.env.OLLAMA_HOST)
  if ((config.provider || 'auto') === 'ollama' && config.url) agregar(config.url)
  if (cfg.url) agregar(cfg.url)
  agregar('http://127.0.0.1:11434')
  agregar('http://127.0.0.1:11435')

  const resultados = await Promise.all(
    urls.map(async url => {
      const res = await consultar(`${url}/api/tags`, {}, TIMEOUT_DETECCION_MS)
      if (!res.ok || !res.data || !Array.isArray(res.data.models)) return null
      const nombres = res.data.models
        .map(m => m.name || m.model)
        .filter(Boolean)
      if (!nombres.length) return null
      const solicitado = modeloPedido(
        'ollama',
        { envModel: 'OLLAMA_MODEL' },
        config,
        opciones
      )
      const model = elegirModelo(nombres, PREFERIDOS_OLLAMA, solicitado)
      if (!model) return null
      return crearCandidato(
        { id: 'ollama', nombre: 'Ollama', tipo: 'ollama', local: true },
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

  return resultados.filter(Boolean)
}

async function detectarLocalOpenAI(descripcion, config, opciones = {}) {
  const cfg = (config.providers && config.providers[descripcion.id]) || {}
  const urlExplicita = process.env[descripcion.envUrl] || cfg.url || ''
  const url = normalizarUrlOpenAI(urlExplicita || descripcion.url)
  if (!url) return null

  const apiKey =
    process.env[descripcion.envKey] ||
    cfg.apiKey ||
    ((config.provider || 'auto') === descripcion.id ? config.apiKey : '') ||
    ''
  const res = await consultar(
    `${url}/models`,
    { headers: encabezadosOpenAI(descripcion, apiKey) },
    TIMEOUT_DETECCION_MS
  )

  const modelos = res.ok ? extraerModelos(res.data) : []
  const solicitado = modeloPedido(descripcion.id, descripcion, config, opciones)

  if (!modelos.length) {
    // Si el usuario configuró explícitamente este servidor y un modelo,
    // confiamos en su configuración aunque no liste modelos.
    if (urlExplicita && solicitado) {
      return crearCandidato(
        { ...descripcion, tipo: 'openai', local: true },
        { url, model: solicitado, apiKey }
      )
    }
    return null
  }

  const model = elegirModelo(modelos, descripcion.preferidos || [], solicitado)
  if (!model) return null
  return crearCandidato(
    { ...descripcion, tipo: 'openai', local: true },
    { url, model, apiKey }
  )
}

async function detectarCustom(config, opciones = {}) {
  const cfg = (config.providers && config.providers.custom) || {}
  const proveedor = normalizarNombreProveedor(config.provider)
  const configurado = config.provider || 'auto'
  const esCustom =
    proveedor === 'custom' || (configurado === 'auto' && Boolean(config.url))
  const urlBruta =
    process.env.AI_URL ||
    cfg.url ||
    (esCustom ? config.url : '') ||
    process.env.OPENAI_BASE_URL ||
    ''
  if (!urlBruta) return null

  const url = normalizarUrlOpenAI(urlBruta)
  const apiKey =
    process.env.AI_API_KEY ||
    cfg.apiKey ||
    (esCustom ? config.apiKey : '') ||
    ''
  const solicitado =
    opciones.modelo ||
    process.env.AI_MODEL ||
    cfg.model ||
    (esCustom || configurado === 'auto' ? config.model : '') ||
    ''

  const res = await consultar(
    `${url}/models`,
    { headers: encabezadosOpenAI({}, apiKey) },
    TIMEOUT_DETECCION_MS
  )
  const modelos = res.ok ? extraerModelos(res.data) : []
  const model = elegirModelo(modelos, [], solicitado)
  if (!model) return null

  return crearCandidato(
    {
      id: 'custom',
      nombre: 'IA personalizada (OpenAI-compatible)',
      tipo: 'openai',
      local: /^https?:\/\/(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.)/i.test(url)
    },
    { url, model, apiKey }
  )
}

async function detectarNube(descripcion, config, opciones = {}) {
  const cfg = (config.providers && config.providers[descripcion.id]) || {}
  const apiKey = clavePorProveedor(descripcion.id, descripcion, config)
  if (!apiKey) return null

  const url = normalizarUrlOpenAI(urlPorProveedor(descripcion.id, descripcion, config))
  if (!url) return null

  const headers =
    descripcion.tipo === 'anthropic'
      ? encabezadosAnthropic(apiKey)
      : encabezadosOpenAI(descripcion, apiKey)
  const res = await consultar(`${url}/models`, { headers }, TIMEOUT_NUBE_MS)
  if (res.status === 401 || res.status === 403) return null

  const modelos = res.ok ? extraerModelos(res.data, descripcion.tipo) : []
  const solicitado = modeloPedido(descripcion.id, descripcion, config, opciones)
  const model =
    elegirModelo(modelos, descripcion.preferidos || [], solicitado) ||
    solicitado ||
    descripcion.defaultModel
  if (!model) return null

  return crearCandidato(
    { ...descripcion, local: false },
    { url, model, apiKey }
  )
}

function claveCandidato(c) {
  return `${c.tipo}|${c.url}|${c.model}|${c.id}`
}

function claveEndpoint(c) {
  return `${c.tipo}|${c.url}`
}

async function detectarProveedores(configOriginal = null, opciones = {}) {
  const config = configOriginal || cargarConfig()
  const solicitado = normalizarNombreProveedor(
    opciones.proveedor || process.env.AI_PROVIDER || config.provider || 'auto'
  )

  const ollama = await detectarOllama(config, opciones)
  const locales = (
    await Promise.all(
      PROVEEDORES_LOCALES_OPENAI.map(d => detectarLocalOpenAI(d, config, opciones))
    )
  ).filter(Boolean)
  const custom = await detectarCustom(config, opciones)
  const nubes = (
    await Promise.all(PROVEEDORES_NUBE.map(d => detectarNube(d, config, opciones)))
  ).filter(Boolean)

  const todos = [...ollama, ...locales, ...(custom ? [custom] : []), ...nubes]

  // Quitar duplicados del mismo servidor (p. ej. llama.cpp y LocalAI en el mismo puerto).
  const vistos = new Set()
  let candidatos = []
  for (const candidato of todos) {
    const clave = claveEndpoint(candidato)
    if (vistos.has(clave)) continue
    vistos.add(clave)
    candidatos.push(candidato)
  }

  if (solicitado && solicitado !== 'auto') {
    const preferidos = candidatos.filter(c => c.id === solicitado)
    const resto = candidatos.filter(c => c.id !== solicitado)
    const conFallback = config.fallback === false ? preferidos : [...preferidos, ...resto]
    // Si se pidió un proveedor concreto, primero sus candidatos.
    candidatos = conFallback
  }

  // Deduplicar por candidato completo por si acaso.
  const vistosCompletos = new Set()
  candidatos = candidatos.filter(c => {
    const clave = claveCandidato(c)
    if (vistosCompletos.has(clave)) return false
    vistosCompletos.add(clave)
    return true
  })

  return { candidatos, solicitado }
}

async function llamarOllama(candidato, { messages, temperature, json, timeoutMs }) {
  const control = new AbortController()
  const temporizador = setTimeout(() => control.abort(), timeoutMs)
  const headers = { 'Content-Type': 'application/json' }
  if (candidato.apiKey) headers.Authorization = `Bearer ${candidato.apiKey}`

  try {
    const cuerpo = {
      model: candidato.model,
      messages,
      stream: false,
      options: { temperature },
      ...(json ? { format: 'json' } : {})
    }
    const res = await fetch(`${candidato.url}/api/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify(cuerpo),
      signal: control.signal
    })
    const textoRespuesta = await res.text()
    if (!res.ok) {
      throw new Error(
        `HTTP ${res.status}${textoRespuesta ? `: ${textoRespuesta.slice(0, 200)}` : ''}`
      )
    }
    let data
    try {
      data = JSON.parse(textoRespuesta)
    } catch {
      throw new Error('respuesta no JSON')
    }
    const contenido = data?.message?.content ?? data?.response
    if (typeof contenido !== 'string') {
      throw new Error('respuesta sin contenido')
    }
    return contenido
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`timeout tras ${Math.round(timeoutMs / 1000)} s`)
    }
    throw err
  } finally {
    clearTimeout(temporizador)
  }
}

function extraerContenidoOpenAI(data) {
  const contenido =
    data?.choices?.[0]?.message?.content ??
    data?.choices?.[0]?.text ??
    data?.message?.content ??
    ''
  if (typeof contenido === 'string') return contenido
  if (Array.isArray(contenido)) {
    return contenido
      .map(parte => (typeof parte === 'string' ? parte : parte?.text || parte?.content || ''))
      .join('')
  }
  return ''
}

async function llamarOpenAICompatible(candidato, { messages, temperature, json, timeoutMs }) {
  const cuerpoBase = {
    model: candidato.model,
    messages,
    temperature,
    stream: false
  }
  const cuerpo = json
    ? { ...cuerpoBase, response_format: { type: 'json_object' } }
    : cuerpoBase

  const intentar = async datos => {
    const control = new AbortController()
    const temporizador = setTimeout(() => control.abort(), timeoutMs)
    try {
      const res = await fetch(`${candidato.url}/chat/completions`, {
        method: 'POST',
        headers: encabezadosOpenAI(candidato, candidato.apiKey),
        body: JSON.stringify(datos),
        signal: control.signal
      })
      const textoRespuesta = await res.text()
      let data = null
      try {
        data = textoRespuesta ? JSON.parse(textoRespuesta) : null
      } catch {
        // Respuesta no JSON.
      }
      return { res, textoRespuesta, data }
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error(`timeout tras ${Math.round(timeoutMs / 1000)} s`)
      }
      throw err
    } finally {
      clearTimeout(temporizador)
    }
  }

  let { res, textoRespuesta, data } = await intentar(cuerpo)

  // Algunos modelos/servidores no aceptan response_format o temperature.
  for (let intento = 0; intento < 2 && !res.ok; intento++) {
    const detalle = `${textoRespuesta}`.toLowerCase()
    if ((res.status === 400 || res.status === 422) && 'response_format' in cuerpo && /response_format|json/.test(detalle)) {
      delete cuerpo.response_format
      ;({ res, textoRespuesta, data } = await intentar(cuerpo))
      continue
    }
    if ((res.status === 400 || res.status === 422) && 'temperature' in cuerpo && /temperature/.test(detalle)) {
      delete cuerpo.temperature
      ;({ res, textoRespuesta, data } = await intentar(cuerpo))
      continue
    }
    break
  }

  if (!res.ok) {
    throw new Error(
      `HTTP ${res.status}${textoRespuesta ? `: ${textoRespuesta.slice(0, 200)}` : ''}`
    )
  }
  const contenido = extraerContenidoOpenAI(data)
  if (typeof contenido !== 'string' || !contenido.trim()) {
    throw new Error('respuesta sin contenido')
  }
  return contenido
}

async function llamarAnthropic(candidato, { messages, temperature, timeoutMs }) {
  const control = new AbortController()
  const temporizador = setTimeout(() => control.abort(), timeoutMs)
  try {
    const sistemas = messages
      .filter(m => m.role === 'system')
      .map(m => (typeof m.content === 'string' ? m.content : ''))
      .filter(Boolean)
      .join('\n\n')
    const resto = []
    for (const m of messages) {
      if (m.role === 'system') continue
      const rol = m.role === 'assistant' ? 'assistant' : 'user'
      const contenido = typeof m.content === 'string' ? m.content : ''
      if (resto.length && resto[resto.length - 1].role === rol) {
        resto[resto.length - 1].content += `\n\n${contenido}`
      } else {
        resto.push({ role: rol, content: contenido })
      }
    }
    if (!resto.length || resto[0].role !== 'user') {
      resto.unshift({ role: 'user', content: 'Continúa.' })
    }

    const res = await fetch(`${candidato.url}/messages`, {
      method: 'POST',
      headers: encabezadosAnthropic(candidato.apiKey),
      body: JSON.stringify({
        model: candidato.model,
        max_tokens: 2048,
        temperature,
        ...(sistemas ? { system: sistemas } : {}),
        messages: resto
      }),
      signal: control.signal
    })
    const textoRespuesta = await res.text()
    if (!res.ok) {
      throw new Error(
        `HTTP ${res.status}${textoRespuesta ? `: ${textoRespuesta.slice(0, 200)}` : ''}`
      )
    }
    let data
    try {
      data = JSON.parse(textoRespuesta)
    } catch {
      throw new Error('respuesta no JSON')
    }
    const contenido = Array.isArray(data?.content)
      ? data.content
          .filter(b => b && b.type === 'text')
          .map(b => b.text || '')
          .join('')
      : ''
    if (!contenido.trim()) throw new Error('respuesta sin contenido')
    return contenido
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`timeout tras ${Math.round(timeoutMs / 1000)} s`)
    }
    throw err
  } finally {
    clearTimeout(temporizador)
  }
}

async function llamarProveedor(candidato, opciones) {
  if (candidato.tipo === 'ollama') return llamarOllama(candidato, opciones)
  if (candidato.tipo === 'anthropic') return llamarAnthropic(candidato, opciones)
  return llamarOpenAICompatible(candidato, opciones)
}

function crearClienteIA({ config = cargarConfig(), logger = console, timeoutMs = 0 } = {}) {
  let candidatos = []
  let iniciado = false
  let ultimaDeteccion = 0
  let ultimoErrorDeteccion = null

  const timeout =
    Number(timeoutMs) ||
    Number(process.env.AI_TIMEOUT_MS) ||
    Number(config.timeoutMs) ||
    TIMEOUT_IA_DEFECTO_MS

  async function detectar({ silencioso = false, forzar = false } = {}) {
    const ahora = Date.now()
    if (!forzar && iniciado && ahora - ultimaDeteccion < 15_000) return candidatos
    try {
      const { candidatos: lista } = await detectarProveedores(config)
      candidatos = lista
      ultimoErrorDeteccion = null
    } catch (err) {
      ultimoErrorDeteccion = err
      candidatos = []
    }
    ultimaDeteccion = Date.now()
    iniciado = true
    if (!silencioso) {
      if (candidatos.length) {
        const primero = candidatos[0]
        const extra =
          candidatos.length > 1 ? ` (+${candidatos.length - 1} alternativa/s)` : ''
        logger.log(
          `🧠 IA detectada: ${primero.nombre} · ${primero.model} @ ${primero.url}${extra}`
        )
      } else {
        const detalle = ultimoErrorDeteccion ? ` (${ultimoErrorDeteccion.message})` : ''
        logger.error(
          `⚠️ No se detectó ningún servicio de IA disponible${detalle}. Se reintentará al recibir mensajes. Configura uno con: agente-whatsapp install`
        )
      }
    }
    return candidatos
  }

  async function chat({ messages, temperature = 0.2, json = true } = {}) {
    if (!candidatos.length) await detectar({ silencioso: true, forzar: true })
    if (!candidatos.length) {
      throw new Error(
        'No hay ningún servicio de IA disponible. Revisa que Ollama u otro proveedor esté activo y configurado (agente-whatsapp status).'
      )
    }

    const intentos = [...candidatos]
    let ultimoError = null

    for (const candidato of intentos) {
      try {
        const texto = await llamarProveedor(candidato, {
          messages,
          temperature,
          json,
          timeoutMs: timeout
        })
        const posicion = candidatos.indexOf(candidato)
        if (posicion > 0) {
          candidatos.splice(posicion, 1)
          candidatos.unshift(candidato)
        }
        return { texto, proveedor: candidato }
      } catch (err) {
        ultimoError = err
        if (intentos.length > 1) {
          logger.error(
            `⚠️ ${candidato.nombre} (${candidato.model}) falló: ${err.message}`
          )
        }
      }
    }

    // Todos fallaron: puede que el servicio haya arrancado o cambiado de modelo.
    const clavesPrevias = new Set(candidatos.map(claveCandidato))
    await detectar({ silencioso: true, forzar: true })
    const nuevas = candidatos.filter(c => !clavesPrevias.has(claveCandidato(c)))
    for (const candidato of nuevas) {
      try {
        const texto = await llamarProveedor(candidato, {
          messages,
          temperature,
          json,
          timeoutMs: timeout
        })
        return { texto, proveedor: candidato }
      } catch (err) {
        ultimoError = err
      }
    }

    throw new Error(
      `Ningún proveedor de IA respondió. Último error: ${ultimoError?.message || 'desconocido'}`
    )
  }

  return {
    iniciar: () => detectar({}),
    redetectar: () => detectar({ forzar: true }),
    chat,
    info: () => [...candidatos],
    actual: () => candidatos[0] || null,
    timeout
  }
}

module.exports = {
  PROVEEDORES_LOCALES_OPENAI,
  PROVEEDORES_NUBE,
  normalizarNombreProveedor,
  normalizarUrlOllama,
  normalizarUrlOpenAI,
  detectarProveedores,
  crearClienteIA,
  llamarProveedor
}

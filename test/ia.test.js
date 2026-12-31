'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('http')

const {
  normalizarNombreProveedor,
  normalizarUrlOllama,
  normalizarUrlOpenAI,
  detectarProveedores,
  crearClienteIA
} = require('../ia')

function limpiarEnvProveedores() {
  for (const clave of Object.keys(process.env)) {
    if (/_API_KEY$/.test(clave) || /^(AI_|OLLAMA_|LMSTUDIO_|LLAMACPP_|VLLM_|JAN_|LOCALAI_|OPENAI_BASE_URL)/.test(clave)) {
      delete process.env[clave]
    }
  }
}

function crearServidorMock(handler) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let body = ''
      req.on('data', chunk => (body += chunk))
      req.on('end', () => handler(req, res, body))
    })
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
}

function cerrarServidor(server) {
  if (typeof server.closeAllConnections === 'function') server.closeAllConnections()
  return new Promise(resolve => server.close(() => resolve()))
}

test('normalizadores de URLs y nombres de proveedor', () => {
  assert.equal(normalizarNombreProveedor('Claude'), 'anthropic')
  assert.equal(normalizarNombreProveedor('openai-compatible'), 'custom')
  assert.equal(normalizarNombreProveedor('lm-studio'), 'lmstudio')
  assert.equal(normalizarUrlOllama('http://127.0.0.1:11434/api/chat'), 'http://127.0.0.1:11434')
  assert.equal(normalizarUrlOllama('127.0.0.1:11435'), 'http://127.0.0.1:11435')
  assert.equal(normalizarUrlOpenAI('localhost:1234'), 'http://localhost:1234/v1')
  assert.equal(
    normalizarUrlOpenAI('https://api.openai.com/v1/chat/completions'),
    'https://api.openai.com/v1'
  )
})

test('detecta y llama a un endpoint OpenAI-compatible personalizado', async (t) => {
  limpiarEnvProveedores()
  const calls = []
  const server = await crearServidorMock((req, res, body) => {
    calls.push({ url: req.url, auth: req.headers.authorization })
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(
        JSON.stringify({ data: [{ id: 'mock-model' }, { id: 'text-embedding-3-small' }] })
      )
    }
    if (req.url === '/v1/chat/completions') {
      if (req.headers.authorization !== 'Bearer test-key') {
        res.writeHead(401)
        return res.end('bad key')
      }
      const data = JSON.parse(body || '{}')
      assert.equal(data.model, 'mock-model')
      assert.ok(Array.isArray(data.messages))
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(
        JSON.stringify({
          choices: [{ message: { content: '{"accion":"responder","texto":"hola mock"}' } }]
        })
      )
    }
    res.writeHead(404)
    res.end('not found')
  })
  t.after(() => cerrarServidor(server))

  const url = `http://127.0.0.1:${server.address().port}/v1`
  const cfg = {
    provider: 'custom',
    fallback: false,
    providers: { custom: { url, apiKey: 'test-key' } }
  }
  const { candidatos } = await detectarProveedores(cfg)
  assert.equal(candidatos.length, 1)
  assert.equal(candidatos[0].id, 'custom')
  assert.equal(candidatos[0].model, 'mock-model')

  const cliente = crearClienteIA({
    config: cfg,
    logger: { log() {}, error() {} }
  })
  await cliente.iniciar()
  const respuesta = await cliente.chat({
    messages: [{ role: 'user', content: 'hola' }]
  })
  assert.equal(respuesta.texto, '{"accion":"responder","texto":"hola mock"}')
  assert.equal(respuesta.proveedor.id, 'custom')
})

test('detecta y llama a Anthropic (Claude) con cabeceras correctas', async (t) => {
  limpiarEnvProveedores()
  const server = await crearServidorMock((req, res, body) => {
    if (req.url === '/v1/models') {
      if (req.headers['x-api-key'] !== 'claude-key') {
        res.writeHead(401)
        return res.end('bad key')
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(
        JSON.stringify({ data: [{ id: 'claude-3-5-haiku-20241022' }] })
      )
    }
    if (req.url === '/v1/messages') {
      assert.equal(req.headers['x-api-key'], 'claude-key')
      assert.equal(req.headers['anthropic-version'], '2023-06-01')
      const data = JSON.parse(body || '{}')
      assert.ok(data.system)
      assert.ok(Array.isArray(data.messages))
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(
        JSON.stringify({
          content: [{ type: 'text', text: '{"accion":"responder","texto":"hola claude"}' }]
        })
      )
    }
    res.writeHead(404)
    res.end('not found')
  })
  t.after(() => cerrarServidor(server))

  const url = `http://127.0.0.1:${server.address().port}/v1`
  const cfg = {
    provider: 'anthropic',
    fallback: false,
    providers: { anthropic: { url, apiKey: 'claude-key' } }
  }
  const { candidatos } = await detectarProveedores(cfg)
  assert.equal(candidatos.length, 1)
  assert.equal(candidatos[0].tipo, 'anthropic')
  assert.equal(candidatos[0].model, 'claude-3-5-haiku-20241022')

  const cliente = crearClienteIA({
    config: cfg,
    logger: { log() {}, error() {} }
  })
  await cliente.iniciar()
  const respuesta = await cliente.chat({
    messages: [
      { role: 'system', content: 'Eres un asistente.' },
      { role: 'user', content: 'hola' }
    ]
  })
  assert.equal(respuesta.texto, '{"accion":"responder","texto":"hola claude"}')
  assert.equal(respuesta.proveedor.id, 'anthropic')
})

test('una clave inválida no produce candidatos en Anthropic', async (t) => {
  limpiarEnvProveedores()
  const server = await crearServidorMock((req, res) => {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'unauthorized' }))
  })
  t.after(() => cerrarServidor(server))

  const cfg = {
    provider: 'anthropic',
    fallback: false,
    providers: {
      anthropic: {
        url: `http://127.0.0.1:${server.address().port}/v1`,
        apiKey: 'incorrecta'
      }
    }
  }
  const { candidatos } = await detectarProveedores(cfg)
  assert.equal(candidatos.length, 0)
})

test('modo auto con url propia detecta proveedor OpenAI-compatible', async (t) => {
  limpiarEnvProveedores()
  const server = await crearServidorMock((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify({ data: [{ id: 'auto-model' }] }))
    }
    res.writeHead(404)
    res.end()
  })
  t.after(() => cerrarServidor(server))

  const cfg = {
    provider: 'auto',
    fallback: false,
    url: `http://127.0.0.1:${server.address().port}/v1`,
    apiKey: 'some-key',
    providers: {}
  }
  const { candidatos } = await detectarProveedores(cfg)
  const candidato = candidatos.find(c => c.id === 'custom')
  assert.ok(candidato, 'debe detectar el endpoint personalizado')
  assert.equal(candidato.model, 'auto-model')
})

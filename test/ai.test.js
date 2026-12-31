'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('http')

const {
  normalizeProviderName,
  normalizeOllamaUrl,
  normalizeOpenAIUrl,
  detectProviders,
  createAIClient
} = require('../ai')

function clearProviderEnv() {
  for (const key of Object.keys(process.env)) {
    if (
      /_API_KEY$/.test(key) ||
      /^(AI_|OLLAMA_|LMSTUDIO_|LLAMACPP_|VLLM_|JAN_|LOCALAI_|OPENAI_BASE_URL)/.test(key)
    ) {
      delete process.env[key]
    }
  }
}

function createMockServer(handler) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let body = ''
      req.on('data', chunk => (body += chunk))
      req.on('end', () => handler(req, res, body))
    })
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
}

function closeServer(server) {
  if (typeof server.closeAllConnections === 'function') server.closeAllConnections()
  return new Promise(resolve => server.close(() => resolve()))
}

test('URL and provider name normalizers', () => {
  assert.equal(normalizeProviderName('Claude'), 'anthropic')
  assert.equal(normalizeProviderName('openai-compatible'), 'custom')
  assert.equal(normalizeProviderName('lm-studio'), 'lmstudio')
  assert.equal(normalizeOllamaUrl('http://127.0.0.1:11434/api/chat'), 'http://127.0.0.1:11434')
  assert.equal(normalizeOllamaUrl('127.0.0.1:11435'), 'http://127.0.0.1:11435')
  assert.equal(normalizeOpenAIUrl('localhost:1234'), 'http://localhost:1234/v1')
  assert.equal(
    normalizeOpenAIUrl('https://api.openai.com/v1/chat/completions'),
    'https://api.openai.com/v1'
  )
})

test('detects and calls a custom OpenAI-compatible endpoint', async (t) => {
  clearProviderEnv()
  const calls = []
  const server = await createMockServer((req, res, body) => {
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
          choices: [{ message: { content: '{"action":"reply","text":"hello mock"}' } }]
        })
      )
    }
    res.writeHead(404)
    res.end('not found')
  })
  t.after(() => closeServer(server))

  const url = `http://127.0.0.1:${server.address().port}/v1`
  const cfg = {
    provider: 'custom',
    fallback: false,
    providers: { custom: { url, apiKey: 'test-key' } }
  }
  const { candidates } = await detectProviders(cfg)
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].id, 'custom')
  assert.equal(candidates[0].model, 'mock-model')

  const client = createAIClient({
    config: cfg,
    logger: { log() {}, error() {} }
  })
  await client.init()
  const answer = await client.chat({
    messages: [{ role: 'user', content: 'hello' }]
  })
  assert.equal(answer.text, '{"action":"reply","text":"hello mock"}')
  assert.equal(answer.provider.id, 'custom')
})

test('detects and calls Anthropic (Claude) with the right headers', async (t) => {
  clearProviderEnv()
  const server = await createMockServer((req, res, body) => {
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
          content: [{ type: 'text', text: '{"action":"reply","text":"hello claude"}' }]
        })
      )
    }
    res.writeHead(404)
    res.end('not found')
  })
  t.after(() => closeServer(server))

  const url = `http://127.0.0.1:${server.address().port}/v1`
  const cfg = {
    provider: 'anthropic',
    fallback: false,
    providers: { anthropic: { url, apiKey: 'claude-key' } }
  }
  const { candidates } = await detectProviders(cfg)
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].type, 'anthropic')
  assert.equal(candidates[0].model, 'claude-3-5-haiku-20241022')

  const client = createAIClient({
    config: cfg,
    logger: { log() {}, error() {} }
  })
  await client.init()
  const answer = await client.chat({
    messages: [
      { role: 'system', content: 'You are an assistant.' },
      { role: 'user', content: 'hello' }
    ]
  })
  assert.equal(answer.text, '{"action":"reply","text":"hello claude"}')
  assert.equal(answer.provider.id, 'anthropic')
})

test('an invalid key produces no Anthropic candidates', async (t) => {
  clearProviderEnv()
  const server = await createMockServer((req, res) => {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'unauthorized' }))
  })
  t.after(() => closeServer(server))

  const cfg = {
    provider: 'anthropic',
    fallback: false,
    providers: {
      anthropic: {
        url: `http://127.0.0.1:${server.address().port}/v1`,
        apiKey: 'wrong-key'
      }
    }
  }
  const { candidates } = await detectProviders(cfg)
  assert.equal(candidates.length, 0)
})

test('auto mode with a custom url detects an OpenAI-compatible provider', async (t) => {
  clearProviderEnv()
  const server = await createMockServer((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify({ data: [{ id: 'auto-model' }] }))
    }
    res.writeHead(404)
    res.end()
  })
  t.after(() => closeServer(server))

  const cfg = {
    provider: 'auto',
    fallback: false,
    url: `http://127.0.0.1:${server.address().port}/v1`,
    apiKey: 'some-key',
    providers: {}
  }
  const { candidates } = await detectProviders(cfg)
  const candidate = candidates.find(c => c.id === 'custom')
  assert.ok(candidate, 'should detect the custom endpoint')
  assert.equal(candidate.model, 'auto-model')
})

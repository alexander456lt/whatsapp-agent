'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')

const config = require('../config')

function tempDir(t, prefix = 'wa-config-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('resolveConfigDir uses APPDATA on Windows and XDG on Unix', () => {
  assert.equal(
    config.resolveConfigDir(
      { APPDATA: 'C:\\Users\\Ana\\AppData\\Roaming' },
      'win32',
      'C:\\Users\\Ana'
    ),
    path.join('C:\\Users\\Ana\\AppData\\Roaming', 'whatsapp-agent')
  )
  assert.equal(
    config.resolveConfigDir(
      { XDG_CONFIG_HOME: '/home/ana/.config-custom' },
      'linux',
      '/home/ana'
    ),
    path.join('/home/ana/.config-custom', 'whatsapp-agent')
  )
  assert.equal(
    config.resolveConfigDir({}, 'darwin', '/Users/ana'),
    path.join('/Users/ana', '.config', 'whatsapp-agent')
  )
  assert.equal(
    config.resolveConfigDir(
      { WA_AGENT_CONFIG_DIR: '/tmp/my-config' },
      'linux',
      '/home/ana'
    ),
    path.resolve('/tmp/my-config')
  )
})

test('socketPath uses a named pipe on Windows and a stable path in /tmp', () => {
  const win = config.socketPath({}, 'win32')
  assert.ok(win.startsWith('\\\\.\\pipe\\whatsapp-agent-'))
  const linux = config.socketPath({ TMPDIR: '/other/tmp' }, 'linux')
  assert.ok(linux.startsWith('/tmp/whatsapp-agent-'))
  assert.ok(linux.endsWith('.sock'))
  assert.equal(linux, config.socketPath({}, 'linux'))
  assert.equal(
    config.socketPath({ WA_AGENT_SOCKET: '/tmp/custom.sock' }, 'linux'),
    '/tmp/custom.sock'
  )
})

test('resolveDataPaths: fresh installs use the user data folder', (t) => {
  const project = tempDir(t)
  const configDir = tempDir(t)
  const dataHome = tempDir(t)
  const paths = config.resolveDataPaths({
    project,
    configDir,
    env: { XDG_DATA_HOME: dataHome },
    platform: 'linux'
  })
  const base = path.join(dataHome, 'whatsapp-agent')
  assert.equal(paths.base, base)
  assert.equal(paths.auth, path.join(base, '.wwebjs_auth'))
  assert.equal(paths.log, path.join(base, 'logs', 'whatsapp-agent.log'))
  assert.equal(paths.tasks, path.join(base, 'tasks.json'))
})

test('resolveDataPaths: keeps local project data when present', (t) => {
  const project = tempDir(t)
  const configDir = tempDir(t)
  fs.mkdirSync(path.join(project, '.wwebjs_auth'))
  const paths = config.resolveDataPaths({ project, configDir, env: {} })
  assert.equal(paths.base, project)
  assert.equal(paths.auth, path.join(project, '.wwebjs_auth'))
})

test('resolveDataPaths respects specific environment overrides', (t) => {
  const project = tempDir(t)
  const configDir = tempDir(t)
  const custom = tempDir(t)
  const paths = config.resolveDataPaths({
    project,
    configDir,
    env: {
      WA_AGENT_DATA_DIR: custom,
      WA_TASKS_FILE: path.join(custom, 'my-tasks.json'),
      WA_QR_FILE: path.join(custom, 'qr.txt'),
      WA_AGENT_SOCKET: '/tmp/other.sock'
    }
  })
  assert.equal(paths.base, custom)
  assert.equal(paths.tasks, path.join(custom, 'my-tasks.json'))
  assert.equal(paths.qrTxt, path.join(custom, 'qr.txt'))
  assert.equal(paths.socket, '/tmp/other.sock')
})

test('normalizeConfig fills defaults and validates providers', () => {
  const c = config.normalizeConfig({ provider: 'ollama', providers: [] })
  assert.equal(c.provider, 'ollama')
  assert.equal(c.fallback, true)
  assert.deepEqual(c.providers, {})
  assert.equal(c.timeoutMs, 60000)
})

test('saveConfig creates the file with 600 permissions', (t) => {
  const dir = tempDir(t)
  const file = path.join(dir, 'config.json')
  const previous = process.env.WA_AGENT_CONFIG
  process.env.WA_AGENT_CONFIG = file
  const modulePath = require.resolve('../config')
  delete require.cache[modulePath]
  try {
    const mod = require('../config')
    mod.saveConfig({ provider: 'openai', providers: { openai: { apiKey: 'sk-test' } } })
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    assert.equal(data.provider, 'openai')
    assert.equal(data.providers.openai.apiKey, 'sk-test')
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(file).mode & 0o777, 0o600)
    }
  } finally {
    if (previous === undefined) delete process.env.WA_AGENT_CONFIG
    else process.env.WA_AGENT_CONFIG = previous
    delete require.cache[modulePath]
  }
})

test('browserCandidates finds typical paths on Windows, macOS and Linux', () => {
  const win = config.browserCandidates(
    {},
    {
      env: {
        PROGRAMFILES: 'C:\\Program Files',
        LOCALAPPDATA: 'C:\\Users\\Ana\\AppData\\Local',
        PATH: ''
      },
      platform: 'win32',
      home: 'C:\\Users\\Ana'
    }
  )
  assert.ok(
    win.some(p =>
      p.includes(path.win32.join('Google', 'Chrome', 'Application', 'chrome.exe'))
    )
  )
  assert.ok(
    win.some(p =>
      p.includes(path.win32.join('Microsoft', 'Edge', 'Application', 'msedge.exe'))
    )
  )

  const mac = config.browserCandidates(
    {},
    { env: { PATH: '' }, platform: 'darwin', home: '/Users/ana' }
  )
  assert.ok(
    mac.includes('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  )
  assert.ok(mac.includes('/Applications/Chromium.app/Contents/MacOS/Chromium'))

  const linux = config.browserCandidates(
    {},
    { env: { PATH: '' }, platform: 'linux', home: '/home/ana' }
  )
  assert.ok(linux.includes('/usr/bin/chromium'))
  assert.ok(linux.includes('/usr/bin/google-chrome'))
  assert.ok(linux.some(p => p.includes('flatpak')))
})

test('browserCandidates prioritizes the configured path', () => {
  const paths = config.browserCandidates(
    { browserPath: '/opt/my-chrome/chrome' },
    { env: { PATH: '' }, platform: 'linux', home: '/home/ana' }
  )
  assert.equal(paths[0], '/opt/my-chrome/chrome')
})

test('findInPath finds executables in PATH', (t) => {
  const dir = tempDir(t)
  const name = process.platform === 'win32' ? 'chromium.exe' : 'chromium'
  const file = path.join(dir, name)
  fs.writeFileSync(file, '')
  try {
    fs.chmodSync(file, 0o755)
  } catch {
    // Not applicable on Windows.
  }
  const found = config.findInPath('chromium', {
    env: { PATH: dir },
    platform: process.platform
  })
  assert.equal(found, file)
})

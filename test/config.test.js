'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')

const config = require('../config')

function tempDir(t, prefijo = 'agente-config-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefijo))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('resolverDirConfig usa APPDATA en Windows y XDG en Unix', () => {
  assert.equal(
    config.resolverDirConfig(
      { APPDATA: 'C:\\Users\\Ana\\AppData\\Roaming' },
      'win32',
      'C:\\Users\\Ana'
    ),
    path.join('C:\\Users\\Ana\\AppData\\Roaming', 'agente-whatsapp')
  )
  assert.equal(
    config.resolverDirConfig(
      { XDG_CONFIG_HOME: '/home/ana/.config-custom' },
      'linux',
      '/home/ana'
    ),
    path.join('/home/ana/.config-custom', 'agente-whatsapp')
  )
  assert.equal(
    config.resolverDirConfig({}, 'darwin', '/Users/ana'),
    path.join('/Users/ana', '.config', 'agente-whatsapp')
  )
  assert.equal(
    config.resolverDirConfig({ AGENTE_CONFIG_DIR: '/tmp/mi-config' }, 'linux', '/home/ana'),
    path.resolve('/tmp/mi-config')
  )
})

test('rutaSocketTerminal usa named pipe en Windows y socket estable en /tmp', () => {
  const win = config.rutaSocketTerminal({}, 'win32')
  assert.ok(win.startsWith('\\\\.\\pipe\\agente-whatsapp-'))
  const linux = config.rutaSocketTerminal({ TMPDIR: '/otro/tmp' }, 'linux')
  assert.ok(linux.startsWith('/tmp/agente-whatsapp-'))
  assert.ok(linux.endsWith('.sock'))
  assert.equal(linux, config.rutaSocketTerminal({}, 'linux'))
  assert.equal(
    config.rutaSocketTerminal({ AGENTE_SOCKET: '/tmp/custom.sock' }, 'linux'),
    '/tmp/custom.sock'
  )
})

test('resolverDatos: sin datos previos usa la carpeta de configuración', (t) => {
  const proyecto = tempDir(t)
  const configDir = tempDir(t)
  const datos = config.resolverDatos({ proyecto, configDir, env: {} })
  assert.equal(datos.base, path.join(configDir, 'datos'))
  assert.equal(datos.auth, path.join(configDir, 'datos', '.wwebjs_auth'))
  assert.equal(datos.log, path.join(configDir, 'datos', 'logs', 'agente_whatsapp.log'))
  assert.equal(datos.tareas, path.join(configDir, 'datos', 'tareas.json'))
})

test('resolverDatos: conserva datos locales antiguos del proyecto', (t) => {
  const proyecto = tempDir(t)
  const configDir = tempDir(t)
  fs.mkdirSync(path.join(proyecto, '.wwebjs_auth'))
  const datos = config.resolverDatos({ proyecto, configDir, env: {} })
  assert.equal(datos.base, proyecto)
  assert.equal(datos.auth, path.join(proyecto, '.wwebjs_auth'))
})

test('resolverDatos respeta variables de entorno específicas', (t) => {
  const proyecto = tempDir(t)
  const configDir = tempDir(t)
  const custom = tempDir(t)
  const datos = config.resolverDatos({
    proyecto,
    configDir,
    env: {
      AGENTE_DATA_DIR: custom,
      TAREAS_FILE: path.join(custom, 'mis-tareas.json'),
      QR_FILE: path.join(custom, 'qr.txt'),
      AGENTE_SOCKET: '/tmp/otro.sock'
    }
  })
  assert.equal(datos.base, custom)
  assert.equal(datos.tareas, path.join(custom, 'mis-tareas.json'))
  assert.equal(datos.qrTxt, path.join(custom, 'qr.txt'))
  assert.equal(datos.socket, '/tmp/otro.sock')
})

test('normalizarConfig completa valores por defecto y valida providers', () => {
  const c = config.normalizarConfig({ provider: 'ollama', providers: [] })
  assert.equal(c.provider, 'ollama')
  assert.equal(c.fallback, true)
  assert.deepEqual(c.providers, {})
  assert.equal(c.timeoutMs, 60000)
})

test('guardarConfig crea el archivo con permisos 600', (t) => {
  const dir = tempDir(t)
  const ruta = path.join(dir, 'config.json')
  const anterior = process.env.AGENTE_CONFIG
  process.env.AGENTE_CONFIG = ruta
  const rutaModulo = require.resolve('../config')
  delete require.cache[rutaModulo]
  try {
    const mod = require('../config')
    mod.guardarConfig({ provider: 'openai', providers: { openai: { apiKey: 'sk-test' } } })
    const datos = JSON.parse(fs.readFileSync(ruta, 'utf8'))
    assert.equal(datos.provider, 'openai')
    assert.equal(datos.providers.openai.apiKey, 'sk-test')
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(ruta).mode & 0o777, 0o600)
    }
  } finally {
    if (anterior === undefined) delete process.env.AGENTE_CONFIG
    else process.env.AGENTE_CONFIG = anterior
    delete require.cache[rutaModulo]
  }
})

test('candidatosNavegador encuentra rutas típicas en Windows, macOS y Linux', () => {
  const win = config.candidatosNavegador(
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
    win.some(p => p.includes(path.join('Google', 'Chrome', 'Application', 'chrome.exe')))
  )
  assert.ok(
    win.some(p => p.includes(path.join('Microsoft', 'Edge', 'Application', 'msedge.exe')))
  )

  const mac = config.candidatosNavegador(
    {},
    { env: { PATH: '' }, platform: 'darwin', home: '/Users/ana' }
  )
  assert.ok(
    mac.includes('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  )
  assert.ok(mac.includes('/Applications/Chromium.app/Contents/MacOS/Chromium'))

  const linux = config.candidatosNavegador(
    {},
    { env: { PATH: '' }, platform: 'linux', home: '/home/ana' }
  )
  assert.ok(linux.includes('/usr/bin/chromium'))
  assert.ok(linux.includes('/usr/bin/google-chrome'))
  assert.ok(linux.some(p => p.includes('flatpak')))
})

test('candidatosNavegador prioriza la ruta configurada', () => {
  const rutas = config.candidatosNavegador(
    { browserPath: '/opt/mi-chrome/chrome' },
    { env: { PATH: '' }, platform: 'linux', home: '/home/ana' }
  )
  assert.equal(rutas[0], '/opt/mi-chrome/chrome')
})

test('buscarEnPath encuentra ejecutables en PATH', (t) => {
  const dir = tempDir(t)
  const nombre = process.platform === 'win32' ? 'chromium.exe' : 'chromium'
  const ruta = path.join(dir, nombre)
  fs.writeFileSync(ruta, '')
  try {
    fs.chmodSync(ruta, 0o755)
  } catch {
    // En Windows no aplica.
  }
  const encontrado = config.buscarEnPath('chromium', {
    env: { PATH: dir },
    platform: process.platform
  })
  assert.equal(encontrado, ruta)
})

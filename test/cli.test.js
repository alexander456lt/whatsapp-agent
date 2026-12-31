'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const RAIZ = path.resolve(__dirname, '..')
const CLI = path.join(RAIZ, 'cli.js')
const PAQUETE = require('../package.json')

function crearEntorno(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-cli-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const home = path.join(base, 'home')
  const configDir = path.join(base, 'config')
  const dataDir = path.join(base, 'data')
  const appData = path.join(home, 'AppData', 'Roaming')
  for (const dir of [home, configDir, dataDir, appData]) {
    fs.mkdirSync(dir, { recursive: true })
  }
  const env = {
    ...process.env,
    NO_COLOR: '1',
    HOME: home,
    USERPROFILE: home,
    APPDATA: appData,
    LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
    XDG_CONFIG_HOME: path.join(home, '.config'),
    AGENTE_CONFIG_DIR: configDir,
    AGENTE_CONFIG: path.join(configDir, 'config.json'),
    AGENTE_DATA_DIR: dataDir,
    AGENTE_SOCKET: path.join(base, 'agente.sock'),
    AGENTE_GESTOR_SERVICIO: 'detached'
  }
  for (const clave of Object.keys(env)) {
    if (/_API_KEY$/.test(clave) || /^(AI_|OLLAMA_|LMSTUDIO_|LLAMACPP_|VLLM_|JAN_|LOCALAI_)/.test(clave)) {
      delete env[clave]
    }
  }
  return { base, home, configDir, dataDir, env }
}

function ejecutarCli(args, env) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    env,
    timeout: 20000
  })
}

test('--version y --help funcionan', (t) => {
  const { env } = crearEntorno(t)
  const version = ejecutarCli(['--version'], env)
  assert.equal(version.status, 0)
  assert.equal(version.stdout.trim(), `agente-whatsapp ${PAQUETE.version}`)

  const ayuda = ejecutarCli(['--help'], env)
  assert.equal(ayuda.status, 0)
  for (const cmd of ['install', 'uninstall', 'doctor', 'config', 'autostart', 'tasks', 'reset']) {
    assert.match(ayuda.stdout, new RegExp(cmd))
  }

  const ayudaInstall = ejecutarCli(['help', 'install'], env)
  assert.equal(ayudaInstall.status, 0)
  assert.match(ayudaInstall.stdout, /--provider/)
  assert.match(ayudaInstall.stdout, /--no-autostart/)
})

test('config set/get/unset/show/reset funcionan con archivo temporal', (t) => {
  const { env } = crearEntorno(t)
  const rutaConfig = env.AGENTE_CONFIG

  let r = ejecutarCli(['config', 'set', 'provider', 'ollama'], env)
  assert.equal(r.status, 0, r.stderr)
  let datos = JSON.parse(fs.readFileSync(rutaConfig, 'utf8'))
  assert.equal(datos.provider, 'ollama')

  r = ejecutarCli(['config', 'set', 'fallback', 'false'], env)
  assert.equal(r.status, 0)
  datos = JSON.parse(fs.readFileSync(rutaConfig, 'utf8'))
  assert.equal(datos.fallback, false)

  r = ejecutarCli(['config', 'set', 'providers.custom.url', 'http://127.0.0.1:1234/v1'], env)
  assert.equal(r.status, 0)
  r = ejecutarCli(['config', 'set', 'providers.custom.apiKey', 'sk-secreta-123456'], env)
  assert.equal(r.status, 0)
  datos = JSON.parse(fs.readFileSync(rutaConfig, 'utf8'))
  assert.equal(datos.providers.custom.url, 'http://127.0.0.1:1234/v1')
  assert.equal(datos.providers.custom.apiKey, 'sk-secreta-123456')

  r = ejecutarCli(['config', 'get', 'providers.custom.url'], env)
  assert.equal(r.status, 0)
  assert.equal(r.stdout.trim(), 'http://127.0.0.1:1234/v1')

  r = ejecutarCli(['config', 'get', 'fallback'], env)
  assert.equal(r.status, 0)
  assert.equal(r.stdout.trim(), 'false')

  r = ejecutarCli(['config', 'show'], env)
  assert.equal(r.status, 0)
  assert.doesNotMatch(r.stdout, /sk-secreta-123456/)
  assert.match(r.stdout, /sk-s…56/)

  r = ejecutarCli(['config', 'show', '--raw'], env)
  assert.equal(r.status, 0)
  assert.match(r.stdout, /sk-secreta-123456/)

  r = ejecutarCli(['config', 'unset', 'providers.custom.url'], env)
  assert.equal(r.status, 0)
  datos = JSON.parse(fs.readFileSync(rutaConfig, 'utf8'))
  assert.equal(datos.providers.custom.url, undefined)

  r = ejecutarCli(['config', 'get', 'no.existe'], env)
  assert.equal(r.status, 1)

  r = ejecutarCli(['config', 'reset', '--yes'], env)
  assert.equal(r.status, 0)
  datos = JSON.parse(fs.readFileSync(rutaConfig, 'utf8'))
  assert.equal(datos.provider, 'auto')
  assert.equal(datos.fallback, true)
})

test('ai set, ai auto y proveedor inválido', (t) => {
  const { env } = crearEntorno(t)
  const rutaConfig = env.AGENTE_CONFIG

  let r = ejecutarCli(['ai', 'set', 'ollama', '--model', 'gemma3:4b'], env)
  assert.equal(r.status, 0, r.stderr)
  let datos = JSON.parse(fs.readFileSync(rutaConfig, 'utf8'))
  assert.equal(datos.provider, 'ollama')
  assert.equal(datos.providers.ollama.model, 'gemma3:4b')

  r = ejecutarCli(['ai', 'auto'], env)
  assert.equal(r.status, 0)
  datos = JSON.parse(fs.readFileSync(rutaConfig, 'utf8'))
  assert.equal(datos.provider, 'auto')

  r = ejecutarCli(['ai', 'set', 'inexistente'], env)
  assert.equal(r.status, 1)
  assert.match(r.stdout + r.stderr, /desconocido/i)
})

test('tasks list, remove y clear', (t) => {
  const { dataDir, env } = crearEntorno(t)
  fs.writeFileSync(
    path.join(dataDir, 'tareas.json'),
    JSON.stringify({
      siguienteId: 3,
      tareas: [
        { id: 'T1', tipo: 'vigilar_chat', chat: 'Grado 11', chatId: '1@g.us' },
        { id: 'T2', tipo: 'auto_responder', chat: 'Grado 11', texto: 'ocupado' }
      ]
    })
  )

  let r = ejecutarCli(['tasks', 'list'], env)
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /T1/)
  assert.match(r.stdout, /Grado 11/)

  r = ejecutarCli(['tasks', 'remove', 'T1'], env)
  assert.equal(r.status, 0)
  let datos = JSON.parse(fs.readFileSync(path.join(dataDir, 'tareas.json'), 'utf8'))
  assert.equal(datos.tareas.length, 1)
  assert.equal(datos.tareas[0].id, 'T2')

  r = ejecutarCli(['tasks', 'clear', '--yes'], env)
  assert.equal(r.status, 0)
  datos = JSON.parse(fs.readFileSync(path.join(dataDir, 'tareas.json'), 'utf8'))
  assert.equal(datos.tareas.length, 0)
})

test('completions genera scripts para bash, zsh, fish y powershell', (t) => {
  const { env } = crearEntorno(t)
  const bash = ejecutarCli(['completions', 'bash'], env)
  assert.equal(bash.status, 0)
  assert.match(bash.stdout, /complete -F _agente_whatsapp_completions/)

  const zsh = ejecutarCli(['completions', 'zsh'], env)
  assert.equal(zsh.status, 0)
  assert.match(zsh.stdout, /#compdef agente-whatsapp/)

  const fish = ejecutarCli(['completions', 'fish'], env)
  assert.equal(fish.status, 0)
  assert.match(fish.stdout, /complete -c agente-whatsapp/)

  const ps = ejecutarCli(['completions', 'powershell'], env)
  assert.equal(ps.status, 0)
  assert.match(ps.stdout, /Register-ArgumentCompleter/)
})

test('uninstall --yes sin servicio instalado no falla y --purge limpia datos temporales', (t) => {
  const { base, configDir, dataDir, env } = crearEntorno(t)
  const rutaConfig = env.AGENTE_CONFIG
  fs.writeFileSync(rutaConfig, JSON.stringify({ provider: 'auto' }))
  fs.mkdirSync(path.join(dataDir, '.wwebjs_auth'), { recursive: true })
  fs.writeFileSync(path.join(dataDir, 'tareas.json'), '{}')

  const r = ejecutarCli(['uninstall', '--yes', '--purge'], env)
  assert.equal(r.status, 0, r.stderr)
  assert.equal(fs.existsSync(rutaConfig), false)
  assert.equal(fs.existsSync(configDir), false)
  assert.equal(fs.existsSync(dataDir), false)
  assert.equal(fs.existsSync(base), true)
})

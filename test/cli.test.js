'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const CLI = path.join(ROOT, 'cli.js')
const PACKAGE = require('../package.json')

function createEnv(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-cli-'))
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
    XDG_DATA_HOME: path.join(home, '.local', 'share'),
    WA_AGENT_CONFIG_DIR: configDir,
    WA_AGENT_CONFIG: path.join(configDir, 'config.json'),
    WA_AGENT_DATA_DIR: dataDir,
    WA_AGENT_SOCKET: path.join(base, 'agent.sock'),
    WA_AGENT_SERVICE_MANAGER: 'detached'
  }
  for (const key of Object.keys(env)) {
    if (
      /_API_KEY$/.test(key) ||
      /^(AI_|OLLAMA_|LMSTUDIO_|LLAMACPP_|VLLM_|JAN_|LOCALAI_)/.test(key)
    ) {
      delete env[key]
    }
  }
  return { base, home, configDir, dataDir, env }
}

function runCli(args, env) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    env,
    timeout: 20000
  })
}

test('--version and --help work, and every command has its own -h help', (t) => {
  const { env } = createEnv(t)
  const version = runCli(['--version'], env)
  assert.equal(version.status, 0)
  assert.equal(version.stdout.trim(), `whatsapp-agent ${PACKAGE.version}`)

  const bare = runCli([], env)
  assert.equal(bare.status, 0)
  assert.equal(bare.stdout, '')
  assert.equal(bare.stderr, '')

  const help = runCli(['--help'], env)
  assert.equal(help.status, 0)
  for (const section of ['DESCRIPTION', 'USAGE', 'FLAGS', 'GLOBAL FLAGS', 'COMMANDS']) {
    assert.match(help.stdout, new RegExp(`^${section}$`, 'm'))
  }
  for (const cmd of ['install', 'uninstall', 'doctor', 'config', 'autostart', 'tasks', 'man', 'reset']) {
    assert.match(help.stdout, new RegExp(cmd))
  }

  const helpInstall = runCli(['help', 'install'], env)
  assert.equal(helpInstall.status, 0)
  assert.match(helpInstall.stdout, /--provider/)
  assert.match(helpInstall.stdout, /--no-autostart/)

  const installFlag = runCli(['install', '-h'], env)
  assert.equal(installFlag.status, 0)
  assert.match(installFlag.stdout, /whatsapp-agent install/)
  assert.match(installFlag.stdout, /--no-start/)
  assert.doesNotMatch(installFlag.stdout, /Usage: whatsapp-agent <command>/)

  const logsFlag = runCli(['logs', '--help'], env)
  assert.equal(logsFlag.status, 0)
  assert.match(logsFlag.stdout, /--follow/)
  assert.match(logsFlag.stdout, /whatsapp-agent logs/)
  assert.doesNotMatch(logsFlag.stdout, /Usage: whatsapp-agent <command>/)

  const statusFlag = runCli(['status', '-h'], env)
  assert.equal(statusFlag.status, 0)
  assert.match(statusFlag.stdout, /whatsapp-agent status/)
  assert.match(statusFlag.stdout, /--json/)

  const versionFlag = runCli(['version', '-h'], env)
  assert.equal(versionFlag.status, 0)
  assert.match(versionFlag.stdout, /whatsapp-agent version/)
  assert.doesNotMatch(versionFlag.stdout, /^whatsapp-agent \d/m)

  const helpFlag = runCli(['help', '-h'], env)
  assert.equal(helpFlag.status, 0)
  assert.match(helpFlag.stdout, /whatsapp-agent help/)
})

test('man command exposes the generated manual page', (t) => {
  const { env } = createEnv(t)
  const source = runCli(['man', '--path'], env)
  assert.equal(source.status, 0, source.stderr)
  const manFile = source.stdout.trim()
  assert.equal(manFile, path.join(ROOT, 'man', 'whatsapp-agent.1'))
  assert.ok(fs.existsSync(manFile))
  const content = fs.readFileSync(manFile, 'utf8')
  assert.match(content, /^\.TH WHATSAPP-AGENT 1/m)
  assert.match(content, /whatsapp-agent install/)

  const help = runCli(['man', '-h'], env)
  assert.equal(help.status, 0)
  assert.match(help.stdout, /USAGE\n\s+whatsapp-agent man/)
  for (const section of ['DESCRIPTION', 'USAGE', 'FLAGS', 'GLOBAL FLAGS', 'COMMANDS']) {
    assert.match(help.stdout, new RegExp(`^${section}$`, 'm'))
  }
})

test('config set/get/unset/show/reset work on a temporary file', (t) => {
  const { env } = createEnv(t)
  const configFile = env.WA_AGENT_CONFIG

  let r = runCli(['config', 'set', 'provider', 'ollama'], env)
  assert.equal(r.status, 0, r.stderr)
  let data = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  assert.equal(data.provider, 'ollama')

  r = runCli(['config', 'set', 'fallback', 'false'], env)
  assert.equal(r.status, 0)
  data = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  assert.equal(data.fallback, false)

  r = runCli(['config', 'set', 'providers.custom.url', 'http://127.0.0.1:1234/v1'], env)
  assert.equal(r.status, 0)
  r = runCli(['config', 'set', 'providers.custom.apiKey', 'sk-secret-123456'], env)
  assert.equal(r.status, 0)
  data = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  assert.equal(data.providers.custom.url, 'http://127.0.0.1:1234/v1')
  assert.equal(data.providers.custom.apiKey, 'sk-secret-123456')

  r = runCli(['config', 'get', 'providers.custom.url'], env)
  assert.equal(r.status, 0)
  assert.equal(r.stdout.trim(), 'http://127.0.0.1:1234/v1')

  r = runCli(['config', 'get', 'fallback'], env)
  assert.equal(r.status, 0)
  assert.equal(r.stdout.trim(), 'false')

  r = runCli(['config', 'show'], env)
  assert.equal(r.status, 0)
  assert.doesNotMatch(r.stdout, /sk-secret-123456/)
  assert.match(r.stdout, /sk-s…56/)

  r = runCli(['config', 'show', '--raw'], env)
  assert.equal(r.status, 0)
  assert.match(r.stdout, /sk-secret-123456/)

  r = runCli(['config', 'unset', 'providers.custom.url'], env)
  assert.equal(r.status, 0)
  data = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  assert.equal(data.providers.custom.url, undefined)

  r = runCli(['config', 'get', 'does.not.exist'], env)
  assert.equal(r.status, 1)

  r = runCli(['config', 'reset', '--yes'], env)
  assert.equal(r.status, 0)
  data = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  assert.equal(data.provider, 'auto')
  assert.equal(data.fallback, true)
})

test('ai set, ai auto and invalid provider', (t) => {
  const { env } = createEnv(t)
  const configFile = env.WA_AGENT_CONFIG

  let r = runCli(['ai', 'set', 'ollama', '--model', 'gemma3:4b'], env)
  assert.equal(r.status, 0, r.stderr)
  let data = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  assert.equal(data.provider, 'ollama')
  assert.equal(data.providers.ollama.model, 'gemma3:4b')

  r = runCli(['ai', 'auto'], env)
  assert.equal(r.status, 0)
  data = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  assert.equal(data.provider, 'auto')

  r = runCli(['ai', 'set', 'nonexistent'], env)
  assert.equal(r.status, 1)
  assert.match(r.stdout + r.stderr, /Unknown provider/i)
})

test('tasks list, remove and clear', (t) => {
  const { dataDir, env } = createEnv(t)
  fs.writeFileSync(
    path.join(dataDir, 'tasks.json'),
    JSON.stringify({
      nextId: 3,
      tasks: [
        { id: 'T1', type: 'watch_chat', chat: 'Grade 11', chatId: '1@g.us' },
        { id: 'T2', type: 'auto_reply', chat: 'Grade 11', text: 'busy' }
      ]
    })
  )

  let r = runCli(['tasks', 'list'], env)
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /T1/)
  assert.match(r.stdout, /Grade 11/)

  r = runCli(['tasks', 'remove', 'T1'], env)
  assert.equal(r.status, 0)
  let data = JSON.parse(fs.readFileSync(path.join(dataDir, 'tasks.json'), 'utf8'))
  assert.equal(data.tasks.length, 1)
  assert.equal(data.tasks[0].id, 'T2')

  r = runCli(['tasks', 'clear', '--yes'], env)
  assert.equal(r.status, 0)
  data = JSON.parse(fs.readFileSync(path.join(dataDir, 'tasks.json'), 'utf8'))
  assert.equal(data.tasks.length, 0)
})

test('status --json reports English keys and exit code 3 when inactive', (t) => {
  const { env } = createEnv(t)
  fs.writeFileSync(env.WA_AGENT_CONFIG, JSON.stringify({ provider: 'auto' }))
  const r = runCli(['status', '--json'], env)
  assert.equal(r.status, 3, r.stderr)
  const data = JSON.parse(r.stdout)
  assert.equal(data.service.active, false)
  assert.equal(data.platform.manager, 'detached')
  assert.equal(data.config.path, env.WA_AGENT_CONFIG)
  assert.ok(Array.isArray(data.ai.detected))
  assert.equal(data.tasks, 0)
})

test('completions generates scripts for bash, zsh, fish and powershell', (t) => {
  const { env } = createEnv(t)
  const bash = runCli(['completions', 'bash'], env)
  assert.equal(bash.status, 0)
  assert.match(bash.stdout, /complete -F _whatsapp_agent_completions/)

  const zsh = runCli(['completions', 'zsh'], env)
  assert.equal(zsh.status, 0)
  assert.match(zsh.stdout, /#compdef whatsapp-agent/)

  const fish = runCli(['completions', 'fish'], env)
  assert.equal(fish.status, 0)
  assert.match(fish.stdout, /complete -c whatsapp-agent/)

  const ps = runCli(['completions', 'powershell'], env)
  assert.equal(ps.status, 0)
  assert.match(ps.stdout, /Register-ArgumentCompleter/)
})

test('uninstall --yes without an installed service does not fail and --purge cleans temporary data', (t) => {
  const { base, configDir, dataDir, env } = createEnv(t)
  const configFile = env.WA_AGENT_CONFIG
  fs.writeFileSync(configFile, JSON.stringify({ provider: 'auto' }))
  fs.mkdirSync(path.join(dataDir, '.wwebjs_auth'), { recursive: true })
  fs.writeFileSync(path.join(dataDir, 'tasks.json'), '{}')

  const r = runCli(['uninstall', '--yes', '--purge'], env)
  assert.equal(r.status, 0, r.stderr)
  assert.equal(fs.existsSync(configFile), false)
  assert.equal(fs.existsSync(configDir), false)
  assert.equal(fs.existsSync(dataDir), false)
  assert.equal(fs.existsSync(base), true)
})

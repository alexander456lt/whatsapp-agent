#!/usr/bin/env node
'use strict'

// WhatsApp Agent CLI (Linux, macOS and Windows).
// Commands:
//   install, uninstall, on, off, restart, status, logs, qr, reset, terminal
//   ai, config, tasks, autostart, doctor, man, completions, version, help

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')
const readline = require('readline')

const {
  PROJECT_DIR,
  CONFIG_DIR,
  CONFIG_PATH,
  PATHS,
  DEFAULT_CONFIG,
  loadConfig,
  saveConfig,
  detectBrowser,
  findInPath
} = require('./config')
const {
  LOCAL_OPENAI_PROVIDERS,
  CLOUD_PROVIDERS,
  normalizeProviderName,
  detectProviders,
  createAIClient
} = require('./ai')
const { getBackend, compactTimestamp } = require('./service')
const { run, sleep } = require('./util')

const LOGS_DIR = PATHS.logsDir
const LOG_PATH = PATHS.log
const QR_TXT_PATH = PATHS.qrTxt
const QR_PNG_PATH = PATHS.qrPng
const TASKS_PATH = PATHS.tasks
const AUTH_PATH = PATHS.auth
const SOCKET_PATH = PATHS.socket
const PID_PATH = PATHS.pid

const CLI_NAME = 'whatsapp-agent'

// ---------------------------------------------------------------------------
// Colored output and general helpers
// ---------------------------------------------------------------------------

function useColor() {
  return (
    Boolean(process.stdout.isTTY) &&
    !process.env.NO_COLOR &&
    process.env.TERM !== 'dumb'
  )
}

const paint = (code, text) =>
  useColor() ? `\x1b[${code}m${text}\x1b[0m` : String(text)
const red = text => paint('31', text)
const green = text => paint('32', text)
const yellow = text => paint('33', text)
const blue = text => paint('36', text)
const gray = text => paint('90', text)
const bold = text => paint('1', text)

function packageVersion() {
  try {
    return require('./package.json').version || '0.0.0'
  } catch {
    return '0.0.0'
  }
}

function ask(text) {
  if (!process.stdin.isTTY) return Promise.resolve('')
  return new Promise(resolve => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    })
    rl.question(text, answer => {
      rl.close()
      resolve(String(answer || '').trim())
    })
  })
}

function normalizeArgs(argv) {
  const positional = []
  const options = {}
  const withValue = new Set([
    'provider',
    'model',
    'url',
    'api-key',
    'apikey',
    'browser',
    'lines',
    'n',
    'key'
  ])
  const alias = {
    y: 'yes',
    f: 'follow',
    h: 'help',
    v: 'version',
    n: 'lines'
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('-') || arg === '-') {
      positional.push(arg)
      continue
    }
    if (arg === '--') {
      positional.push(...argv.slice(i + 1))
      break
    }
    let name = arg.replace(/^-+/, '')
    let value = true
    const eq = name.indexOf('=')
    if (eq >= 0) {
      value = name.slice(eq + 1)
      name = name.slice(0, eq)
    } else if (withValue.has(name)) {
      value = argv[++i]
      if (value === undefined) value = ''
    }
    if (alias[name]) name = alias[name]
    if (name === 'apikey') name = 'api-key'
    options[name] = value
  }
  return {
    command: positional[0] || '',
    rest: positional.slice(1),
    options
  }
}

function configWithFlags(original, options) {
  const config = {
    ...original,
    providers: { ...(original.providers || {}) }
  }
  const providerFlag = options.provider
    ? normalizeProviderName(options.provider)
    : ''
  if (providerFlag) config.provider = providerFlag
  if (options.model) config.model = options.model
  if (options.url) config.url = options.url
  if (options['api-key']) config.apiKey = options['api-key']
  if (options.browser) config.browserPath = options.browser

  const id =
    providerFlag && providerFlag !== 'auto'
      ? providerFlag
      : config.provider && config.provider !== 'auto'
        ? normalizeProviderName(config.provider)
        : ''
  if (id) {
    config.providers[id] = { ...(config.providers[id] || {}) }
    if (options.model) config.providers[id].model = options.model
    if (options.url) config.providers[id].url = options.url
    if (options['api-key']) config.providers[id].apiKey = options['api-key']
  }
  return config
}

function detectionOptions(options) {
  return {
    provider: options.provider
      ? normalizeProviderName(options.provider)
      : undefined,
    model: options.model || undefined
  }
}

async function detectWithFlags(config, options) {
  const flags = configWithFlags(config, options)
  const { candidates } = await detectProviders(flags, detectionOptions(options))
  return candidates
}

function writeAtomic(file, content, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.tmp-${process.pid}`
  fs.writeFileSync(temp, content, mode ? { mode } : undefined)
  if (mode) {
    try {
      fs.chmodSync(temp, mode)
    } catch {
      // Windows or a system without POSIX permissions.
    }
  }
  try {
    fs.renameSync(temp, file)
  } catch (err) {
    try {
      fs.rmSync(file, { force: true })
      fs.renameSync(temp, file)
    } catch {
      try {
        fs.rmSync(temp, { force: true })
      } catch {
        // Nothing else to do.
      }
      throw err
    }
  }
}

function shellQuote(text) {
  return `'${String(text).replace(/'/g, `'\\''`)}'`
}

function launcherPath() {
  if (process.platform === 'win32') {
    const base =
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
    return path.join(
      base,
      'Programs',
      CLI_NAME,
      `${CLI_NAME}.cmd`
    )
  }
  const base =
    process.env.XDG_BIN_HOME || path.join(os.homedir(), '.local', 'bin')
  return path.join(base, CLI_NAME)
}

function installLauncher() {
  const file = launcherPath()
  const cli = path.join(PROJECT_DIR, 'cli.js')
  if (process.platform === 'win32') {
    const content = `@echo off\r\n"${process.execPath}" "${cli}" %*\r\n`
    writeAtomic(file, content)
  } else {
    const content = `#!/bin/sh\nexec ${shellQuote(process.execPath)} ${shellQuote(cli)} "$@"\n`
    writeAtomic(file, content, 0o755)
  }
  return file
}

function removeLauncher() {
  const file = launcherPath()
  if (!fs.existsSync(file)) return false
  try {
    fs.rmSync(file, { force: true })
    return true
  } catch {
    return false
  }
}

function manPageSource() {
  return path.join(PROJECT_DIR, 'man', 'whatsapp-agent.1')
}

function installedManPage() {
  const base =
    process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share')
  return path.join(base, 'man', 'man1', 'whatsapp-agent.1')
}

function installManPage() {
  const source = manPageSource()
  if (!fs.existsSync(source)) return ''
  const target = installedManPage()
  writeAtomic(target, fs.readFileSync(source))
  return target
}

function removeManPage() {
  const target = installedManPage()
  if (!fs.existsSync(target)) return false
  try {
    fs.rmSync(target, { force: true })
    return true
  } catch {
    return false
  }
}

function cleanSocketFile() {
  if (process.platform === 'win32') return
  if (path.isAbsolute(SOCKET_PATH)) {
    try {
      fs.rmSync(SOCKET_PATH, { force: true })
    } catch {
      // No socket file.
    }
  }
}

function formatDate(value) {
  if (!value) return ''
  try {
    const d = new Date(value)
    if (Number.isNaN(d.getTime())) return String(value)
    return d.toLocaleString('en-US')
  } catch {
    return String(value)
  }
}

function readLastLines(count, file = LOG_PATH) {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const { size } = fs.fstatSync(fd)
    if (!size) return []
    const maxBytes = 4 * 1024 * 1024
    let block = 64 * 1024
    let content = ''
    while (true) {
      const readSize = Math.min(block, size)
      const buffer = Buffer.alloc(readSize)
      fs.readSync(fd, buffer, 0, readSize, size - readSize)
      content = buffer.toString('utf8') + content
      const lines = content.split(/\r?\n/)
      if (
        lines.length - 1 >= count ||
        readSize >= size ||
        content.length >= maxBytes
      ) {
        break
      }
      block *= 2
    }
    const lines = content.split(/\r?\n/)
    if (lines.length && lines[lines.length - 1] === '') lines.pop()
    return lines.slice(-count)
  } catch {
    return []
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch {
        // Nothing else to do.
      }
    }
  }
}

function inPath(dir) {
  const pathEnv = process.env.PATH || process.env.Path || ''
  const target = path.resolve(dir)
  return pathEnv
    .split(path.delimiter)
    .filter(Boolean)
    .some(d => path.resolve(d) === target)
}

// ---------------------------------------------------------------------------
// Browser and system tool installation
// ---------------------------------------------------------------------------

function browserPackagePlan() {
  if (process.platform === 'win32') {
    const winget = findInPath('winget')
    if (!winget) return null
    return {
      display:
        'winget install --id Chromium.Chromium -e --accept-source-agreements --accept-package-agreements',
      cmd: winget,
      args: [
        'install',
        '--id',
        'Chromium.Chromium',
        '-e',
        '--accept-source-agreements',
        '--accept-package-agreements'
      ]
    }
  }
  if (process.platform === 'darwin') {
    const brew = findInPath('brew')
    if (!brew) return null
    return {
      display: 'brew install --cask chromium',
      cmd: brew,
      args: ['install', '--cask', 'chromium']
    }
  }

  const isRoot = typeof process.getuid === 'function' && process.getuid() === 0
  const sudo = isRoot ? '' : findInPath('sudo')
  if (!isRoot && !sudo) return null
  const prefix = sudo ? [sudo] : []
  const managers = [
    {
      bin: 'pacman',
      args: ['-S', '--needed', '--noconfirm', 'chromium'],
      display: 'pacman -S --needed --noconfirm chromium'
    },
    {
      bin: 'apt-get',
      args: ['install', '-y', 'chromium'],
      display: 'apt-get install -y chromium'
    },
    {
      bin: 'dnf',
      args: ['install', '-y', 'chromium'],
      display: 'dnf install -y chromium'
    },
    {
      bin: 'zypper',
      args: ['--non-interactive', 'install', 'chromium'],
      display: 'zypper --non-interactive install chromium'
    },
    {
      bin: 'apk',
      args: ['add', 'chromium'],
      display: 'apk add chromium'
    }
  ]
  for (const manager of managers) {
    const file = findInPath(manager.bin)
    if (!file) continue
    return {
      display: `${sudo ? 'sudo ' : ''}${manager.display}`,
      cmd: file,
      args: [...prefix, ...manager.args]
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// ollama: status, startup and installation
// ---------------------------------------------------------------------------

async function ollamaLocalStatus(url = 'http://127.0.0.1:11434') {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 1500)
  try {
    const res = await fetch(`${url}/api/tags`, { signal: controller.signal })
    if (!res.ok) return { active: false, models: [] }
    const data = await res.json().catch(() => ({}))
    const models = Array.isArray(data.models)
      ? data.models.map(m => m.name || m.model).filter(Boolean)
      : []
    return { active: true, models }
  } catch {
    return { active: false, models: [] }
  } finally {
    clearTimeout(timer)
  }
}

function startOllamaDetached() {
  const ollama = findInPath('ollama')
  if (!ollama) return false
  try {
    const child = spawn(ollama, ['serve'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    })
    child.unref()
    return true
  } catch {
    return false
  }
}

async function startOllama(interactive) {
  if (process.platform === 'linux') {
    if (findInPath('systemctl')) {
      const user = run(
        'systemctl',
        ['--user', 'list-unit-files', 'ollama.service'],
        { timeout: 8000 }
      )
      if (user.ok && /ollama\.service/.test(user.stdout)) {
        const active =
          run('systemctl', ['--user', 'is-active', 'ollama.service']).stdout ===
          'active'
        if (active) return true
        const r = run('systemctl', ['--user', 'start', 'ollama.service'], {
          timeout: 20000
        })
        if (r.ok) {
          await sleep(1500)
          return true
        }
      }
      const system = run(
        'systemctl',
        ['list-unit-files', 'ollama.service'],
        { timeout: 8000 }
      )
      if (system.ok && /ollama\.service/.test(system.stdout)) {
        const active =
          run('systemctl', ['is-active', 'ollama.service'], {
            timeout: 8000
          }).stdout === 'active'
        if (active) return true
        let r = run(
          'sudo',
          ['-n', 'systemctl', 'start', 'ollama.service'],
          { timeout: 15000 }
        )
        if (!r.ok && interactive) {
          console.log(gray('Starting ollama.service (it may ask for your password)...'))
          r = run('systemctl', ['start', 'ollama.service'], {
            inherit: true,
            timeout: 30000
          })
        }
        if (r.ok) {
          await sleep(1500)
          return true
        }
      }
    }
  } else if (process.platform === 'darwin') {
    const brew = findInPath('brew')
    if (brew) {
      const r = run(brew, ['services', 'start', 'ollama'], {
        timeout: 30000
      })
      if (r.ok) {
        await sleep(1500)
        return true
      }
    }
  }

  if (startOllamaDetached()) {
    await sleep(2000)
    const status = await ollamaLocalStatus()
    if (status.active) return true
  }
  return false
}

async function installOllama(interactive) {
  if (process.platform === 'linux') {
    const r = run(
      'bash',
      ['-lc', 'curl -fsSL https://ollama.com/install.sh | sh'],
      { inherit: true, timeout: 300000 }
    )
    return r.ok
  }
  if (process.platform === 'darwin') {
    const brew = findInPath('brew')
    if (brew) {
      const r = run(brew, ['install', 'ollama'], {
        inherit: true,
        timeout: 300000
      })
      if (r.ok) return true
    }
    console.log(
      gray('Download Ollama for macOS from https://ollama.com/download/mac and run install again.')
    )
    return false
  }
  if (process.platform === 'win32') {
    const winget = findInPath('winget')
    if (winget) {
      const r = run(
        winget,
        [
          'install',
          '--id',
          'Ollama.Ollama',
          '-e',
          '--accept-source-agreements',
          '--accept-package-agreements'
        ],
        { inherit: true, timeout: 300000 }
      )
      if (r.ok) return true
    }
    console.log(
      gray('Download Ollama for Windows from https://ollama.com/download/windows and run install again.')
    )
    return false
  }
  return false
}

async function tryPrepareAI({ config, options, interactive, yes }) {
  const ollama = findInPath('ollama')
  if (ollama) {
    console.log(
      blue('🔧 Ollama is installed but did not respond. Trying to start it...')
    )
    await startOllama(interactive)
    let detected = await detectWithFlags(config, options)
    if (detected.length) return detected

    const status = await ollamaLocalStatus()
    if (status.active && status.models.length === 0) {
      const wants = yes
        ? true
        : interactive
          ? !/^n/i.test(
              await ask(
                'Ollama has no models. Download qwen2.5:3b (~1.9 GB)? [Y/n] '
              )
            )
          : false
      if (wants) {
        console.log(blue('⬇️ Downloading model qwen2.5:3b...'))
        run(ollama, ['pull', 'qwen2.5:3b'], { inherit: true })
        detected = await detectWithFlags(config, options)
        if (detected.length) return detected
      }
    }
    return detected
  }

  const wantsInstall = yes
    ? true
    : interactive
      ? !/^n/i.test(
          await ask(
            'There is no AI provider. Install Ollama now? [Y/n] '
          )
        )
      : false
  if (!wantsInstall) return []

  console.log(blue('📥 Installing Ollama...'))
  const installed = await installOllama(interactive)
  if (!installed) {
    console.log(yellow('⚠️ Ollama installation did not finish correctly.'))
    return []
  }
  await startOllama(interactive)
  const ollamaPath = findInPath('ollama')
  if (ollamaPath) {
    console.log(blue('⬇️ Downloading model qwen2.5:3b...'))
    run(ollamaPath, ['pull', 'qwen2.5:3b'], { inherit: true })
  }
  return detectWithFlags(config, options)
}

// ---------------------------------------------------------------------------
// install
// ---------------------------------------------------------------------------

function ensureLinger() {
  if (process.platform !== 'linux') return null
  if (!findInPath('loginctl')) return null
  const username = os.userInfo().username
  const query = run(
    'loginctl',
    ['show-user', username, '-p', 'Linger', '--value'],
    { timeout: 8000 }
  )
  if (query.ok && query.stdout.trim() === 'yes') return true

  let r = run('loginctl', ['enable-linger', username], { timeout: 8000 })
  if (!r.ok) {
    r = run('sudo', ['-n', 'loginctl', 'enable-linger', username], {
      timeout: 8000
    })
  }
  if (r.ok) {
    console.log(
      green('✓') + ' Lingering enabled (the agent keeps running after logout).'
    )
    return true
  }
  console.log(
    yellow(
      `⚠️ Could not enable lingering automatically. Run: sudo loginctl enable-linger ${username}`
    )
  )
  return false
}

async function cmdInstall(options) {
  const yes = Boolean(options.yes)
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY)
  const backend = getBackend()

  console.log(bold('🤖 WhatsApp Agent installation') + gray(` v${packageVersion()}`))
  console.log(gray(`Project: ${PROJECT_DIR}`))
  console.log(gray(`System: ${process.platform} ${process.arch} · Manager: ${backend.name}`))

  const major = Number(String(process.versions.node).split('.')[0])
  if (major < 18) {
    console.log(red(`❌ Node.js 18+ required (you have ${process.version}).`))
    return 1
  }
  console.log(green('✓') + ` Node.js ${process.version}`)

  // 1. Browser
  let browser = options.browser || detectBrowser(loadConfig())
  if (!browser) {
    console.log(yellow('⚠️ Chromium/Chrome/Brave/Edge not found.'))
    const plan = browserPackagePlan()
    let install = false
    if (plan) {
      if (yes) install = true
      else if (interactive) {
        const answer = await ask(
          'Install a browser with the package manager? [Y/n] '
        )
        install = !/^n/i.test(answer)
      }
      if (install) {
        console.log(gray(`$ ${plan.display}`))
        const r = run(plan.cmd, plan.args, {
          inherit: true,
          timeout: 300000
        })
        if (!r.ok) {
          console.log(
            yellow('⚠️ Could not install it; continuing with what is available.')
          )
        }
      }
    } else {
      console.log(
        yellow(
          'Install Chromium/Chrome/Edge manually or use --browser <path>. ' +
            'Otherwise Puppeteer will try to use its own browser.'
        )
      )
    }
    browser = options.browser || detectBrowser(loadConfig())
  }
  if (browser) {
    console.log(green('✓') + ` Browser: ${browser}`)
  } else if (options.browser) {
    console.log(yellow(`⚠️ Browser path does not exist: ${options.browser}`))
  } else {
    console.log(
      yellow('⚠️ No system browser; Puppeteer will download its own.')
    )
  }

  // 2. Node dependencies
  const whatsappModule = path.join(PROJECT_DIR, 'node_modules', 'whatsapp-web.js')
  if (options.force || !fs.existsSync(whatsappModule)) {
    const npm = findInPath('npm')
    if (!npm) {
      console.log(red('❌ Could not find npm in PATH.'))
      return 1
    }
    console.log(blue('📦 Installing Node dependencies (npm install)...'))
    const r = run(npm, ['install', '--no-audit', '--no-fund'], {
      cwd: PROJECT_DIR,
      inherit: true,
      timeout: 600000
    })
    if (!r.ok) {
      console.log(red('❌ npm install failed.'))
      return 1
    }
    console.log(green('✓') + ' Dependencies installed.')
  } else {
    console.log(
      green('✓') +
        ' Node dependencies already installed (use --force to reinstall).'
    )
  }

  // 3. Detect AI
  const baseConfig = loadConfig()
  console.log(blue('🔍 Detecting AI services...'))
  let candidates = await detectWithFlags(baseConfig, options)
  if (!candidates.length) {
    console.log(yellow('⚠️ No AI service detected.'))
    candidates = await tryPrepareAI({
      config: baseConfig,
      options,
      interactive,
      yes
    })
  }

  if (candidates.length) {
    console.log(
      green('✓') + ` ${candidates.length} AI service(s) detected:`
    )
    candidates.forEach((cand, i) => {
      console.log(
        `  ${i + 1}. ${bold(cand.name)} · ${cand.model} ${gray(`(${cand.url})`)}${
          cand.local ? ' ' + green('[local]') : ''
        }`
      )
    })
  } else {
    console.log(yellow('⚠️ No AI provider is available yet.'))
    console.log(
      gray(
        '   You can configure one on the fly with environment variables, for example:\n' +
          '     OPENAI_API_KEY=... whatsapp-agent install --provider openai\n' +
          '     GROQ_API_KEY=... whatsapp-agent install --provider groq\n' +
          '     whatsapp-agent install --provider openai-compatible --url http://127.0.0.1:1234/v1 --model <model>'
      )
    )
  }

  // 4. Choose provider
  let chosenProvider = options.provider
    ? normalizeProviderName(options.provider)
    : 'auto'
  let chosenCandidate = null
  const requested = options.provider
    ? normalizeProviderName(options.provider)
    : ''
  if (requested && requested !== 'auto') {
    chosenCandidate = candidates.find(c => c.id === requested) || null
  } else if (candidates.length) {
    if (requested === 'auto' || yes || !interactive) {
      chosenProvider = 'auto'
      chosenCandidate = candidates[0]
    } else {
      const answer = await ask(
        `Choose provider [Enter = automatic, 1-${candidates.length}]: `
      )
      const num = Number.parseInt(answer, 10)
      if (Number.isInteger(num) && num >= 1 && num <= candidates.length) {
        chosenCandidate = candidates[num - 1]
        chosenProvider = chosenCandidate.id
      } else if (answer) {
        const byId = candidates.find(
          c => c.id === normalizeProviderName(answer)
        )
        if (byId) {
          chosenCandidate = byId
          chosenProvider = byId.id
        } else {
          chosenProvider = 'auto'
          chosenCandidate = candidates[0]
        }
      } else {
        chosenProvider = 'auto'
        chosenCandidate = candidates[0]
      }
    }
  } else if (requested && requested !== 'auto') {
    chosenProvider = requested
  }

  // 5. Save configuration
  const finalConfig = {
    ...baseConfig,
    provider: chosenProvider,
    model: options.model || baseConfig.model || '',
    url: options.url || baseConfig.url || '',
    apiKey: options['api-key'] || baseConfig.apiKey || '',
    browserPath: browser || baseConfig.browserPath || '',
    fallback: baseConfig.fallback !== false,
    timeoutMs: baseConfig.timeoutMs || 60000,
    providers: { ...(baseConfig.providers || {}) }
  }

  const savedKeys = []
  for (const cand of candidates) {
    if (!cand.apiKey) continue
    const current = finalConfig.providers[cand.id] || {}
    if (current.apiKey !== cand.apiKey) {
      finalConfig.providers[cand.id] = { ...current, apiKey: cand.apiKey }
      savedKeys.push(cand.name)
    }
  }

  const targetId =
    chosenProvider !== 'auto'
      ? chosenProvider
      : options.provider && options.provider !== 'auto'
        ? normalizeProviderName(options.provider)
        : ''
  if (targetId) {
    finalConfig.providers[targetId] = {
      ...(finalConfig.providers[targetId] || {})
    }
    if (options.model) finalConfig.providers[targetId].model = options.model
    if (options.url) finalConfig.providers[targetId].url = options.url
    if (options['api-key']) {
      finalConfig.providers[targetId].apiKey = options['api-key']
    }
    if (chosenCandidate) {
      if (!finalConfig.providers[targetId].url) {
        finalConfig.providers[targetId].url = chosenCandidate.url
      }
      if (!finalConfig.providers[targetId].model) {
        finalConfig.providers[targetId].model = chosenCandidate.model
      }
      if (chosenCandidate.apiKey && !finalConfig.providers[targetId].apiKey) {
        finalConfig.providers[targetId].apiKey = chosenCandidate.apiKey
      }
    }
  } else if (options.url) {
    finalConfig.providers.custom = {
      ...(finalConfig.providers.custom || {}),
      url: options.url,
      ...(options.model ? { model: options.model } : {}),
      ...(options['api-key'] ? { apiKey: options['api-key'] } : {})
    }
  }

  saveConfig(finalConfig)
  try {
    fs.mkdirSync(LOGS_DIR, { recursive: true })
    fs.mkdirSync(PATHS.base, { recursive: true })
  } catch {
    // Retried when writing the unit/service.
  }
  console.log(
    green('✓') + ` Configuration saved to ${CONFIG_PATH} (mode 600).`
  )
  if (chosenProvider === 'auto') {
    const p = candidates[0]
    console.log(
      green('✓') +
        ` AI: automatic mode${p ? ` (would currently use ${p.name} · ${p.model})` : ''}.`
    )
  } else {
    const p = candidates.find(c => c.id === chosenProvider)
    console.log(green('✓') + ` AI: ${chosenProvider}${p ? ` · ${p.model}` : ''}.`)
  }
  if (savedKeys.length) {
    console.log(
      gray(`   API keys saved to the configuration: ${savedKeys.join(', ')}`)
    )
  }

  // 6. Service and launcher
  if (typeof backend.migrateDropins === 'function') {
    for (const msg of backend.migrateDropins()) {
      console.log(
        msg.type === 'warning' ? yellow(`⚠️ ${msg.text}`) : blue(`🔧 ${msg.text}`)
      )
    }
  }

  const autoStart = !options['no-autostart']
  const installation = backend.install({ autoStart })
  if (!installation.ok) {
    console.log(
      red(
        `❌ Could not configure the service (${backend.name}): ${
          installation.error || 'unknown error'
        }`
      )
    )
    if (installation.warning) console.log(gray(installation.warning))
    return 1
  }
  if (installation.warning) console.log(yellow(`⚠️ ${installation.warning}`))

  if (backend.id === 'systemd') ensureLinger()

  let binPath = ''
  try {
    binPath = installLauncher()
    console.log(green('✓') + ` Launcher installed: ${binPath}`)
  } catch (err) {
    console.log(yellow(`⚠️ Could not create the launcher: ${err.message}`))
  }

  try {
    const manPath = installManPage()
    if (manPath) console.log(green('✓') + ` Man page installed: ${manPath}`)
  } catch (err) {
    console.log(yellow(`⚠️ Could not install the man page: ${err.message}`))
  }

  if (!options['no-start']) {
    const previous = backend.status()
    const r = previous.active ? backend.restart() : backend.start()
    if (!r.ok) {
      console.log(red('❌ Could not start the agent.'))
      if (r.error) console.log(gray(r.error))
      console.log(gray(`   Check the log: ${LOG_PATH}`))
      return 1
    }
    await sleep(1500)
    const finalStatus = backend.status()
    if (finalStatus.active) {
      console.log(
        green('✅ Service active.') +
          gray(` (PID ${finalStatus.pid || '?'})`)
      )
    } else {
      console.log(
        yellow(
          `⚠️ Service ended in state: ${finalStatus.state || 'unknown'}`
        )
      )
    }
  } else {
    console.log(gray('Service configured but not started (--no-start).'))
  }

  if (binPath) {
    const binDir = path.dirname(binPath)
    if (!inPath(binDir)) {
      console.log(
        yellow(
          `⚠️ ${binDir} is not in your PATH; add it to run "${CLI_NAME}" directly.`
        )
      )
    }
  }

  console.log('')
  console.log(bold('✅ Installation complete.'))
  console.log('Useful commands:')
  console.log(`  ${CLI_NAME} status    ${gray('service and AI status')}`)
  console.log(`  ${CLI_NAME} on|off    ${gray('turn the agent on / off')}`)
  console.log(`  ${CLI_NAME} restart   ${gray('restart the agent')}`)
  console.log(`  ${CLI_NAME} logs -f   ${gray('follow the logs live')}`)
  console.log(`  ${CLI_NAME} qr        ${gray('show the QR code if WhatsApp is not linked')}`)
  console.log(`  ${CLI_NAME} terminal  ${gray('talk to the agent from the terminal')}`)
  console.log(`  ${CLI_NAME} ai        ${gray('view / change the AI provider')}`)
  console.log(`  ${CLI_NAME} doctor    ${gray('full diagnostics')}`)
  console.log(`  ${CLI_NAME} man       ${gray('open the manual page')}`)
  console.log('')
  console.log(
    gray(
      `If this is your first time, scan the QR code: ${CLI_NAME} qr (or watch the logs with ${CLI_NAME} logs -f).`
    )
  )
  return 0
}

// ---------------------------------------------------------------------------
// on / off / restart / status
// ---------------------------------------------------------------------------

function requireInstalled() {
  const backend = getBackend()
  if (backend.status().installed) return true
  console.log(red('❌ The agent is not installed.'))
  console.log(
    `   Run: ${bold(`${CLI_NAME} install`)} (or: node cli.js install)`
  )
  return false
}

function cmdOn() {
  if (!requireInstalled()) return 1
  const backend = getBackend()
  const status = backend.status()
  if (status.active) {
    console.log(green(`✅ The agent is already running (PID ${status.pid || '?'}).`))
    return 0
  }
  const r = backend.start()
  if (!r.ok) {
    console.log(red('❌ Could not start the agent.'))
    if (r.error) console.log(gray(r.error))
    return 1
  }
  console.log(green('✅ Agent started.'))
  return 0
}

function cmdOff() {
  if (!requireInstalled()) return 1
  const backend = getBackend()
  const status = backend.status()
  if (!status.active) {
    cleanSocketFile()
    console.log(gray('The agent is already stopped.'))
    return 0
  }
  const r = backend.stop()
  if (!r.ok) {
    console.log(red('❌ Could not stop the agent.'))
    if (r.error) console.log(gray(r.error))
    return 1
  }
  cleanSocketFile()
  console.log(green('✅ Agent stopped.'))
  return 0
}

function cmdRestart() {
  if (!requireInstalled()) return 1
  const backend = getBackend()
  const r = backend.restart()
  if (!r.ok) {
    console.log(red('❌ Could not restart the agent.'))
    if (r.error) console.log(gray(r.error))
    return 1
  }
  console.log(green('✅ Agent restarted.'))
  return 0
}

async function cmdStatus(options) {
  const backend = getBackend()
  const config = loadConfig()
  const status = backend.status()
  const installed = Boolean(status.installed)
  const active = Boolean(status.active)

  let candidates = []
  try {
    const detected = await detectProviders(config)
    candidates = detected.candidates
  } catch {
    // Detection not available.
  }

  const pendingQr = fs.existsSync(QR_TXT_PATH) || fs.existsSync(QR_PNG_PATH)
  const linkedSession = fs.existsSync(path.join(AUTH_PATH, 'session'))
  const tasks = readTasks().tasks
  const lastAiLine = readLastLines(200)
    .reverse()
    .find(l => l.includes('🧠 AI detected:'))

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          version: packageVersion(),
          platform: {
            os: process.platform,
            arch: process.arch,
            node: process.version,
            manager: status.manager
          },
          installed,
          service: {
            active,
            state: status.state || 'unknown',
            subState: status.subState || '',
            pid: status.pid || null,
            since: status.since || null,
            enabled: status.enabled,
            lingering: status.lingering
          },
          config: {
            path: CONFIG_PATH,
            provider: config.provider || 'auto',
            browser: detectBrowser(config) || null
          },
          ai: {
            detected: candidates,
            lastReported: lastAiLine || null
          },
          whatsapp: {
            pendingQr,
            linkedSession
          },
          tasks: tasks.length,
          log: LOG_PATH
        },
        null,
        2
      )
    )
    return active ? 0 : 3
  }

  console.log(bold('🤖 WhatsApp Agent') + gray(` v${packageVersion()}`))
  console.log('')
  if (!installed) {
    console.log(
      `${bold('Service')}    ${yellow('not installed')} ${gray(`(run: ${CLI_NAME} install)`)}`
    )
  } else {
    const icon = active
      ? green('● active')
      : yellow(`○ ${status.state || 'inactive'}`)
    const pid = active && status.pid ? ` (PID ${status.pid})` : ''
    const since =
      active && status.since
        ? gray(` · since ${formatDate(status.since)}`)
        : ''
    console.log(`${bold('Service')}    ${icon}${pid}${since}`)
    const enabled =
      status.enabled === true || status.enabled === 'enabled'
        ? 'yes'
        : status.enabled === false || status.enabled === 'disabled'
          ? 'no'
          : status.enabled || 'unknown'
    let detail = `Manager: ${status.manager} · Auto-start: ${enabled}`
    if (status.lingering !== null && status.lingering !== undefined) {
      detail += ` · Lingering: ${status.lingering ? 'yes' : 'no'}`
    }
    console.log(`${' '.repeat(11)}${gray(detail)}`)
    if (!active) {
      console.log(gray(`           Start it with: ${CLI_NAME} on`))
    }
  }

  const mode = config.provider || 'auto'
  if (candidates.length) {
    const c = candidates[0]
    console.log(
      `${bold('AI')}         ${green(c.name)} · ${c.model} ${gray(`@ ${c.url}`)} ${
        c.local ? green('[local]') : gray('[cloud]')
      }`
    )
    if (candidates.length > 1) {
      console.log(
        `${' '.repeat(11)}${gray(
          'Alternatives: ' +
            candidates
              .slice(1)
              .map(x => `${x.name} · ${x.model}`)
              .join(', ')
        )}`
      )
    }
    if (mode === 'auto') {
      console.log(
        `${' '.repeat(11)}${gray('Mode: automatic (picks the best available on startup)')}`
      )
    } else if (mode !== c.id) {
      console.log(
        yellow(
          `${' '.repeat(11)}Configured "${mode}", but "${c.id}" was detected right now.`
        )
      )
    } else {
      console.log(`${' '.repeat(11)}${gray(`Mode: fixed (${mode})`)}`)
    }
  } else {
    console.log(
      `${bold('AI')}         ${red('no service detected')} ${gray(`(check with: ${CLI_NAME} doctor)`)}`
    )
  }
  if (lastAiLine) {
    console.log(
      `${' '.repeat(11)}${gray('Last from the service: ' + lastAiLine.trim())}`
    )
  }

  console.log(
    `${bold('Config')}     ${CONFIG_PATH} ${gray(`(provider: ${mode})`)}`
  )
  if (!installed) {
    console.log(`${bold('Log')}        ${LOG_PATH}`)
    return 3
  }
  const whatsappStatus = pendingQr
    ? yellow(`⚠️ QR waiting to be scanned (${CLI_NAME} qr)`)
    : linkedSession
      ? green('session linked')
      : gray('no session linked yet')
  console.log(`${bold('WhatsApp')}   ${whatsappStatus}`)
  console.log(`${bold('Tasks')}      ${tasks.length} active`)
  console.log(`${bold('Log')}        ${LOG_PATH}`)
  return active ? 0 : 3
}

// ---------------------------------------------------------------------------
// logs
// ---------------------------------------------------------------------------

async function cmdLogs(options) {
  if (options.clear) {
    try {
      fs.mkdirSync(LOGS_DIR, { recursive: true })
      fs.writeFileSync(LOG_PATH, '')
      console.log(green('✓') + ` Log cleared: ${LOG_PATH}`)
      return 0
    } catch (err) {
      console.log(red(`❌ Could not clear the log: ${err.message}`))
      return 1
    }
  }

  const n = Math.max(1, Number.parseInt(options.lines || '80', 10) || 80)
  if (!fs.existsSync(LOG_PATH)) {
    if (!options.follow) {
      console.log(gray(`No log yet at ${LOG_PATH}.`))
      return 1
    }
    console.log(gray(`Waiting for ${LOG_PATH} to be created...`))
  } else {
    const lines = readLastLines(n)
    if (lines.length) console.log(lines.join('\n'))
  }

  if (!options.follow) return 0

  let offset = 0
  try {
    offset = fs.statSync(LOG_PATH).size
  } catch {
    offset = 0
  }

  return new Promise(resolve => {
    const interval = setInterval(() => {
      let size
      try {
        size = fs.statSync(LOG_PATH).size
      } catch {
        return
      }
      if (size < offset) offset = 0
      if (size === offset) return
      const readSize = Math.min(size - offset, 1024 * 1024)
      const buffer = Buffer.alloc(readSize)
      let fd
      try {
        fd = fs.openSync(LOG_PATH, 'r')
        const bytesRead = fs.readSync(fd, buffer, 0, readSize, size - readSize)
        offset = size
        if (bytesRead > 0) {
          process.stdout.write(buffer.subarray(0, bytesRead).toString('utf8'))
        }
      } catch {
        // Retry on the next cycle.
      } finally {
        if (fd !== undefined) {
          try {
            fs.closeSync(fd)
          } catch {
            // Nothing else to do.
          }
        }
      }
    }, 400)

    const stop = () => {
      clearInterval(interval)
      process.off('SIGINT', stop)
      process.off('SIGTERM', stop)
      resolve(0)
    }
    process.on('SIGINT', stop)
    process.on('SIGTERM', stop)
  })
}

// ---------------------------------------------------------------------------
// qr / reset / terminal / man
// ---------------------------------------------------------------------------

function cmdQr() {
  const hasText = fs.existsSync(QR_TXT_PATH)
  const hasImage = fs.existsSync(QR_PNG_PATH)
  if (!hasText && !hasImage) {
    console.log(yellow('There is no pending QR code.'))
    if (fs.existsSync(path.join(AUTH_PATH, 'session'))) {
      console.log(gray('The WhatsApp session is already linked.'))
    }
    console.log(gray(`To link again: ${CLI_NAME} reset`))
    return 0
  }
  if (hasImage) console.log(`🖼️ QR image: ${QR_PNG_PATH}`)
  if (hasText) {
    const code = fs.readFileSync(QR_TXT_PATH, 'utf8').trim()
    let shown = false
    try {
      const qrcodeTerminal = require('qrcode-terminal')
      if (code) {
        qrcodeTerminal.generate(code, { small: true })
        shown = true
      }
    } catch {
      // Without qrcode-terminal: show the raw text.
    }
    if (!shown) console.log(code)
  }
  console.log('')
  console.log('📱 WhatsApp → Linked devices → Link a device')
  return 0
}

async function cmdReset(options) {
  const yes = Boolean(options.yes)
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY)
  if (!yes) {
    if (!interactive) {
      console.log(red('❌ In non-interactive mode use --yes to reset the session.'))
      return 1
    }
    const answer = await ask(
      'Unlink the current WhatsApp session and request a new QR code? [y/N] '
    )
    if (!/^y/i.test(answer)) {
      console.log('Cancelled.')
      return 0
    }
  }
  if (!requireInstalled()) return 1
  const backend = getBackend()

  backend.stop()
  cleanSocketFile()

  if (fs.existsSync(AUTH_PATH)) {
    const backup = `${AUTH_PATH}.bak-${compactTimestamp()}`
    try {
      fs.renameSync(AUTH_PATH, backup)
      console.log(green('✓') + ` Previous session moved to ${backup}`)
    } catch (err) {
      console.log(yellow(`⚠️ Could not move the session aside: ${err.message}`))
    }
  }
  for (const file of [QR_TXT_PATH, QR_PNG_PATH]) {
    try {
      fs.rmSync(file, { force: true })
    } catch {
      // No previous QR.
    }
  }

  const r = backend.start()
  if (!r.ok) {
    console.log(red('❌ Could not start the agent after resetting the session.'))
    if (r.error) console.log(gray(r.error))
    return 1
  }
  await sleep(1500)
  console.log(green('✅ Agent started with a fresh session.'))
  console.log(`Wait a few seconds and scan the QR code with: ${CLI_NAME} qr`)
  return 0
}

function cmdTerminal() {
  const r = run(
    process.execPath,
    [path.join(PROJECT_DIR, 'chat_terminal.js')],
    { inherit: true, cwd: PROJECT_DIR }
  )
  return r.ok ? 0 : r.status || 1
}

function cmdMan(options) {
  if (options.path) {
    console.log(manPageSource())
    return 0
  }
  const source = manPageSource()
  const file = fs.existsSync(source) ? source : installedManPage()
  const man = findInPath('man')
  if (man && file && fs.existsSync(file)) {
    const r = run(man, ['-l', file], { inherit: true })
    if (r.ok) return 0
  }
  if (man) {
    const r = run(man, [CLI_NAME], { inherit: true })
    if (r.ok) return 0
  }
  showHelp('')
  console.log('')
  console.log(
    gray('Could not open the man page (man is not available). Showing CLI help instead.')
  )
  return 0
}

// ---------------------------------------------------------------------------
// ai
// ---------------------------------------------------------------------------

function knownProviders() {
  return new Set([
    'ollama',
    'custom',
    ...LOCAL_OPENAI_PROVIDERS.map(p => p.id),
    ...CLOUD_PROVIDERS.map(p => p.id)
  ])
}

async function cmdAi(rest, options) {
  const config = loadConfig()
  const action = (rest[0] || '').toLowerCase()

  if (!action || action === 'list' || action === 'detect') {
    const candidates = await detectWithFlags(config, {})
    console.log(
      `${bold('Configured mode:')} ${config.provider || 'auto'}` +
        (config.model ? gray(` (model: ${config.model})`) : '')
    )
    if (!candidates.length) {
      console.log(yellow('No AI service detected.'))
    } else {
      console.log(bold('Detected services:'))
      candidates.forEach((c, i) => {
        console.log(
          `  ${i + 1}. ${bold(c.name)} · ${c.model} ${gray(`(${c.url})`)}${
            c.local ? ' ' + green('[local]') : ''
          }`
        )
      })
    }
    console.log('')
    console.log('Usage:')
    console.log(`  ${CLI_NAME} ai auto`)
    console.log(
      `  ${CLI_NAME} ai set <provider> [--model <model>] [--url <url>] [--api-key <key>]`
    )
    console.log(`  ${CLI_NAME} ai test [test text]`)
    return 0
  }

  if (action === 'auto') {
    saveConfig({ ...config, provider: 'auto' })
    console.log(green('✅ Provider set to automatic mode.'))
    console.log(gray(`Restart to apply: ${CLI_NAME} restart`))
    return 0
  }

  if (action === 'set' || action === 'use') {
    const id = normalizeProviderName(rest[1])
    if (!id) {
      console.log(
        red(`❌ Specify the provider. Example: ${CLI_NAME} ai set ollama`)
      )
      return 1
    }
    const known = knownProviders()
    if (!known.has(id)) {
      console.log(red(`❌ Unknown provider: ${rest[1]}`))
      console.log(gray('Available: ' + [...known].join(', ')))
      return 1
    }
    const next = configWithFlags(config, {
      provider: id,
      model: options.model,
      url: options.url,
      'api-key': options['api-key']
    })
    next.provider = id
    // Provider-specific values live inside providers[id]; do not force the
    // global model/url/key so other providers are unaffected.
    next.model = config.model || ''
    next.url = ''
    next.apiKey = ''
    saveConfig(next)
    console.log(green(`✅ Provider configured: ${id}.`))
    if (options.model) console.log(`   Model: ${options.model}`)
    console.log(gray(`Restart to apply: ${CLI_NAME} restart`))
    return 0
  }

  if (action === 'test') {
    const prompt =
      rest.slice(1).join(' ').trim() ||
      'Reply with a single word: hello'
    const client = createAIClient({
      config,
      logger: { log() {}, error() {} }
    })
    try {
      await client.init()
      const info = client.current()
      if (!info) {
        console.log(red('❌ No available AI service detected.'))
        return 1
      }
      const answer = await client.chat({
        messages: [{ role: 'user', content: prompt }],
        json: false,
        temperature: 0
      })
      console.log(
        green('✅') +
          ` ${info.name} · ${info.model} ${gray(`(${info.url})`)}`
      )
      console.log(answer.text)
      return 0
    } catch (err) {
      console.log(red(`❌ AI test failed: ${err.message}`))
      return 1
    }
  }

  console.log(red(`❌ Unknown ai action: ${action}`))
  console.log(
    gray(`Use: ${CLI_NAME} ai | ai auto | ai set <provider> | ai test [text]`)
  )
  return 1
}

// ---------------------------------------------------------------------------
// config
// ---------------------------------------------------------------------------

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function readPath(object, keyPath) {
  const parts = String(keyPath || '').split('.').filter(Boolean)
  let current = object
  for (const part of parts) {
    if (FORBIDDEN_KEYS.has(part)) return undefined
    if (!current || typeof current !== 'object' || !(part in current)) {
      return undefined
    }
    current = current[part]
  }
  return current
}

function writePath(object, keyPath, value, remove = false) {
  const parts = String(keyPath || '').split('.').filter(Boolean)
  if (!parts.length) throw new Error('Empty path')
  if (parts.some(p => FORBIDDEN_KEYS.has(p))) {
    throw new Error('Path not allowed')
  }
  let current = object
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]
    if (
      !current[part] ||
      typeof current[part] !== 'object' ||
      Array.isArray(current[part])
    ) {
      current[part] = {}
    }
    current = current[part]
  }
  const last = parts[parts.length - 1]
  if (remove) {
    delete current[last]
  } else {
    current[last] = value
  }
}

function parseConfigValue(value, key) {
  const isSecret = /apikey|api_key|token|secret/i.test(key)
  if (isSecret) return String(value)
  try {
    return JSON.parse(value)
  } catch {
    return String(value)
  }
}

function maskSecrets(value) {
  if (Array.isArray(value)) return value.map(maskSecrets)
  if (!value || typeof value !== 'object') return value
  const copy = {}
  for (const [key, content] of Object.entries(value)) {
    if (
      /apikey|api_key|token|secret/i.test(key) &&
      typeof content === 'string' &&
      content
    ) {
      copy[key] =
        content.length > 10
          ? `${content.slice(0, 4)}…${content.slice(-2)}`
          : '***'
    } else {
      copy[key] = maskSecrets(content)
    }
  }
  return copy
}

async function cmdConfig(rest, options) {
  const action = (rest[0] || 'show').toLowerCase()

  if (action === 'path') {
    console.log(CONFIG_PATH)
    return 0
  }

  if (action === 'show') {
    const config = loadConfig()
    const output =
      options.raw || options.secrets ? config : maskSecrets(config)
    console.log(JSON.stringify(output, null, 2))
    if (!fs.existsSync(CONFIG_PATH)) {
      console.log('')
      console.log(
        gray(`(The file does not exist yet; it will be created by: ${CLI_NAME} install)`)
      )
    }
    return 0
  }

  if (action === 'get') {
    const key = rest[1]
    if (!key) {
      console.log(red(`❌ Usage: ${CLI_NAME} config get <key>`))
      return 1
    }
    const value = readPath(loadConfig(), key)
    if (value === undefined) {
      console.log(red(`❌ Key "${key}" does not exist.`))
      return 1
    }
    console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2))
    return 0
  }

  if (action === 'set') {
    const key = rest[1]
    if (!key || rest.length < 3) {
      console.log(red(`❌ Usage: ${CLI_NAME} config set <key> <value>`))
      return 1
    }
    const rawValue = rest.slice(2).join(' ')
    const config = loadConfig()
    try {
      writePath(config, key, parseConfigValue(rawValue, key))
      saveConfig(config)
    } catch (err) {
      console.log(red(`❌ ${err.message}`))
      return 1
    }
    console.log(green(`✅ ${key} updated.`))
    return 0
  }

  if (action === 'unset') {
    const key = rest[1]
    if (!key) {
      console.log(red(`❌ Usage: ${CLI_NAME} config unset <key>`))
      return 1
    }
    const config = loadConfig()
    try {
      writePath(config, key, undefined, true)
      saveConfig(config)
    } catch (err) {
      console.log(red(`❌ ${err.message}`))
      return 1
    }
    console.log(green(`✅ ${key} removed.`))
    return 0
  }

  if (action === 'reset') {
    const yes = Boolean(options.yes)
    const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY)
    if (!yes) {
      if (!interactive) {
        console.log(
          red('❌ In non-interactive mode use --yes to reset the configuration.')
        )
        return 1
      }
      const answer = await ask(
        'Reset the configuration to default values? [y/N] '
      )
      if (!/^y/i.test(answer)) {
        console.log('Cancelled.')
        return 0
      }
    }
    saveConfig({ ...DEFAULT_CONFIG, providers: {} })
    console.log(green('✅ Configuration reset.'))
    return 0
  }

  if (action === 'edit') {
    if (!fs.existsSync(CONFIG_PATH)) {
      saveConfig({ ...DEFAULT_CONFIG, providers: {} })
    }
    const editor =
      process.env.VISUAL ||
      process.env.EDITOR ||
      (process.platform === 'win32'
        ? 'notepad'
        : process.platform === 'darwin'
          ? 'open'
          : 'nano')
    const args =
      process.platform === 'darwin' && editor.endsWith('open')
        ? ['-t', CONFIG_PATH]
        : [CONFIG_PATH]
    const r = run(editor, args, { inherit: true })
    if (!r.ok) {
      console.log(
        yellow(
          `⚠️ Could not open editor "${editor}". Edit it manually: ${CONFIG_PATH}`
        )
      )
      return 1
    }
    try {
      JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
      console.log(green('✅ Valid configuration.'))
      return 0
    } catch (err) {
      console.log(red(`❌ The configuration has invalid JSON: ${err.message}`))
      return 1
    }
  }

  console.log(red(`❌ Unknown config action: ${action}`))
  console.log(
    gray(
      `Use: ${CLI_NAME} config [show|path|get <key>|set <key> <value>|unset <key>|reset|edit]`
    )
  )
  return 1
}

// ---------------------------------------------------------------------------
// tasks
// ---------------------------------------------------------------------------

function readTasks() {
  try {
    const data = JSON.parse(fs.readFileSync(TASKS_PATH, 'utf8'))
    return {
      nextId: Number.isInteger(data?.nextId) ? data.nextId : 1,
      tasks: Array.isArray(data?.tasks) ? data.tasks : []
    }
  } catch {
    return { nextId: 1, tasks: [] }
  }
}

function saveTasks(data) {
  fs.mkdirSync(path.dirname(TASKS_PATH), { recursive: true })
  fs.writeFileSync(TASKS_PATH, JSON.stringify(data, null, 2) + '\n')
}

function describeTaskCli(task) {
  if (task.type === 'watch_chat') {
    return `Watch "${task.chat}" (notify on every new message)`
  }
  if (task.type === 'notify_person') {
    const place = task.chat ? ` in "${task.chat}"` : ' in any chat'
    return `Notify when "${task.person}" writes${place}`
  }
  if (task.type === 'auto_reply') {
    return `Auto-reply in "${task.chat}": "${task.text}"`
  }
  return JSON.stringify(task)
}

async function cmdTasks(rest, options) {
  const action = (rest[0] || 'list').toLowerCase()
  const data = readTasks()

  if (action === 'list' || action === 'ls' || action === 'show') {
    if (!data.tasks.length) {
      console.log(gray('There are no active tasks.'))
      return 0
    }
    console.log(bold(`${data.tasks.length} task(s):`))
    for (const task of data.tasks) {
      console.log(
        `  ${bold(task.id)}  ${describeTaskCli(task)}${
          task.createdAt ? gray(` · ${formatDate(task.createdAt)}`) : ''
        }`
      )
    }
    return 0
  }

  if (action === 'remove' || action === 'rm') {
    const id = String(rest[1] || '').trim().toLowerCase()
    if (!id) {
      console.log(red(`❌ Usage: ${CLI_NAME} tasks remove <id>`))
      return 1
    }
    const before = data.tasks.length
    data.tasks = data.tasks.filter(
      t => String(t.id).toLowerCase() !== id
    )
    if (data.tasks.length === before) {
      console.log(red(`❌ Task "${rest[1]}" does not exist.`))
      return 1
    }
    saveTasks(data)
    console.log(green(`✅ Task ${rest[1]} removed.`))
    return 0
  }

  if (action === 'clear') {
    const yes = Boolean(options.yes)
    const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY)
    if (!data.tasks.length) {
      console.log(gray('There are no tasks to delete.'))
      return 0
    }
    if (!yes) {
      if (!interactive) {
        console.log(red('❌ In non-interactive mode use --yes to delete the tasks.'))
        return 1
      }
      const answer = await ask(
        `Delete the ${data.tasks.length} saved task(s)? [y/N] `
      )
      if (!/^y/i.test(answer)) {
        console.log('Cancelled.')
        return 0
      }
    }
    data.tasks = []
    saveTasks(data)
    console.log(green('✅ Tasks deleted.'))
    return 0
  }

  console.log(red(`❌ Unknown tasks action: ${action}`))
  console.log(gray(`Use: ${CLI_NAME} tasks [list|remove <id>|clear]`))
  return 1
}

// ---------------------------------------------------------------------------
// autostart
// ---------------------------------------------------------------------------

async function cmdAutostart(rest) {
  const backend = getBackend()
  const action = (rest[0] || 'status').toLowerCase()
  const status = backend.status()

  if (action === 'status') {
    const enabled =
      status.enabled === true || status.enabled === 'enabled'
        ? green('yes')
        : status.enabled === false || status.enabled === 'disabled'
          ? yellow('no')
          : gray('not available')
    console.log(`${bold('Manager:')}     ${backend.name}`)
    console.log(`${bold('Installed:')}   ${status.installed ? 'yes' : 'no'}`)
    console.log(`${bold('Auto-start:')}  ${enabled}`)
    if (status.lingering !== null && status.lingering !== undefined) {
      console.log(
        `${bold('Lingering:')}   ${status.lingering ? 'yes (keeps running after logout)' : 'no'}`
      )
    }
    return 0
  }

  if (action === 'on' || action === 'enable') {
    if (!status.installed) {
      if (!requireInstalled()) return 1
    }
    const r = backend.setAutoStart(true)
    if (!r.ok) {
      console.log(red('❌ Could not enable auto-start.'))
      if (r.error) console.log(gray(r.error))
      return 1
    }
    console.log(green('✅ Auto-start enabled.'))
    return 0
  }

  if (action === 'off' || action === 'disable') {
    const r = backend.setAutoStart(false)
    if (!r.ok) {
      console.log(red('❌ Could not disable auto-start.'))
      if (r.error) console.log(gray(r.error))
      return 1
    }
    console.log(green('✅ Auto-start disabled.'))
    return 0
  }

  console.log(red(`❌ Unknown autostart action: ${action}`))
  console.log(gray(`Use: ${CLI_NAME} autostart [status|on|off]`))
  return 1
}

// ---------------------------------------------------------------------------
// doctor
// ---------------------------------------------------------------------------

async function cmdDoctor(options) {
  const results = []
  const add = (level, title, detail = '') =>
    results.push({ level, title, detail })

  const major = Number(String(process.versions.node).split('.')[0])
  if (major >= 18) {
    add('ok', `Node.js ${process.version}`)
  } else {
    add(
      'error',
      `Node.js ${process.version} is too old`,
      'Node.js 18 or newer is required.'
    )
  }

  const backend = getBackend()
  add(
    'ok',
    `System: ${process.platform} ${process.arch}`,
    `Service manager: ${backend.name}`
  )

  const missing = []
  for (const dep of ['whatsapp-web.js', 'qrcode-terminal', 'qrcode']) {
    try {
      require.resolve(dep, { paths: [PROJECT_DIR] })
    } catch {
      missing.push(dep)
    }
  }
  if (missing.length) {
    add(
      'error',
      `Missing Node dependencies: ${missing.join(', ')}`,
      `Run: ${CLI_NAME} install --force`
    )
  } else {
    add('ok', 'Node dependencies installed')
  }

  const config = loadConfig()
  const browser = detectBrowser(config)
  if (browser) {
    add('ok', `Browser: ${browser}`)
  } else {
    add(
      'warn',
      'No system browser detected',
      "Puppeteer's bundled browser will be used if downloaded; otherwise install Chromium/Chrome and run install."
    )
  }

  if (!fs.existsSync(CONFIG_PATH)) {
    add(
      'warn',
      'No configuration file',
      `It will be created by: ${CLI_NAME} install`
    )
  } else {
    try {
      JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
      add('ok', `Valid configuration: ${CONFIG_PATH}`)
      if (process.platform !== 'win32') {
        const mode = fs.statSync(CONFIG_PATH).mode & 0o777
        if (mode & 0o077) {
          add(
            'warn',
            `Insecure config permissions: ${mode.toString(8)}`,
            `Run: chmod 600 "${CONFIG_PATH}"`
          )
        } else {
          add('ok', 'Secure config permissions (600)')
        }
      }
    } catch (err) {
      add(
        'error',
        `Invalid configuration: ${err.message}`,
        `Check or reset it with: ${CLI_NAME} config edit`
      )
    }
  }

  let candidates = []
  try {
    candidates = (await detectProviders(config)).candidates
  } catch (err) {
    add('warn', `AI detection error: ${err.message}`)
  }
  if (candidates.length) {
    add(
      'ok',
      `AI detected: ${candidates[0].name} · ${candidates[0].model}`,
      candidates[0].url
    )
  } else {
    add(
      'warn',
      'No AI service detected',
      `Start Ollama, configure a cloud key or run: ${CLI_NAME} install`
    )
  }

  const status = backend.status()
  if (!status.installed) {
    add(
      'warn',
      'Service not installed',
      `Run: ${CLI_NAME} install`
    )
  } else if (status.active) {
    add(
      'ok',
      `Service active (${backend.name})`,
      status.pid ? `PID ${status.pid}` : ''
    )
  } else {
    add(
      'warn',
      `Service inactive (${status.state || 'inactive'})`,
      `Run: ${CLI_NAME} on`
    )
  }

  if (fs.existsSync(QR_TXT_PATH) || fs.existsSync(QR_PNG_PATH)) {
    add('warn', 'QR waiting to be scanned', `Run: ${CLI_NAME} qr`)
  } else if (fs.existsSync(path.join(AUTH_PATH, 'session'))) {
    add('ok', 'WhatsApp session linked')
  } else {
    add(
      'warn',
      'WhatsApp session not linked',
      `Start the agent and scan the QR code with: ${CLI_NAME} qr`
    )
  }

  try {
    fs.mkdirSync(PATHS.base, { recursive: true })
    fs.mkdirSync(LOGS_DIR, { recursive: true })
    const probe = path.join(PATHS.base, `.probe-${process.pid}`)
    fs.writeFileSync(probe, 'ok')
    fs.rmSync(probe, { force: true })
    add('ok', `Writable data folder: ${PATHS.base}`)
  } catch (err) {
    add(
      'error',
      `Cannot write to ${PATHS.base}: ${err.message}`
    )
  }

  const launcher = launcherPath()
  const launcherDir = path.dirname(launcher)
  if (fs.existsSync(launcher)) {
    add('ok', `Launcher: ${launcher}`)
    if (!inPath(launcherDir)) {
      add(
        'warn',
        `${launcherDir} is not in PATH`,
        `Add it to PATH to run "${CLI_NAME}" directly.`
      )
    }
  } else {
    add('warn', 'Launcher not installed', `Run: ${CLI_NAME} install`)
  }

  if (fs.existsSync(LOG_PATH)) {
    add('info', `Log: ${LOG_PATH}`)
  } else {
    add('info', 'No log yet', LOG_PATH)
  }

  const errors = results.filter(r => r.level === 'error').length
  const warnings = results.filter(r => r.level === 'warn').length

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          ok: errors === 0,
          errors,
          warnings,
          results,
          platform: {
            os: process.platform,
            arch: process.arch,
            node: process.version,
            manager: backend.id
          }
        },
        null,
        2
      )
    )
    return errors ? 1 : 0
  }

  console.log(bold('🩺 WhatsApp Agent diagnostics') + '\n')
  const icons = {
    ok: green('✓'),
    warn: yellow('!'),
    error: red('✗'),
    info: blue('ℹ')
  }
  for (const r of results) {
    console.log(`${icons[r.level]} ${r.title}`)
    if (r.detail) console.log(`   ${gray(r.detail)}`)
  }
  console.log('')
  if (errors) {
    console.log(red(`❌ ${errors} error(s), ${warnings} warning(s).`))
  } else if (warnings) {
    console.log(yellow(`⚠️ No critical errors, ${warnings} warning(s).`))
  } else {
    console.log(green('✅ Everything looks good.'))
  }
  return errors ? 1 : 0
}

// ---------------------------------------------------------------------------
// completions
// ---------------------------------------------------------------------------

function cmdCompletions(rest) {
  const shell = (rest[0] || '').toLowerCase()
  const commands = [
    'install',
    'uninstall',
    'on',
    'off',
    'restart',
    'status',
    'logs',
    'qr',
    'reset',
    'terminal',
    'ai',
    'config',
    'tasks',
    'autostart',
    'doctor',
    'man',
    'completions',
    'version',
    'help'
  ]
  const list = commands.join(' ')
  if (shell === 'bash') {
    console.log(`_whatsapp_agent_completions() {
  local cur="\${COMP_WORDS[COMP_CWORD]}"
  if [ "\$COMP_CWORD" -eq 1 ]; then
    COMPREPLY=( \$(compgen -W "${list}" -- "\$cur") )
    return 0
  fi
  case "\${COMP_WORDS[1]}" in
    ai) COMPREPLY=( \$(compgen -W "auto set list test" -- "\$cur") ) ;;
    config) COMPREPLY=( \$(compgen -W "show path get set unset reset edit" -- "\$cur") ) ;;
    tasks) COMPREPLY=( \$(compgen -W "list remove clear" -- "\$cur") ) ;;
    autostart) COMPREPLY=( \$(compgen -W "status on off" -- "\$cur") ) ;;
    completions) COMPREPLY=( \$(compgen -W "bash zsh fish powershell" -- "\$cur") ) ;;
  esac
}
complete -F _whatsapp_agent_completions ${CLI_NAME}`)
    return 0
  }
  if (shell === 'zsh') {
    console.log(`#compdef ${CLI_NAME}
_whatsapp_agent() {
  local -a commands
  commands=(${commands.map(c => `'${c}'`).join(' ')})
  if (( CURRENT == 2 )); then
    _describe 'command' commands
  else
    case "\${words[2]}" in
      ai) _values 'action' auto set list test ;;
      config) _values 'action' show path get set unset reset edit ;;
      tasks) _values 'action' list remove clear ;;
      autostart) _values 'action' status on off ;;
      completions) _values 'shell' bash zsh fish powershell ;;
    esac
  fi
}
compdef _whatsapp_agent ${CLI_NAME}`)
    return 0
  }
  if (shell === 'fish') {
    const lines = commands.map(
      c => `complete -c ${CLI_NAME} -n "__fish_use_subcommand" -a "${c}"`
    )
    console.log(lines.join('\n'))
    return 0
  }
  if (shell === 'powershell' || shell === 'pwsh') {
    console.log(`Register-ArgumentCompleter -Native -CommandName ${CLI_NAME} -ScriptBlock {
  param($wordToComplete, $commandAst, $cursorPosition)
  @(${commands.map(c => `'${c}'`).join(', ')}) |
    Where-Object { $_ -like "$wordToComplete*" } |
    ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }
}`)
    return 0
  }
  console.log(red(`❌ Unsupported shell: ${shell || '(empty)'}`))
  console.log(gray(`Use: ${CLI_NAME} completions bash|zsh|fish|powershell`))
  return 1
}

// ---------------------------------------------------------------------------
// uninstall
// ---------------------------------------------------------------------------

async function cmdUninstall(options) {
  const yes = Boolean(options.yes)
  const purge = Boolean(options.purge)
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY)

  if (!yes) {
    if (!interactive) {
      console.log(red('❌ In non-interactive mode use --yes to uninstall.'))
      return 1
    }
    const question = purge
      ? 'Uninstall the service and DELETE configuration, WhatsApp session, tasks and logs? [y/N] '
      : 'Uninstall the agent service and launcher? [y/N] '
    const answer = await ask(question)
    if (!/^y/i.test(answer)) {
      console.log('Cancelled.')
      return 0
    }
  }

  const backend = getBackend()
  const wasInstalled = backend.status().installed
  backend.uninstall()
  cleanSocketFile()
  if (wasInstalled) {
    console.log(
      green('✓') + ` Service stopped and removed (${backend.name}).`
    )
  } else {
    console.log(gray('The service was not installed.'))
  }

  if (removeLauncher()) {
    console.log(green('✓') + ` Launcher removed (${launcherPath()}).`)
  }
  if (removeManPage()) {
    console.log(green('✓') + ` Man page removed (${installedManPage()}).`)
  }

  if (purge) {
    const paths = [
      CONFIG_PATH,
      AUTH_PATH,
      PATHS.cache,
      TASKS_PATH,
      QR_TXT_PATH,
      QR_PNG_PATH,
      LOG_PATH,
      PID_PATH
    ]
    const projectAbs = path.resolve(PROJECT_DIR)
    const homeAbs = path.resolve(os.homedir())
    if (path.resolve(PATHS.base) !== projectAbs) paths.push(PATHS.base)
    if (
      path.resolve(CONFIG_DIR) !== projectAbs &&
      path.resolve(CONFIG_DIR) !== homeAbs &&
      path.parse(path.resolve(CONFIG_DIR)).root !== path.resolve(CONFIG_DIR)
    ) {
      paths.push(CONFIG_DIR)
    }
    for (const file of [...new Set(paths.map(r => path.resolve(r)))]) {
      if (
        file === projectAbs ||
        file === homeAbs ||
        file === path.parse(file).root
      ) {
        continue
      }
      try {
        if (fs.existsSync(file)) fs.rmSync(file, { recursive: true, force: true })
      } catch (err) {
        console.log(yellow(`⚠️ Could not delete ${file}: ${err.message}`))
      }
    }
    // Logs and old session backups inside the project folder.
    for (const file of [LOGS_DIR, `${AUTH_PATH}.bak-`]) {
      try {
        if (file.endsWith('bak-')) {
          const dir = path.dirname(AUTH_PATH)
          const prefix = path.basename(AUTH_PATH) + '.bak-'
          if (fs.existsSync(dir)) {
            for (const name of fs.readdirSync(dir)) {
              if (name.startsWith(prefix)) {
                fs.rmSync(path.join(dir, name), { recursive: true, force: true })
              }
            }
          }
          continue
        }
        if (path.resolve(file) === path.join(projectAbs, 'logs')) {
          fs.rmSync(file, { recursive: true, force: true })
        } else if (fs.existsSync(file)) {
          fs.rmSync(file, { recursive: true, force: true })
        }
      } catch {
        // No permission or already gone.
      }
    }
    console.log(
      green('✓') +
        ' Data deleted (configuration, WhatsApp session, tasks, QR and logs).'
    )
  } else {
    console.log(
      gray(
        'Data kept (configuration, session, tasks, logs). Use --purge to delete it.'
      )
    )
  }

  console.log('')
  console.log(
    gray(
      `The project folder is still at ${PROJECT_DIR}; remove it manually if you no longer want it.`
    )
  )
  return 0
}

// ---------------------------------------------------------------------------
// Help
// ---------------------------------------------------------------------------

const GLOBAL_FLAGS = [
  ['-h, --help', 'Show help for the CLI or for a specific command'],
  ['-v, --version', 'Show the installed version'],
  ['--no-color', 'Disable colored output']
]

function wrapText(text, width = 76) {
  const words = String(text).split(/\s+/).filter(Boolean)
  if (!words.length) return ['']
  const lines = []
  let line = ''
  for (const word of words) {
    if (!line) {
      line = word
    } else if (line.length + 1 + word.length <= width) {
      line += ` ${word}`
    } else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}

function helpRows(rows) {
  const width = Math.min(
    26,
    Math.max(...rows.map(row => row[0].length)) + 2
  )
  for (const [label, description] of rows) {
    const lines = wrapText(description, 76 - width)
    console.log(`  ${label.padEnd(width)}${lines[0]}`)
    for (let i = 1; i < lines.length; i++) {
      console.log(`${' '.repeat(2 + width)}${lines[i]}`)
    }
  }
}

function renderHelp({
  title,
  description,
  usage,
  flags = [],
  commands = []
}) {
  console.log(bold(title))
  console.log('')
  console.log(bold('DESCRIPTION'))
  for (const paragraph of description) {
    if (!paragraph) {
      console.log('')
      continue
    }
    for (const line of wrapText(paragraph, 76)) {
      console.log(`  ${line}`)
    }
  }
  console.log('')
  console.log(bold('USAGE'))
  for (const line of usage) console.log(`  ${line}`)
  console.log('')
  console.log(bold('FLAGS'))
  if (flags.length) helpRows(flags)
  else console.log(gray('  No command-specific flags.'))
  console.log('')
  console.log(bold('GLOBAL FLAGS'))
  helpRows(GLOBAL_FLAGS)
  console.log('')
  console.log(bold('COMMANDS'))
  if (commands.length) helpRows(commands)
  else console.log(gray('  No subcommands.'))
  return 0
}

function showHelp(topic) {
  const t = String(topic || '').trim().toLowerCase()

  if (!t) {
    return renderHelp({
      title: `${CLI_NAME} ${gray('v' + packageVersion())}`,
      description: [
        'Personal WhatsApp AI agent with automatic provider detection (Ollama, OpenAI-compatible servers and cloud providers). Cross-platform: Linux, macOS and Windows.',
        '',
        'Run "whatsapp-agent <command> -h" or "whatsapp-agent help <command>" for command-specific help.'
      ],
      usage: [`${CLI_NAME} <command> [options]`],
      commands: [
        ['install', 'Install or update everything (dependencies, browser, AI, service, launcher, man page)'],
        ['uninstall', 'Remove the service, launcher and man page (--purge deletes data)'],
        ['on', 'Start the agent service'],
        ['off', 'Stop the agent service'],
        ['restart', 'Restart the agent service'],
        ['status', 'Show service, AI, WhatsApp and tasks status (--json)'],
        ['autostart', 'Manage start at login: status | on | off'],
        ['logs', 'Show recent logs (-f follow, -n <lines>, --clear empty)'],
        ['qr', 'Show the pending WhatsApp QR code'],
        ['reset', 'Unlink WhatsApp and request a new QR code (--yes)'],
        ['terminal', 'Open the agent chat in the terminal'],
        ['ai', 'List or configure AI providers: auto | set | test'],
        ['config', 'View or edit the configuration: show | path | get | set | unset | reset | edit'],
        ['tasks', 'List, remove or clear saved tasks: list | remove | clear'],
        ['doctor', 'Run full environment diagnostics (--json)'],
        ['man', 'Open the manual page (--path prints the source path)'],
        ['completions', 'Generate shell completions: bash | zsh | fish | powershell'],
        ['version', 'Show the installed version'],
        ['help', 'Show general help or help for one command']
      ]
    })
  }

  if (t === 'install') {
    return renderHelp({
      title: `${CLI_NAME} install — install or update everything`,
      description: [
        'Install or update everything: browser check, Node dependencies, AI provider detection, configuration, platform service, terminal launcher, man page and optional startup.',
        '',
        'Cloud provider keys can be passed with --api-key or set in the environment: OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY/GOOGLE_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY, DEEPSEEK_API_KEY, MISTRAL_API_KEY, TOGETHER_API_KEY, XAI_API_KEY, CEREBRAS_API_KEY, FIREWORKS_API_KEY, DEEPINFRA_API_KEY, or AI_URL + AI_API_KEY + AI_MODEL.',
        '',
        'Providers: auto, ollama, lmstudio, llamacpp, vllm, jan, localai, custom, openai, anthropic, gemini, openrouter, groq, deepseek, mistral, together, xai, cerebras, fireworks, deepinfra (aliases: claude, google, grok, openai-compatible).',
        '',
        'Automatically detected local servers: Ollama (11434/11435), LM Studio (1234), llama.cpp/LocalAI (8080), vLLM (8000), Jan (1337).'
      ],
      usage: [`${CLI_NAME} install [options]`],
      flags: [
        ['--provider <id>', 'AI provider id or auto (default: auto)'],
        ['--model <name>', 'Model to use'],
        ['--url <url>', 'Custom endpoint (Ollama or OpenAI-compatible)'],
        ['--api-key <key>', 'API key for the provider'],
        ['--browser <path>', 'Browser executable for WhatsApp Web'],
        ['--no-start', 'Configure without starting the service'],
        ['--no-autostart', 'Do not register system auto-start'],
        ['--force', 'Reinstall Node dependencies'],
        ['-y, --yes', 'Do not ask questions (unattended mode)']
      ]
    })
  }

  if (t === 'uninstall') {
    return renderHelp({
      title: `${CLI_NAME} uninstall — remove the service and launcher`,
      description: [
        'Stop and remove the service, terminal launcher and man page. The project folder and user data are kept unless --purge is given.'
      ],
      usage: [`${CLI_NAME} uninstall [options]`],
      flags: [
        ['-y, --yes', 'Do not ask for confirmation'],
        ['--purge', 'Also delete configuration, WhatsApp session, tasks, QR codes, PID and logs']
      ]
    })
  }

  if (t === 'on' || t === 'start') {
    return renderHelp({
      title: `${CLI_NAME} on — start the agent service`,
      description: [
        'Start the installed agent service. Reports an error if the agent is not installed.'
      ],
      usage: [`${CLI_NAME} on`]
    })
  }

  if (t === 'off' || t === 'stop') {
    return renderHelp({
      title: `${CLI_NAME} off — stop the agent service`,
      description: [
        'Stop the installed agent service and remove the terminal socket file.'
      ],
      usage: [`${CLI_NAME} off`]
    })
  }

  if (t === 'restart') {
    return renderHelp({
      title: `${CLI_NAME} restart — restart the agent service`,
      description: [
        'Restart the installed agent service using the current configuration.'
      ],
      usage: [`${CLI_NAME} restart`]
    })
  }

  if (t === 'status') {
    return renderHelp({
      title: `${CLI_NAME} status — show service, AI, WhatsApp and tasks`,
      description: [
        'Show service state, detected AI provider, WhatsApp session state, active tasks, configuration path and log path.',
        'Exit codes: 0 when the service is active; 3 when inactive or not installed.'
      ],
      usage: [`${CLI_NAME} status [--json]`],
      flags: [['--json', 'Machine-readable JSON output']]
    })
  }

  if (t === 'logs') {
    return renderHelp({
      title: `${CLI_NAME} logs — show agent logs`,
      description: [
        'Show recent agent log lines, follow the log live or empty the log file.'
      ],
      usage: [`${CLI_NAME} logs [options]`],
      flags: [
        ['-f, --follow', 'Follow the log live'],
        ['-n, --lines <n>', 'Number of lines to show (default: 80)'],
        ['--clear', 'Empty the log file']
      ]
    })
  }

  if (t === 'qr') {
    return renderHelp({
      title: `${CLI_NAME} qr — show the pending WhatsApp QR code`,
      description: [
        'Print the pending WhatsApp QR code in the terminal and show the PNG image path when available.'
      ],
      usage: [`${CLI_NAME} qr`]
    })
  }

  if (t === 'reset') {
    return renderHelp({
      title: `${CLI_NAME} reset — unlink WhatsApp and request a new QR`,
      description: [
        'Stop the agent, move the current WhatsApp session aside as a backup and start with a fresh session so a new QR code is generated.'
      ],
      usage: [`${CLI_NAME} reset [--yes]`],
      flags: [['-y, --yes', 'Do not ask for confirmation']]
    })
  }

  if (t === 'terminal') {
    return renderHelp({
      title: `${CLI_NAME} terminal — chat with the agent in the terminal`,
      description: [
        'Connect to the running agent over its local socket (named pipe on Windows).'
      ],
      usage: [`${CLI_NAME} terminal`],
      commands: [
        ['/help', 'Show help inside the terminal chat'],
        ['/tasks', 'List active tasks'],
        ['/notice <text>', 'Send a test notice to your own chat'],
        ['/ai', 'Show detected AI services'],
        ['/quit', 'Close the terminal chat']
      ]
    })
  }

  if (t === 'ai') {
    return renderHelp({
      title: `${CLI_NAME} ai — AI providers`,
      description: [
        'List detected AI services and choose which provider the agent uses.',
        '',
        `Known providers: ${[...knownProviders()].join(', ')}.`
      ],
      usage: [`${CLI_NAME} ai [action]`],
      flags: [
        ['--model <model>', 'Model to use (with set)'],
        ['--url <url>', 'Custom endpoint URL (with set)'],
        ['--api-key <key>', 'API key (with set)']
      ],
      commands: [
        ['list, detect', 'List the configured mode and detected providers (default)'],
        ['auto', 'Return to automatic provider selection'],
        ['set <provider>', 'Pin a provider (uses --model, --url and --api-key)'],
        ['test [text]', 'Test the current provider with a prompt']
      ]
    })
  }

  if (t === 'config') {
    return renderHelp({
      title: `${CLI_NAME} config — configuration`,
      description: [
        'View or edit the JSON configuration file. Secret values are masked by default.',
        '',
        'Keys: provider, model, url, apiKey, browserPath, fallback, timeoutMs, providers.<id>.model, providers.<id>.url, providers.<id>.apiKey.'
      ],
      usage: [`${CLI_NAME} config [action]`],
      flags: [
        ['--raw', 'Show secrets without masking (with show)'],
        ['-y, --yes', 'Do not ask for confirmation (with reset)']
      ],
      commands: [
        ['show', 'Show the configuration (secrets masked by default)'],
        ['path', 'Print the configuration file path'],
        ['get <key>', 'Read a value using dot notation'],
        ['set <key> <value>', 'Write a value'],
        ['unset <key>', 'Remove a key'],
        ['reset', 'Restore default values'],
        ['edit', 'Open the file in your editor and validate the JSON']
      ]
    })
  }

  if (t === 'tasks') {
    return renderHelp({
      title: `${CLI_NAME} tasks — saved agent tasks`,
      description: [
        'List, remove or clear tasks stored in tasks.json.',
        '',
        'Task types: watch_chat (notify on every message), notify_person (notify when a person writes), auto_reply (reply automatically in a chat).'
      ],
      usage: [`${CLI_NAME} tasks [action]`],
      flags: [['-y, --yes', 'Do not ask for confirmation (with clear)']],
      commands: [
        ['list', 'List active tasks (default)'],
        ['remove <id>', 'Remove a task by id'],
        ['clear', 'Delete all saved tasks']
      ]
    })
  }

  if (t === 'autostart') {
    return renderHelp({
      title: `${CLI_NAME} autostart — manage start at login`,
      description: [
        'Show, enable or disable start at login (systemd user, launchd, Windows Startup folder or XDG autostart).'
      ],
      usage: [`${CLI_NAME} autostart [action]`],
      commands: [
        ['status', 'Show auto-start status (default)'],
        ['on', 'Enable auto-start'],
        ['off', 'Disable auto-start']
      ]
    })
  }

  if (t === 'doctor') {
    return renderHelp({
      title: `${CLI_NAME} doctor — full diagnostics`,
      description: [
        'Check Node.js, platform, service manager, dependencies, browser, configuration, detected AI, service, WhatsApp session, data folder permissions, launcher and log.'
      ],
      usage: [`${CLI_NAME} doctor [--json]`],
      flags: [['--json', 'Machine-readable JSON output']]
    })
  }

  if (t === 'man') {
    return renderHelp({
      title: `${CLI_NAME} man — open the manual page`,
      description: [
        'Open the installed manual page (man/whatsapp-agent.1) with man(1). Falls back to CLI help if man is unavailable.'
      ],
      usage: [`${CLI_NAME} man [--path]`],
      flags: [['--path', 'Print the man page source path instead']]
    })
  }

  if (t === 'completions') {
    return renderHelp({
      title: `${CLI_NAME} completions — shell completion scripts`,
      description: [
        'Print a shell completion script to stdout for bash, zsh, fish or powershell. Redirect it to your shell completion file (see docs/CLI.md for examples).'
      ],
      usage: [`${CLI_NAME} completions <shell>`],
      commands: [
        ['bash', 'Print a Bash completion script'],
        ['zsh', 'Print a Zsh completion script'],
        ['fish', 'Print a Fish completion script'],
        ['powershell', 'Print a PowerShell completion script']
      ]
    })
  }

  if (t === 'version') {
    return renderHelp({
      title: `${CLI_NAME} version — show the installed version`,
      description: ['Show the installed version (also -v and --version).'],
      usage: [`${CLI_NAME} version`]
    })
  }

  if (t === 'help') {
    return renderHelp({
      title: `${CLI_NAME} help — show help`,
      description: [
        'Show general help or help for one specific command. Every command has its own help page.'
      ],
      usage: [
        `${CLI_NAME} help [command]`,
        `${CLI_NAME} <command> -h | --help`
      ]
    })
  }

  return renderHelp({
    title: `${CLI_NAME} ${gray('v' + packageVersion())}`,
    description: ['Unknown help topic.'],
    usage: [`${CLI_NAME} help [command]`]
  })
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

async function main() {
  const argv = process.argv.slice(2)
  if (argv.includes('--no-color')) process.env.NO_COLOR = '1'
  const { command, rest, options } = normalizeArgs(argv)

  if (
    options.help ||
    command === 'help' ||
    command === '--help' ||
    command === '-h'
  ) {
    const topic =
      command === 'help'
        ? options.help
          ? 'help'
          : rest[0] || ''
        : command || ''
    return showHelp(topic)
  }

  if (
    options.version ||
    command === 'version' ||
    command === '--version' ||
    command === '-v'
  ) {
    console.log(`${CLI_NAME} ${packageVersion()}`)
    return 0
  }

  if (!command) {
    // Bare invocation (no arguments) prints nothing.
    return 0
  }

  switch (command) {
    case 'install':
      return cmdInstall(options)
    case 'uninstall':
      return cmdUninstall(options)
    case 'on':
    case 'start':
      return cmdOn()
    case 'off':
    case 'stop':
      return cmdOff()
    case 'restart':
      return cmdRestart()
    case 'status':
      return cmdStatus(options)
    case 'logs':
    case 'log':
      return cmdLogs(options)
    case 'qr':
      return cmdQr()
    case 'reset':
      return cmdReset(options)
    case 'terminal':
      return cmdTerminal()
    case 'ai':
      return cmdAi(rest, options)
    case 'config':
      return cmdConfig(rest, options)
    case 'tasks':
      return cmdTasks(rest, options)
    case 'autostart':
      return cmdAutostart(rest)
    case 'doctor':
      return cmdDoctor(options)
    case 'man':
      return cmdMan(options)
    case 'completions':
    case 'completion':
      return cmdCompletions(rest)
    case 'help':
      return showHelp(rest[0] || '')
    default:
      console.log(red(`❌ Unknown command: ${command}`))
      console.log(gray(`Run "${CLI_NAME} --help" to see the commands.`))
      return 1
  }
}

process.stdout.on('error', err => {
  if (err && err.code === 'EPIPE') process.exit(0)
})

main()
  .then(code => {
    process.exitCode = typeof code === 'number' ? code : 0
  })
  .catch(err => {
    console.error(red('❌ Error: ') + (err && err.message ? err.message : String(err)))
    process.exitCode = 1
  })

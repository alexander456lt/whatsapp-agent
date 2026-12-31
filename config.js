'use strict'

// Configuration, paths and shared helpers used by the agent and the CLI.
// Cross-platform (Linux, macOS, Windows) with no external dependencies.

const fs = require('fs')
const os = require('os')
const path = require('path')

const PROJECT_DIR = __dirname

const DEFAULT_CONFIG = {
  provider: 'auto',
  model: '',
  url: '',
  apiKey: '',
  browserPath: '',
  fallback: true,
  timeoutMs: 60000,
  providers: {}
}

function isDirectoryWritable(dir) {
  if (!dir) return false
  try {
    if (!fs.statSync(dir).isDirectory()) return false
    fs.accessSync(dir, fs.constants.W_OK)
    return true
  } catch {
    return false
  }
}

function resolveConfigDir(
  env = process.env,
  platform = process.platform,
  home = os.homedir()
) {
  if (env.WA_AGENT_CONFIG_DIR) return path.resolve(env.WA_AGENT_CONFIG_DIR)
  if (platform === 'win32') {
    const base = env.APPDATA || path.join(home, 'AppData', 'Roaming')
    return path.join(base, 'whatsapp-agent')
  }
  const base = env.XDG_CONFIG_HOME || path.join(home, '.config')
  return path.join(base, 'whatsapp-agent')
}

function socketSuffix() {
  try {
    const username = os.userInfo().username
    if (username) return username.replace(/[^a-zA-Z0-9_.-]/g, '_')
  } catch {
    // No username available.
  }
  if (typeof process.getuid === 'function') return String(process.getuid())
  return 'user'
}

function socketPath(env = process.env, platform = process.platform) {
  if (env.WA_AGENT_SOCKET) return env.WA_AGENT_SOCKET
  // Stable path independent of TMPDIR: the system service and the terminal
  // must compute the same socket even when their environment differs.
  const name = `whatsapp-agent-${socketSuffix()}`
  if (platform === 'win32') return `\\\\.\\pipe\\${name}`
  return `/tmp/${name}.sock`
}

// Runtime data (WhatsApp session, tasks, QR, logs, PID) lives in a user data
// directory. If the project already contains local data (legacy installs or
// a source checkout in use), keep using it so the WhatsApp session is kept.
function resolveDataDir({
  project = PROJECT_DIR,
  configDir = resolveConfigDir(),
  env = process.env,
  exists = fs.existsSync,
  platform = process.platform
} = {}) {
  if (env.WA_AGENT_DATA_DIR) return path.resolve(env.WA_AGENT_DATA_DIR)
  if (
    exists(path.join(project, '.wwebjs_auth')) ||
    exists(path.join(project, 'tasks.json'))
  ) {
    return project
  }
  if (platform === 'win32') {
    const base =
      env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
    return path.join(base, 'whatsapp-agent')
  }
  if (platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'whatsapp-agent')
  }
  const base =
    env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share')
  return path.join(base, 'whatsapp-agent')
}

function resolveDataPaths({
  project = PROJECT_DIR,
  configDir = resolveConfigDir(),
  env = process.env,
  exists = fs.existsSync,
  platform = process.platform
} = {}) {
  const base = resolveDataDir({ project, configDir, env, exists, platform })
  const logsDir = path.join(base, 'logs')
  const resolve = (value, fallback) =>
    value ? path.resolve(value) : fallback

  return {
    base,
    logsDir,
    auth: resolve(env.WA_AGENT_AUTH_DIR, path.join(base, '.wwebjs_auth')),
    cache: resolve(env.WA_AGENT_CACHE_DIR, path.join(base, '.wwebjs_cache')),
    tasks: resolve(env.WA_TASKS_FILE, path.join(base, 'tasks.json')),
    qrTxt: resolve(env.WA_QR_FILE, path.join(base, 'whatsapp_qr.txt')),
    qrPng: resolve(env.WA_QR_IMAGE, path.join(base, 'whatsapp_qr.png')),
    log: resolve(env.WA_AGENT_LOG, path.join(logsDir, 'whatsapp-agent.log')),
    pid: resolve(env.WA_AGENT_PID_FILE, path.join(base, 'agent.pid')),
    socket: socketPath(env, platform)
  }
}

const CONFIG_DIR = resolveConfigDir()
const CONFIG_PATH = process.env.WA_AGENT_CONFIG
  ? path.resolve(process.env.WA_AGENT_CONFIG)
  : path.join(CONFIG_DIR, 'config.json')

const DATA = resolveDataPaths({ configDir: CONFIG_DIR })

const PATHS = {
  project: PROJECT_DIR,
  configDir: CONFIG_DIR,
  config: CONFIG_PATH,
  ...DATA
}

function normalizeConfig(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ...DEFAULT_CONFIG, providers: {} }
  }
  return {
    ...DEFAULT_CONFIG,
    ...data,
    providers:
      data.providers &&
      typeof data.providers === 'object' &&
      !Array.isArray(data.providers)
        ? data.providers
        : {}
  }
}

function loadConfig() {
  try {
    const data = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
    return normalizeConfig(data)
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(`Could not read ${CONFIG_PATH}: ${err.message}`)
    }
    return { ...DEFAULT_CONFIG, providers: {} }
  }
}

function saveConfig(config) {
  const dir = path.dirname(CONFIG_PATH)
  fs.mkdirSync(dir, { recursive: true })
  const data = normalizeConfig(config)
  const temp = `${CONFIG_PATH}.tmp-${process.pid}`
  fs.writeFileSync(temp, JSON.stringify(data, null, 2) + '\n', {
    mode: 0o600
  })
  try {
    fs.chmodSync(temp, 0o600)
  } catch {
    // Windows or systems without POSIX permissions.
  }
  try {
    fs.renameSync(temp, CONFIG_PATH)
  } catch (err) {
    // Some Windows setups cannot rename over an existing file.
    try {
      fs.rmSync(CONFIG_PATH, { force: true })
      fs.renameSync(temp, CONFIG_PATH)
    } catch {
      try {
        fs.rmSync(temp, { force: true })
      } catch {
        // Nothing else to do.
      }
      throw err
    }
  }
  return data
}

function isExecutable(file) {
  if (!file) return false
  try {
    const stats = fs.statSync(file)
    if (!stats.isFile()) return false
    fs.accessSync(
      file,
      process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK
    )
    return true
  } catch {
    return false
  }
}

function executableNames(name, platform = process.platform, env = process.env) {
  if (platform !== 'win32') return [name]
  if (path.extname(name)) return [name]
  const extensions = (env.PATHEXT || '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .map(ext => ext.trim().toLowerCase())
    .filter(Boolean)
  return [
    ...new Set([...extensions.map(ext => name + ext), name])
  ]
}

function findInPath(name, { env = process.env, platform = process.platform } = {}) {
  if (!name) return ''
  if (path.isAbsolute(name) || name.includes('/') || name.includes('\\')) {
    return isExecutable(name) ? name : ''
  }
  const platformPath = platform === 'win32' ? path.win32 : path.posix
  const pathEnv = env.PATH || env.Path || ''
  const dirs = pathEnv.split(platformPath.delimiter).filter(Boolean)
  const names = executableNames(name, platform, env)
  for (const dir of dirs) {
    for (const candidate of names) {
      const full = platformPath.join(dir, candidate)
      if (isExecutable(full)) return full
    }
  }
  return ''
}

function browserCandidates(
  config = {},
  { env = process.env, platform = process.platform, home = os.homedir() } = {}
) {
  const candidates = [env.CHROME_PATH, config.browserPath]
  const configured = config.browserPath
  const platformPath = platform === 'win32' ? path.win32 : path.posix

  if (platform === 'win32') {
    const roots = [
      env.PROGRAMFILES,
      env['PROGRAMFILES(X86)'],
      env.LOCALAPPDATA,
      platformPath.join(home, 'AppData', 'Local')
    ].filter(Boolean)
    for (const root of [...new Set(roots)]) {
      candidates.push(
        platformPath.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        platformPath.join(root, 'Chromium', 'Application', 'chrome.exe'),
        platformPath.join(root, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
        platformPath.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
      )
    }
  } else if (platform === 'darwin') {
    const apps = [
      'Google Chrome.app/Contents/MacOS/Google Chrome',
      'Chromium.app/Contents/MacOS/Chromium',
      'Brave Browser.app/Contents/MacOS/Brave Browser',
      'Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      'Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary'
    ]
    for (const app of apps) {
      candidates.push(platformPath.join('/Applications', app))
      candidates.push(platformPath.join(home, 'Applications', app))
    }
  } else {
    candidates.push(
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/brave-browser',
      '/usr/bin/brave',
      '/usr/bin/microsoft-edge',
      '/usr/bin/microsoft-edge-stable',
      '/snap/bin/chromium',
      '/snap/bin/brave',
      '/usr/lib/chromium/chromium',
      '/var/lib/flatpak/exports/bin/org.chromium.Chromium',
      platformPath.join(home, '.local', 'bin', 'chromium')
    )
  }

  for (const name of [
    'chromium',
    'chromium-browser',
    'google-chrome',
    'google-chrome-stable',
    'chrome',
    'brave-browser',
    'brave',
    'msedge',
    'microsoft-edge'
  ]) {
    const found = findInPath(name, { env, platform })
    if (found) candidates.push(found)
  }

  const clean = [
    ...new Set(
      candidates
        .filter(c => typeof c === 'string' && c.trim())
        .map(c => c.trim())
    )
  ]
  // An explicitly configured path comes first.
  if (configured) {
    const index = clean.indexOf(configured)
    if (index > 0) {
      clean.splice(index, 1)
      clean.unshift(configured)
    }
  }
  return clean
}

function detectBrowser(config = loadConfig(), options = {}) {
  for (const file of browserCandidates(config, options)) {
    if (isExecutable(file)) return file
  }
  return ''
}

module.exports = {
  PROJECT_DIR,
  CONFIG_DIR,
  CONFIG_PATH,
  DATA,
  PATHS,
  DEFAULT_CONFIG,
  isDirectoryWritable,
  resolveConfigDir,
  resolveDataDir,
  resolveDataPaths,
  socketPath,
  normalizeConfig,
  loadConfig,
  saveConfig,
  detectBrowser,
  browserCandidates,
  isExecutable,
  findInPath,
  executableNames
}

'use strict'

// Agent service management on Linux (systemd), macOS (launchd) and Windows
// (background process + startup entry). When no service manager is available
// (containers, WSL without systemd, etc.) a detached process with a PID file
// is used instead.

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')

const {
  PROJECT_DIR,
  CONFIG_PATH,
  PATHS,
  findInPath
} = require('./config')
const { run, sleepSync } = require('./util')

const SYSTEMD_SERVICE = 'whatsapp-agent.service'
const LAUNCHD_LABEL = 'com.whatsapp-agent'
const WINDOWS_STARTUP_NAME = 'whatsapp-agent.vbs'
const LINUX_AUTOSTART_NAME = 'whatsapp-agent.desktop'

const AGENT_ENTRY = path.join(PROJECT_DIR, 'agent.js')

// ---------------------------------------------------------------------------
// Platform file generators (pure and testable)
// ---------------------------------------------------------------------------

function escapeSystemd(text) {
  return String(text).replace(/%/g, '%%')
}

function systemdArg(text) {
  const value = String(text)
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(value)) return escapeSystemd(value)
  return `"${escapeSystemd(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

function systemdEnv(key, value) {
  const text = `${key}=${value}`
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/%/g, '%%')
  return `Environment="${text}"`
}

function generateSystemdUnit({
  node = process.execPath,
  agent = AGENT_ENTRY,
  config = CONFIG_PATH,
  log = PATHS.log,
  project = PROJECT_DIR,
  logsDir = path.dirname(log),
  mkdirPath = fs.existsSync('/usr/bin/mkdir') ? '/usr/bin/mkdir' : '/bin/mkdir',
  service = SYSTEMD_SERVICE
} = {}) {
  return `[Unit]
Description=WhatsApp AI Agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${systemdArg(project)}
ExecStartPre=${systemdArg(mkdirPath)} -p ${systemdArg(logsDir)}
ExecStart=${systemdArg(node)} ${systemdArg(agent)}
${systemdEnv('WA_AGENT_CONFIG', config)}
Restart=on-failure
RestartSec=10
TimeoutStopSec=30
StandardOutput=append:${escapeSystemd(log)}
StandardError=append:${escapeSystemd(log)}

[Install]
WantedBy=default.target
`
}

function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function generateLaunchdPlist({
  label = LAUNCHD_LABEL,
  node = process.execPath,
  agent = AGENT_ENTRY,
  config = CONFIG_PATH,
  log = PATHS.log,
  project = PROJECT_DIR
} = {}) {
  const x = escapeXml
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${x(label)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${x(node)}</string>
    <string>${x(agent)}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${x(project)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>WA_AGENT_CONFIG</key>
    <string>${x(config)}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ProcessType</key>
  <string>Background</string>
  <key>StandardOutPath</key>
  <string>${x(log)}</string>
  <key>StandardErrorPath</key>
  <string>${x(log)}</string>
</dict>
</plist>
`
}

function vbsString(text) {
  return `"${String(text).replace(/"/g, '""')}"`
}

function generateWindowsVbs({
  node = process.execPath,
  agent = AGENT_ENTRY,
  config = CONFIG_PATH
} = {}) {
  const command = `"${node}" "${agent}"`
  return `' WhatsApp Agent startup launcher (generated automatically)
Set sh = CreateObject("WScript.Shell")
sh.Environment("PROCESS")("WA_AGENT_CONFIG") = ${vbsString(config)}
sh.Run ${vbsString(command)}, 0, False
`
}

function desktopArg(text) {
  const value = String(text)
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(value)) return value
  return `"${value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/`/g, '\\`')
    .replace(/\$/g, '\\$')}"`
}

function generateXdgAutostart({
  node = process.execPath,
  agent = AGENT_ENTRY,
  config = CONFIG_PATH,
  useEnv = fs.existsSync('/usr/bin/env')
} = {}) {
  const env = useEnv ? '/usr/bin/env' : ''
  const executable = env || node
  const args = [
    ...(env ? [`WA_AGENT_CONFIG=${config}`] : []),
    ...(env ? [node] : []),
    agent
  ]
    .map(desktopArg)
    .join(' ')
  return `[Desktop Entry]
Type=Application
Name=WhatsApp Agent
Comment=Personal WhatsApp AI agent
Exec=${desktopArg(executable)} ${args}
Terminal=false
X-GNOME-Autostart-enabled=true
`
}

// ---------------------------------------------------------------------------
// File and process helpers
// ---------------------------------------------------------------------------

function writeFile(file, content, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.tmp-${process.pid}`
  fs.writeFileSync(temp, content, mode ? { mode } : undefined)
  if (mode) {
    try {
      fs.chmodSync(temp, mode)
    } catch {
      // No POSIX permissions (Windows).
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

function readPid(pidFile = PATHS.pid) {
  try {
    const pid = Number.parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10)
    return Number.isInteger(pid) && pid > 0 ? pid : null
  } catch {
    return null
  }
}

function pidAlive(pid) {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

function signalProcess(pid, signal, group = true) {
  if (group && process.platform !== 'win32') {
    try {
      process.kill(-pid, signal)
      return true
    } catch {
      // Not a process group leader; try the PID directly.
    }
  }
  try {
    process.kill(pid, signal)
    return true
  } catch {
    return false
  }
}

function parseProperties(text) {
  const props = {}
  for (const line of String(text || '').split(/\r?\n/)) {
    const index = line.indexOf('=')
    if (index > 0) props[line.slice(0, index)] = line.slice(index + 1)
  }
  return props
}

function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function compactTimestamp() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(
    d.getHours()
  )}${p(d.getMinutes())}${p(d.getSeconds())}`
}

// ---------------------------------------------------------------------------
// systemd backend (Linux)
// ---------------------------------------------------------------------------

function createSystemdBackend() {
  const systemdDir = path.join(
    process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'),
    'systemd',
    'user'
  )
  const unitPath = path.join(systemdDir, SYSTEMD_SERVICE)
  const dropinDir = `${unitPath}.d`

  const systemctl = (...args) =>
    run('systemctl', ['--user', ...args], { timeout: 20000 })

  function install({ autoStart = true } = {}) {
    try {
      fs.mkdirSync(systemdDir, { recursive: true })
      fs.mkdirSync(PATHS.logsDir, { recursive: true })
      writeFile(unitPath, generateSystemdUnit({ log: PATHS.log }), 0o644)
      systemctl('daemon-reload')
      const result = systemctl(autoStart ? 'enable' : 'disable', SYSTEMD_SERVICE)
      return {
        ok: result.ok,
        error: result.ok
          ? ''
          : result.stderr || result.stdout || 'systemctl enable/disable failed'
      }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }

  function uninstall() {
    systemctl('stop', SYSTEMD_SERVICE)
    systemctl('disable', SYSTEMD_SERVICE)
    try {
      fs.rmSync(unitPath, { force: true })
    } catch {
      // It was already gone.
    }
    systemctl('daemon-reload')
    systemctl('reset-failed', SYSTEMD_SERVICE)
    return { ok: true }
  }

  function status() {
    const result = systemctl(
      'show',
      SYSTEMD_SERVICE,
      '--property=LoadState,ActiveState,SubState,MainPID,ExecMainStartTimestamp,UnitFileState',
      '--no-pager'
    )
    const props = parseProperties(result.stdout)
    const enabledResult = systemctl('is-enabled', SYSTEMD_SERVICE)
    const enabled = (enabledResult.stdout || props.UnitFileState || 'unknown')
      .split(/\r?\n/)[0]
      .trim()
    let lingering = null
    if (findInPath('loginctl')) {
      try {
        const username = os.userInfo().username
        const check = run(
          'loginctl',
          ['show-user', username, '-p', 'Linger', '--value'],
          { timeout: 5000 }
        )
        if (check.ok) lingering = check.stdout.trim() === 'yes'
      } catch {
        // loginctl not available.
      }
    }
    return {
      manager: 'systemd',
      installed:
        fs.existsSync(unitPath) ||
        (props.LoadState && props.LoadState !== 'not-found'),
      active: props.ActiveState === 'active',
      state: props.ActiveState || 'unknown',
      subState: props.SubState || '',
      pid:
        props.MainPID && props.MainPID !== '0'
          ? Number.parseInt(props.MainPID, 10)
          : null,
      since: props.ExecMainStartTimestamp || null,
      enabled,
      lingering
    }
  }

  function start() {
    const result = systemctl('start', SYSTEMD_SERVICE)
    return {
      ok: result.ok,
      error: result.ok
        ? ''
        : result.stderr || result.stdout || 'systemctl start failed'
    }
  }

  function stop() {
    const result = systemctl('stop', SYSTEMD_SERVICE)
    return {
      ok: result.ok,
      error: result.ok
        ? ''
        : result.stderr || result.stdout || 'systemctl stop failed'
    }
  }

  function restart() {
    const result = systemctl('restart', SYSTEMD_SERVICE)
    return {
      ok: result.ok,
      error: result.ok
        ? ''
        : result.stderr || result.stdout || 'systemctl restart failed'
    }
  }

  function setAutoStart(enabled) {
    const result = systemctl(enabled ? 'enable' : 'disable', SYSTEMD_SERVICE)
    return {
      ok: result.ok,
      error: result.ok
        ? ''
        : result.stderr || result.stdout || 'systemctl failed'
    }
  }

  function migrateDropins() {
    const messages = []
    if (!fs.existsSync(dropinDir)) return messages
    for (const name of fs.readdirSync(dropinDir)) {
      if (!name.endsWith('.conf')) continue
      const file = path.join(dropinDir, name)
      let content = ''
      try {
        content = fs.readFileSync(file, 'utf8')
      } catch {
        continue
      }
      if (!/\b(OLLAMA_URL|OLLAMA_MODEL)\b/.test(content)) continue
      const useful = content
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(line => line && !line.startsWith('#') && !line.startsWith(';'))
      const onlyEnvironment = useful.every(
        line => line === '[Service]' || line.startsWith('Environment')
      )
      if (onlyEnvironment) {
        const backup = `${file}.bak-${compactTimestamp()}`
        try {
          fs.renameSync(file, backup)
          messages.push({
            type: 'info',
            text: `Old drop-in "${name}" moved to "${path.basename(
              backup
            )}" (AI is now detected automatically).`
          })
        } catch (err) {
          messages.push({
            type: 'warning',
            text: `Could not move ${file} aside: ${err.message}`
          })
        }
      } else {
        messages.push({
          type: 'warning',
          text: `Check ${file}: it sets OLLAMA_URL/OLLAMA_MODEL and may interfere with automatic detection.`
        })
      }
    }
    return messages
  }

  return {
    id: 'systemd',
    name: 'systemd (user)',
    unitPath,
    install,
    uninstall,
    status,
    start,
    stop,
    restart,
    setAutoStart,
    migrateDropins
  }
}

// ---------------------------------------------------------------------------
// launchd backend (macOS)
// ---------------------------------------------------------------------------

function createLaunchdBackend() {
  const home = os.homedir()
  const agentsDir = path.join(home, 'Library', 'LaunchAgents')
  const plistPath = path.join(agentsDir, `${LAUNCHD_LABEL}.plist`)
  const uid =
    typeof process.getuid === 'function'
      ? process.getuid()
      : run('id', ['-u'], { timeout: 5000 }).stdout.trim()
  const domain = `gui/${uid}`
  const target = `${domain}/${LAUNCHD_LABEL}`

  const launchctl = (...args) => run('launchctl', args, { timeout: 15000 })

  function isDisabled() {
    const result = launchctl('print-disabled', domain)
    if (!result.ok) return false
    return new RegExp(`"${escapeRegex(LAUNCHD_LABEL)}"\\s*=>\\s*disabled`).test(
      result.stdout
    )
  }

  function install({ autoStart = true } = {}) {
    try {
      fs.mkdirSync(agentsDir, { recursive: true })
      fs.mkdirSync(PATHS.logsDir, { recursive: true })
      writeFile(
        plistPath,
        generateLaunchdPlist({ log: PATHS.log }),
        0o644
      )
      launchctl('bootout', target)
      launchctl('bootout', domain, plistPath)
      const result = launchctl(autoStart ? 'enable' : 'disable', target)
      return {
        ok: true,
        warning: result.ok ? '' : result.stderr || result.stdout
      }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }

  function uninstall() {
    launchctl('bootout', target)
    launchctl('bootout', domain, plistPath)
    try {
      fs.rmSync(plistPath, { force: true })
    } catch {
      // It was already gone.
    }
    return { ok: true }
  }

  function isLoaded() {
    const result = launchctl('print', target)
    return { loaded: result.ok, output: result.stdout }
  }

  function status() {
    const { loaded, output } = isLoaded()
    const stateMatch = output.match(/^\s*state\s*=\s*(\S+)/m)
    const pidMatch = output.match(/^\s*pid\s*=\s*(\d+)/m)
    const active =
      loaded && (stateMatch ? stateMatch[1] === 'running' : Boolean(pidMatch))
    return {
      manager: 'launchd',
      installed: fs.existsSync(plistPath),
      active,
      state: active ? 'active' : loaded ? stateMatch?.[1] || 'loaded' : 'inactive',
      subState: loaded ? 'loaded' : '',
      pid: active && pidMatch ? Number.parseInt(pidMatch[1], 10) : null,
      since: null,
      enabled: fs.existsSync(plistPath) ? !isDisabled() : 'unknown',
      lingering: null
    }
  }

  function start() {
    if (!fs.existsSync(plistPath)) {
      return { ok: false, error: 'The service is not installed.' }
    }
    const { loaded } = isLoaded()
    if (loaded) {
      launchctl('kickstart', target)
      return { ok: true }
    }
    let result = launchctl('bootstrap', domain, plistPath)
    if (!result.ok) result = launchctl('load', ['-w', plistPath])
    if (!result.ok) {
      return {
        ok: false,
        error: result.stderr || result.stdout || 'launchctl bootstrap failed'
      }
    }
    launchctl('kickstart', target)
    return { ok: true }
  }

  function stop() {
    const { loaded } = isLoaded()
    if (!loaded) return { ok: true }
    let result = launchctl('bootout', target)
    if (!result.ok) result = launchctl('unload', ['-w', plistPath])
    if (
      !result.ok &&
      /Could not find|No such process/i.test(result.stderr || result.stdout)
    ) {
      return { ok: true }
    }
    return {
      ok: result.ok,
      error: result.ok
        ? ''
        : result.stderr || result.stdout || 'launchctl bootout failed'
    }
  }

  function restart() {
    const { loaded } = isLoaded()
    if (!loaded) return start()
    const result = launchctl('kickstart', ['-k', target])
    if (result.ok) return { ok: true }
    const stopped = stop()
    if (!stopped.ok) return stopped
    return start()
  }

  function setAutoStart(enabled) {
    const result = launchctl(enabled ? 'enable' : 'disable', target)
    return {
      ok: result.ok,
      error: result.ok
        ? ''
        : result.stderr || result.stdout || 'launchctl failed'
    }
  }

  return {
    id: 'launchd',
    name: 'launchd (LaunchAgent)',
    unitPath: plistPath,
    install,
    uninstall,
    status,
    start,
    stop,
    restart,
    setAutoStart
  }
}

// ---------------------------------------------------------------------------
// Detached process backend (Windows and fallback without a service manager)
// ---------------------------------------------------------------------------

function createProcessBackend({
  id = 'detached',
  name = 'background process',
  autoStartPath = '',
  generateAutoStart = null
} = {}) {
  function status() {
    const pid = readPid()
    const active = pid ? pidAlive(pid) : false
    let since = null
    if (active) {
      try {
        since = fs.statSync(PATHS.pid).mtime.toISOString()
      } catch {
        // No timestamp.
      }
    }
    return {
      manager: id,
      installed: fs.existsSync(CONFIG_PATH) || active,
      active,
      state: active ? 'active' : 'inactive',
      subState: active ? 'running' : 'dead',
      pid: active ? pid : null,
      since,
      enabled: autoStartPath ? fs.existsSync(autoStartPath) : null,
      lingering: null
    }
  }

  function writeAutoStart() {
    if (!autoStartPath || !generateAutoStart) return false
    writeFile(autoStartPath, generateAutoStart())
    return true
  }

  function removeAutoStart() {
    if (!autoStartPath) return
    try {
      fs.rmSync(autoStartPath, { force: true })
    } catch {
      // Nothing to remove.
    }
  }

  function install({ autoStart = true } = {}) {
    try {
      fs.mkdirSync(PATHS.base, { recursive: true })
      fs.mkdirSync(PATHS.logsDir, { recursive: true })
      if (autoStart) {
        if (!writeAutoStart()) {
          return {
            ok: false,
            error: 'Auto-start is not available in this mode.'
          }
        }
      } else {
        removeAutoStart()
      }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }

  function uninstall() {
    stop()
    removeAutoStart()
    try {
      fs.rmSync(PATHS.pid, { force: true })
    } catch {
      // No PID file.
    }
    return { ok: true }
  }

  function start() {
    const current = status()
    if (current.active) {
      return { ok: true, pid: current.pid, alreadyActive: true }
    }
    try {
      fs.mkdirSync(PATHS.base, { recursive: true })
      fs.mkdirSync(PATHS.logsDir, { recursive: true })
      const logFd = fs.openSync(PATHS.log, 'a')
      let child
      try {
        child = spawn(process.execPath, [AGENT_ENTRY], {
          cwd: PROJECT_DIR,
          detached: true,
          windowsHide: true,
          stdio: ['ignore', logFd, logFd],
          env: { ...process.env, WA_AGENT_CONFIG: CONFIG_PATH }
        })
      } finally {
        try {
          fs.closeSync(logFd)
        } catch {
          // Nothing to do.
        }
      }
      let spawnError = null
      child.on('error', err => {
        spawnError = err
      })
      child.unref()
      fs.writeFileSync(PATHS.pid, String(child.pid))
      sleepSync(400)
      if (spawnError) {
        try {
          fs.rmSync(PATHS.pid, { force: true })
        } catch {
          // Nothing to do.
        }
        return { ok: false, error: spawnError.message }
      }
      if (!pidAlive(child.pid)) {
        try {
          fs.rmSync(PATHS.pid, { force: true })
        } catch {
          // Nothing to do.
        }
        return {
          ok: false,
          error: `The agent exited while starting. Check the log: ${PATHS.log}`
        }
      }
      return { ok: true, pid: child.pid }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }

  function stop() {
    const pid = readPid()
    if (!pid || !pidAlive(pid)) {
      try {
        fs.rmSync(PATHS.pid, { force: true })
      } catch {
        // No PID file.
      }
      return { ok: true, alreadyStopped: true }
    }
    if (process.platform === 'win32') {
      run('taskkill', ['/PID', String(pid), '/T', '/F'], { timeout: 15000 })
    } else {
      signalProcess(pid, 'SIGTERM')
      for (let i = 0; i < 45 && pidAlive(pid); i++) sleepSync(150)
      if (pidAlive(pid)) {
        signalProcess(pid, 'SIGKILL')
        sleepSync(300)
      }
    }
    try {
      fs.rmSync(PATHS.pid, { force: true })
    } catch {
      // No PID file.
    }
    return { ok: true }
  }

  function restart() {
    stop()
    return start()
  }

  function setAutoStart(enabled) {
    if (!autoStartPath) {
      return {
        ok: false,
        error: 'Auto-start is not available in this mode.'
      }
    }
    try {
      if (enabled) {
        writeAutoStart()
      } else {
        removeAutoStart()
      }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }

  return {
    id,
    name,
    autoStartPath,
    install,
    uninstall,
    status,
    start,
    stop,
    restart,
    setAutoStart
  }
}

function createWindowsBackend() {
  const appData =
    process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
  const autoStartPath = path.join(
    appData,
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    'Startup',
    WINDOWS_STARTUP_NAME
  )
  return createProcessBackend({
    id: 'windows',
    name: 'background process (Windows startup)',
    autoStartPath,
    generateAutoStart: () => generateWindowsVbs({ config: CONFIG_PATH })
  })
}

function createLinuxDetachedBackend() {
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')
  const autoStartPath = path.join(base, 'autostart', LINUX_AUTOSTART_NAME)
  return createProcessBackend({
    id: 'detached',
    name: 'background process (XDG autostart)',
    autoStartPath,
    generateAutoStart: () => generateXdgAutostart({ config: CONFIG_PATH })
  })
}

function createDarwinDetachedBackend() {
  return createProcessBackend({
    id: 'detached',
    name: 'background process',
    autoStartPath: '',
    generateAutoStart: null
  })
}

// ---------------------------------------------------------------------------
// Backend selection
// ---------------------------------------------------------------------------

let backendCache = null

function detectBackend({
  platform = process.platform,
  env = process.env,
  runFn = run,
  findFn = findInPath
} = {}) {
  const forced = String(env.WA_AGENT_SERVICE_MANAGER || '')
    .trim()
    .toLowerCase()
  if (forced === 'detached' || forced === 'process') {
    if (platform === 'win32') return createWindowsBackend()
    if (platform === 'darwin') return createDarwinDetachedBackend()
    return createLinuxDetachedBackend()
  }
  if (platform === 'win32') return createWindowsBackend()
  if (platform === 'darwin') {
    if (forced === 'launchd' || findFn('launchctl')) return createLaunchdBackend()
    return createDarwinDetachedBackend()
  }
  if (platform === 'linux') {
    if (forced === 'systemd') return createSystemdBackend()
    if (forced && forced !== 'systemd') return createLinuxDetachedBackend()
    if (findFn('systemctl')) {
      const probe = runFn('systemctl', ['--user', 'show-environment'], {
        timeout: 5000
      })
      if (probe.ok) return createSystemdBackend()
    }
    return createLinuxDetachedBackend()
  }
  return createProcessBackend({
    id: 'detached',
    name: 'background process'
  })
}

function getBackend() {
  if (!backendCache) backendCache = detectBackend()
  return backendCache
}

function resetBackendCache() {
  backendCache = null
}

module.exports = {
  SYSTEMD_SERVICE,
  LAUNCHD_LABEL,
  generateSystemdUnit,
  generateLaunchdPlist,
  generateWindowsVbs,
  generateXdgAutostart,
  systemdArg,
  escapeSystemd,
  escapeXml,
  getBackend,
  detectBackend,
  resetBackendCache,
  compactTimestamp
}

'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const {
  generateSystemdUnit,
  generateLaunchdPlist,
  generateWindowsVbs,
  generateXdgAutostart,
  detectBackend
} = require('../service')

test('generateSystemdUnit produces a valid systemd unit', () => {
  const unit = generateSystemdUnit({
    node: '/usr/bin/node',
    agent: '/opt/agent/agent.js',
    config: '/home/ana/.config/whatsapp-agent/config.json',
    log: '/home/ana/.local/share/whatsapp-agent/logs/whatsapp-agent.log',
    project: '/opt/agent',
    logsDir: '/home/ana/.local/share/whatsapp-agent/logs',
    mkdirPath: '/usr/bin/mkdir'
  })
  assert.match(unit, /\[Unit\]/)
  assert.match(unit, /\[Service\]/)
  assert.match(unit, /\[Install\]/)
  assert.match(unit, /ExecStart=\/usr\/bin\/node \/opt\/agent\/agent\.js/)
  assert.match(
    unit,
    /Environment="WA_AGENT_CONFIG=\/home\/ana\/\.config\/whatsapp-agent\/config\.json"/
  )
  assert.match(unit, /WantedBy=default\.target/)
  assert.match(unit, /StandardOutput=append:/)
})

test('generateSystemdUnit escapes paths with spaces and percent signs', () => {
  const unit = generateSystemdUnit({
    node: '/opt/My Node/bin/node',
    agent: '/opt/My App/agent 100%/agent.js',
    config: '/home/ana/My Config/config.json',
    log: '/home/ana/My Data/log.txt',
    project: '/opt/My App',
    logsDir: '/home/ana/My Data'
  })
  assert.match(unit, /ExecStart="\/opt\/My Node\/bin\/node" "\/opt\/My App\/agent 100%%\/agent\.js"/)
  assert.match(unit, /Environment="WA_AGENT_CONFIG=\/home\/ana\/My Config\/config\.json"/)
  assert.match(unit, /StandardOutput=append:\/home\/ana\/My Data\/log\.txt/)
})

test('generateLaunchdPlist generates a LaunchAgent with KeepAlive and escaped paths', () => {
  const plist = generateLaunchdPlist({
    label: 'com.whatsapp-agent',
    node: '/usr/local/bin/node',
    agent: '/Users/ana/Agent & Co/agent.js',
    config: '/Users/ana/Library/Application Support/whatsapp-agent/config.json',
    log: '/Users/ana/Library/Logs/agent.log',
    project: '/Users/ana/Agent & Co'
  })
  assert.match(plist, /<key>Label<\/key>\s*<string>com\.whatsapp-agent<\/string>/)
  assert.match(plist, /<key>RunAtLoad<\/key>\s*<true\/>/)
  assert.match(plist, /<key>KeepAlive<\/key>\s*<true\/>/)
  assert.match(plist, /Agent &amp; Co\/agent\.js/)
  assert.match(plist, /<key>StandardOutPath<\/key>/)
  assert.match(plist, /<key>StandardErrorPath<\/key>/)
})

test('generateWindowsVbs creates a hidden launcher with the right config', () => {
  const vbs = generateWindowsVbs({
    node: 'C:\\Program Files\\nodejs\\node.exe',
    agent: 'C:\\Users\\Ana\\agent\\agent.js',
    config: 'C:\\Users\\Ana\\AppData\\Roaming\\whatsapp-agent\\config.json'
  })
  assert.match(vbs, /CreateObject\("WScript\.Shell"\)/)
  assert.match(vbs, /WA_AGENT_CONFIG/)
  assert.match(vbs, /""C:\\Program Files\\nodejs\\node\.exe"" ""C:\\Users\\Ana\\agent\\agent\.js""/)
  assert.match(vbs, /, 0, False/)
})

test('generateXdgAutostart creates a valid XDG entry', () => {
  const desktop = generateXdgAutostart({
    node: '/usr/bin/node',
    agent: '/home/ana/agent/agent.js',
    config: '/home/ana/.config/whatsapp-agent/config.json',
    useEnv: true
  })
  assert.match(desktop, /^\[Desktop Entry\]/)
  assert.match(desktop, /Type=Application/)
  assert.match(desktop, /Exec=\/usr\/bin\/env WA_AGENT_CONFIG=/)
  assert.match(desktop, /WA_AGENT_CONFIG=/)
  assert.match(desktop, /agent\.js/)

  const fallback = generateXdgAutostart({
    node: '/usr/bin/node',
    agent: '/home/ana/agent/agent.js',
    config: '/home/ana/.config/whatsapp-agent/config.json',
    useEnv: false
  })
  assert.match(fallback, /Exec=\/usr\/bin\/node \/home\/ana\/agent\/agent\.js/)
  assert.doesNotMatch(fallback, /WA_AGENT_CONFIG=/)
})

test('detectBackend picks windows, launchd, systemd or detached by platform', () => {
  const win = detectBackend({ platform: 'win32', env: {} })
  assert.equal(win.id, 'windows')

  const mac = detectBackend({
    platform: 'darwin',
    env: {},
    findFn: name => (name === 'launchctl' ? '/bin/launchctl' : '')
  })
  assert.equal(mac.id, 'launchd')

  const macWithout = detectBackend({
    platform: 'darwin',
    env: {},
    findFn: () => ''
  })
  assert.equal(macWithout.id, 'detached')

  const linuxSystemd = detectBackend({
    platform: 'linux',
    env: {},
    findFn: name => (name === 'systemctl' ? '/usr/bin/systemctl' : ''),
    runFn: () => ({ ok: true, stdout: '', stderr: '' })
  })
  assert.equal(linuxSystemd.id, 'systemd')

  const linuxDetached = detectBackend({
    platform: 'linux',
    env: {},
    findFn: name => (name === 'systemctl' ? '/usr/bin/systemctl' : ''),
    runFn: () => ({ ok: false, stdout: '', stderr: 'no systemd' })
  })
  assert.equal(linuxDetached.id, 'detached')

  const forced = detectBackend({
    platform: 'linux',
    env: { WA_AGENT_SERVICE_MANAGER: 'detached' },
    findFn: () => '/usr/bin/systemctl',
    runFn: () => ({ ok: true })
  })
  assert.equal(forced.id, 'detached')
})

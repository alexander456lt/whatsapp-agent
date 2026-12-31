'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const {
  generarUnidadSystemd,
  generarPlistLaunchd,
  generarVbsWindows,
  generarDesktopAutostart,
  detectarBackend
} = require('../servicio')

test('generarUnidadSystemd produce una unidad válida de systemd', () => {
  const unit = generarUnidadSystemd({
    nodo: '/usr/bin/node',
    agente: '/opt/agente/agente_whatsapp.js',
    config: '/home/ana/.config/agente-whatsapp/config.json',
    log: '/home/ana/.config/agente-whatsapp/datos/logs/agente_whatsapp.log',
    proyecto: '/opt/agente',
    logsDir: '/home/ana/.config/agente-whatsapp/datos/logs',
    rutaMkdir: '/usr/bin/mkdir'
  })
  assert.match(unit, /\[Unit\]/)
  assert.match(unit, /\[Service\]/)
  assert.match(unit, /\[Install\]/)
  assert.match(unit, /ExecStart=\/usr\/bin\/node \/opt\/agente\/agente_whatsapp\.js/)
  assert.match(
    unit,
    /Environment="AGENTE_CONFIG=\/home\/ana\/\.config\/agente-whatsapp\/config\.json"/
  )
  assert.match(unit, /WantedBy=default\.target/)
  assert.match(unit, /StandardOutput=append:/)
})

test('generarUnidadSystemd escapa rutas con espacios y porcentajes', () => {
  const unit = generarUnidadSystemd({
    nodo: '/opt/My Node/bin/node',
    agente: '/opt/My App/agente 100%/agente_whatsapp.js',
    config: '/home/ana/My Config/config.json',
    log: '/home/ana/My Data/log.txt',
    proyecto: '/opt/My App',
    logsDir: '/home/ana/My Data'
  })
  assert.match(unit, /ExecStart="\/opt\/My Node\/bin\/node" "\/opt\/My App\/agente 100%%\/agente_whatsapp\.js"/)
  assert.match(unit, /Environment="AGENTE_CONFIG=\/home\/ana\/My Config\/config\.json"/)
  assert.match(unit, /StandardOutput=append:\/home\/ana\/My Data\/log\.txt/)
})

test('generarPlistLaunchd genera un LaunchAgent con KeepAlive y rutas escapadas', () => {
  const plist = generarPlistLaunchd({
    etiqueta: 'com.agente-whatsapp',
    nodo: '/usr/local/bin/node',
    agente: '/Users/ana/Agente & Co/agente_whatsapp.js',
    config: '/Users/ana/Library/Application Support/agente/config.json',
    log: '/Users/ana/Library/Logs/agente.log',
    proyecto: '/Users/ana/Agente & Co'
  })
  assert.match(plist, /<key>Label<\/key>\s*<string>com\.agente-whatsapp<\/string>/)
  assert.match(plist, /<key>RunAtLoad<\/key>\s*<true\/>/)
  assert.match(plist, /<key>KeepAlive<\/key>\s*<true\/>/)
  assert.match(plist, /Agente &amp; Co\/agente_whatsapp\.js/)
  assert.match(plist, /<key>StandardOutPath<\/key>/)
  assert.match(plist, /<key>StandardErrorPath<\/key>/)
})

test('generarVbsWindows crea un lanzador oculto con la config correcta', () => {
  const vbs = generarVbsWindows({
    nodo: 'C:\\Program Files\\nodejs\\node.exe',
    agente: 'C:\\Users\\Ana\\agente\\agente_whatsapp.js',
    config: 'C:\\Users\\Ana\\AppData\\Roaming\\agente-whatsapp\\config.json'
  })
  assert.match(vbs, /CreateObject\("WScript\.Shell"\)/)
  assert.match(vbs, /AGENTE_CONFIG/)
  assert.match(vbs, /""C:\\Program Files\\nodejs\\node\.exe"" ""C:\\Users\\Ana\\agente\\agente_whatsapp\.js""/)
  assert.match(vbs, /, 0, False/)
})

test('generarDesktopAutostart crea una entrada XDG válida', () => {
  const desktop = generarDesktopAutostart({
    nodo: '/usr/bin/node',
    agente: '/home/ana/agente/agente_whatsapp.js',
    config: '/home/ana/.config/agente-whatsapp/config.json'
  })
  assert.match(desktop, /^\[Desktop Entry\]/)
  assert.match(desktop, /Type=Application/)
  assert.match(desktop, /Exec=.*agente_whatsapp\.js/)
  assert.match(desktop, /AGENTE_CONFIG=/)
})

test('detectarBackend elige windows, launchd, systemd o detached según plataforma', () => {
  const win = detectarBackend({ platform: 'win32', env: {} })
  assert.equal(win.id, 'windows')

  const mac = detectarBackend({
    platform: 'darwin',
    env: {},
    buscarFn: nombre => (nombre === 'launchctl' ? '/bin/launchctl' : '')
  })
  assert.equal(mac.id, 'launchd')

  const macSin = detectarBackend({
    platform: 'darwin',
    env: {},
    buscarFn: () => ''
  })
  assert.equal(macSin.id, 'detached')

  const linuxSystemd = detectarBackend({
    platform: 'linux',
    env: {},
    buscarFn: nombre => (nombre === 'systemctl' ? '/usr/bin/systemctl' : ''),
    ejecutarFn: () => ({ ok: true, stdout: '', stderr: '' })
  })
  assert.equal(linuxSystemd.id, 'systemd')

  const linuxDetached = detectarBackend({
    platform: 'linux',
    env: {},
    buscarFn: nombre => (nombre === 'systemctl' ? '/usr/bin/systemctl' : ''),
    ejecutarFn: () => ({ ok: false, stdout: '', stderr: 'no systemd' })
  })
  assert.equal(linuxDetached.id, 'detached')

  const forzado = detectarBackend({
    platform: 'linux',
    env: { AGENTE_GESTOR_SERVICIO: 'detached' },
    buscarFn: () => '/usr/bin/systemctl',
    ejecutarFn: () => ({ ok: true })
  })
  assert.equal(forzado.id, 'detached')
})

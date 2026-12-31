'use strict'

// Gestión del servicio del agente en Linux (systemd), macOS (launchd) y
// Windows (proceso en segundo plano + autoarranque). Si no hay gestor de
// servicios (contenedores, WSL sin systemd, etc.) usa un proceso desacoplado
// con archivo PID.

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')

const {
  DIR_PROYECTO,
  DIR_CONFIG,
  RUTA_CONFIG,
  RUTAS,
  buscarEnPath
} = require('./config')
const { ejecutar, dormirSync } = require('./util')

const SERVICIO_SYSTEMD = 'agente-whatsapp.service'
const ETIQUETA_LAUNCHD = 'com.agente-whatsapp'
const NOMBRE_AUTOSTART_WINDOWS = 'agente-whatsapp.vbs'
const NOMBRE_AUTOSTART_LINUX = 'agente-whatsapp.desktop'

const RUTA_AGENTE = path.join(DIR_PROYECTO, 'agente_whatsapp.js')

// ---------------------------------------------------------------------------
// Generadores de archivos de configuración por plataforma (puros y testeables)
// ---------------------------------------------------------------------------

function escaparSystemd(texto) {
  return String(texto).replace(/%/g, '%%')
}

function argumentoSystemd(texto) {
  const s = String(texto)
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(s)) return escaparSystemd(s)
  return `"${escaparSystemd(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

function entornoSystemd(clave, valor) {
  const texto = `${clave}=${valor}`
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/%/g, '%%')
  return `Environment="${texto}"`
}

function generarUnidadSystemd({
  nodo = process.execPath,
  agente = RUTA_AGENTE,
  config = RUTA_CONFIG,
  log = RUTAS.log,
  proyecto = DIR_PROYECTO,
  logsDir = path.dirname(log),
  rutaMkdir = fs.existsSync('/usr/bin/mkdir') ? '/usr/bin/mkdir' : '/bin/mkdir',
  servicio = SERVICIO_SYSTEMD
} = {}) {
  return `[Unit]
Description=Agente de WhatsApp con IA
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${argumentoSystemd(proyecto)}
ExecStartPre=${argumentoSystemd(rutaMkdir)} -p ${argumentoSystemd(logsDir)}
ExecStart=${argumentoSystemd(nodo)} ${argumentoSystemd(agente)}
${entornoSystemd('AGENTE_CONFIG', config)}
Restart=on-failure
RestartSec=10
TimeoutStopSec=30
StandardOutput=append:${escaparSystemd(log)}
StandardError=append:${escaparSystemd(log)}

[Install]
WantedBy=default.target
`
}

function escaparXml(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function generarPlistLaunchd({
  etiqueta = ETIQUETA_LAUNCHD,
  nodo = process.execPath,
  agente = RUTA_AGENTE,
  config = RUTA_CONFIG,
  log = RUTAS.log,
  proyecto = DIR_PROYECTO
} = {}) {
  const x = escaparXml
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${x(etiqueta)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${x(nodo)}</string>
    <string>${x(agente)}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${x(proyecto)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>AGENTE_CONFIG</key>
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

function cadenaVbs(texto) {
  return `"${String(texto).replace(/"/g, '""')}"`
}

function generarVbsWindows({
  nodo = process.execPath,
  agente = RUTA_AGENTE,
  config = RUTA_CONFIG
} = {}) {
  const comando = `"${nodo}" "${agente}"`
  return `' Lanzador de autoarranque del Agente de WhatsApp (generado automáticamente)
Set sh = CreateObject("WScript.Shell")
sh.Environment("PROCESS")("AGENTE_CONFIG") = ${cadenaVbs(config)}
sh.Run ${cadenaVbs(comando)}, 0, False
`
}

function argumentoDesktop(texto) {
  const s = String(texto)
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(s)) return s
  return `"${s
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/`/g, '\\`')
    .replace(/\$/g, '\\$')}"`
}

function generarDesktopAutostart({
  nodo = process.execPath,
  agente = RUTA_AGENTE,
  config = RUTA_CONFIG
} = {}) {
  const env = fs.existsSync('/usr/bin/env') ? '/usr/bin/env' : ''
  const ejecutable = env || nodo
  const argumentos = [
    ...(env ? [`AGENTE_CONFIG=${config}`] : []),
    ...(env ? [nodo] : []),
    agente
  ]
    .map(argumentoDesktop)
    .join(' ')
  return `[Desktop Entry]
Type=Application
Name=Agente de WhatsApp
Comment=Agente personal de WhatsApp con IA
Exec=${argumentoDesktop(ejecutable)} ${argumentos}
Terminal=false
X-GNOME-Autostart-enabled=true
`
}

// ---------------------------------------------------------------------------
// Utilidades de archivos y procesos
// ---------------------------------------------------------------------------

function escribirArchivo(ruta, contenido, modo) {
  fs.mkdirSync(path.dirname(ruta), { recursive: true })
  const temporal = `${ruta}.tmp-${process.pid}`
  fs.writeFileSync(temporal, contenido, modo ? { mode: modo } : undefined)
  if (modo) {
    try {
      fs.chmodSync(temporal, modo)
    } catch {
      // Sin permisos POSIX (Windows).
    }
  }
  try {
    fs.renameSync(temporal, ruta)
  } catch (err) {
    try {
      fs.rmSync(ruta, { force: true })
      fs.renameSync(temporal, ruta)
    } catch {
      try {
        fs.rmSync(temporal, { force: true })
      } catch {
        // Nada más que hacer.
      }
      throw err
    }
  }
}

function leerPid(rutaPid = RUTAS.pid) {
  try {
    const pid = Number.parseInt(fs.readFileSync(rutaPid, 'utf8').trim(), 10)
    return Number.isInteger(pid) && pid > 0 ? pid : null
  } catch {
    return null
  }
}

function pidVivo(pid) {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

function senalProceso(pid, senal, grupo = true) {
  if (grupo && process.platform !== 'win32') {
    try {
      process.kill(-pid, senal)
      return true
    } catch {
      // El proceso no es líder de grupo; probar con el PID directo.
    }
  }
  try {
    process.kill(pid, senal)
    return true
  } catch {
    return false
  }
}

function parsearPropiedades(texto) {
  const props = {}
  for (const linea of String(texto || '').split(/\r?\n/)) {
    const i = linea.indexOf('=')
    if (i > 0) props[linea.slice(0, i)] = linea.slice(i + 1)
  }
  return props
}

function escaparRegex(texto) {
  return String(texto).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function fechaCompacta() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(
    d.getHours()
  )}${p(d.getMinutes())}${p(d.getSeconds())}`
}

// ---------------------------------------------------------------------------
// Backend systemd (Linux)
// ---------------------------------------------------------------------------

function crearBackendSystemd() {
  const dirSystemd = path.join(
    process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'),
    'systemd',
    'user'
  )
  const rutaUnidad = path.join(dirSystemd, SERVICIO_SYSTEMD)
  const dirDropin = `${rutaUnidad}.d`

  const systemctl = (...args) =>
    ejecutar('systemctl', ['--user', ...args], { timeout: 20000 })

  function instalar({ autoArranque = true } = {}) {
    try {
      fs.mkdirSync(dirSystemd, { recursive: true })
      fs.mkdirSync(RUTAS.logsDir, { recursive: true })
      escribirArchivo(rutaUnidad, generarUnidadSystemd({ log: RUTAS.log }), 0o644)
      systemctl('daemon-reload')
      const r = systemctl(autoArranque ? 'enable' : 'disable', SERVICIO_SYSTEMD)
      return {
        ok: r.ok,
        error: r.ok ? '' : r.stderr || r.stdout || 'systemctl enable/disable falló'
      }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }

  function desinstalar() {
    systemctl('stop', SERVICIO_SYSTEMD)
    systemctl('disable', SERVICIO_SYSTEMD)
    try {
      fs.rmSync(rutaUnidad, { force: true })
    } catch {
      // Ya no existía.
    }
    systemctl('daemon-reload')
    systemctl('reset-failed', SERVICIO_SYSTEMD)
    return { ok: true }
  }

  function estado() {
    const r = systemctl(
      'show',
      SERVICIO_SYSTEMD,
      '--property=LoadState,ActiveState,SubState,MainPID,ExecMainStartTimestamp,UnitFileState',
      '--no-pager'
    )
    const props = parsearPropiedades(r.stdout)
    const hab = systemctl('is-enabled', SERVICIO_SYSTEMD)
    const habilitado = (hab.stdout || props.UnitFileState || 'desconocido')
      .split(/\r?\n/)[0]
      .trim()
    let lingering = null
    if (buscarEnPath('loginctl')) {
      try {
        const usuario = os.userInfo().username
        const l = ejecutar(
          'loginctl',
          ['show-user', usuario, '-p', 'Linger', '--value'],
          { timeout: 5000 }
        )
        if (l.ok) lingering = l.stdout.trim() === 'yes'
      } catch {
        // Sin loginctl disponible.
      }
    }
    return {
      gestor: 'systemd',
      instalado:
        fs.existsSync(rutaUnidad) ||
        (props.LoadState && props.LoadState !== 'not-found'),
      activo: props.ActiveState === 'active',
      estado: props.ActiveState || 'desconocido',
      subestado: props.SubState || '',
      pid:
        props.MainPID && props.MainPID !== '0'
          ? Number.parseInt(props.MainPID, 10)
          : null,
      desde: props.ExecMainStartTimestamp || null,
      habilitado,
      lingering
    }
  }

  function iniciar() {
    const r = systemctl('start', SERVICIO_SYSTEMD)
    return { ok: r.ok, error: r.ok ? '' : r.stderr || r.stdout || 'systemctl start falló' }
  }

  function detener() {
    const r = systemctl('stop', SERVICIO_SYSTEMD)
    return { ok: r.ok, error: r.ok ? '' : r.stderr || r.stdout || 'systemctl stop falló' }
  }

  function reiniciar() {
    const r = systemctl('restart', SERVICIO_SYSTEMD)
    return { ok: r.ok, error: r.ok ? '' : r.stderr || r.stdout || 'systemctl restart falló' }
  }

  function habilitarAutoarranque(activar) {
    const r = systemctl(activar ? 'enable' : 'disable', SERVICIO_SYSTEMD)
    return { ok: r.ok, error: r.ok ? '' : r.stderr || r.stdout || 'systemctl falló' }
  }

  function migrarDropins() {
    const mensajes = []
    if (!fs.existsSync(dirDropin)) return mensajes
    for (const nombre of fs.readdirSync(dirDropin)) {
      if (!nombre.endsWith('.conf')) continue
      const ruta = path.join(dirDropin, nombre)
      let contenido = ''
      try {
        contenido = fs.readFileSync(ruta, 'utf8')
      } catch {
        continue
      }
      if (!/\b(OLLAMA_URL|OLLAMA_MODEL)\b/.test(contenido)) continue
      const utiles = contenido
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => l && !l.startsWith('#') && !l.startsWith(';'))
      const soloEntorno = utiles.every(
        l => l === '[Service]' || l.startsWith('Environment')
      )
      if (soloEntorno) {
        const respaldo = `${ruta}.bak-${fechaCompacta()}`
        try {
          fs.renameSync(ruta, respaldo)
          mensajes.push({
            tipo: 'info',
            texto: `Drop-in antiguo "${nombre}" apartado como "${path.basename(
              respaldo
            )}" (la IA ahora se detecta automáticamente).`
          })
        } catch (err) {
          mensajes.push({
            tipo: 'aviso',
            texto: `No pude apartar ${ruta}: ${err.message}`
          })
        }
      } else {
        mensajes.push({
          tipo: 'aviso',
          texto: `Revisa ${ruta}: fija OLLAMA_URL/OLLAMA_MODEL y puede interferir con la detección automática.`
        })
      }
    }
    return mensajes
  }

  return {
    id: 'systemd',
    nombre: 'systemd (usuario)',
    rutaUnidad,
    instalar,
    desinstalar,
    estado,
    iniciar,
    detener,
    reiniciar,
    habilitarAutoarranque,
    migrarDropins
  }
}

// ---------------------------------------------------------------------------
// Backend launchd (macOS)
// ---------------------------------------------------------------------------

function crearBackendLaunchd() {
  const home = os.homedir()
  const dirAgents = path.join(home, 'Library', 'LaunchAgents')
  const rutaPlist = path.join(dirAgents, `${ETIQUETA_LAUNCHD}.plist`)
  const uid =
    typeof process.getuid === 'function'
      ? process.getuid()
      : ejecutar('id', ['-u'], { timeout: 5000 }).stdout.trim()
  const dominio = `gui/${uid}`
  const objetivo = `${dominio}/${ETIQUETA_LAUNCHD}`

  const launchctl = (...args) =>
    ejecutar('launchctl', args, { timeout: 15000 })

  function estaDeshabilitado() {
    const r = launchctl('print-disabled', dominio)
    if (!r.ok) return false
    return new RegExp(`"${escaparRegex(ETIQUETA_LAUNCHD)}"\\s*=>\\s*disabled`).test(
      r.stdout
    )
  }

  function instalar({ autoArranque = true } = {}) {
    try {
      fs.mkdirSync(dirAgents, { recursive: true })
      fs.mkdirSync(RUTAS.logsDir, { recursive: true })
      escribirArchivo(
        rutaPlist,
        generarPlistLaunchd({ log: RUTAS.log }),
        0o644
      )
      launchctl('bootout', objetivo)
      launchctl('bootout', dominio, rutaPlist)
      const r = launchctl(autoArranque ? 'enable' : 'disable', objetivo)
      return {
        ok: true,
        aviso: r.ok ? '' : r.stderr || r.stdout
      }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }

  function desinstalar() {
    launchctl('bootout', objetivo)
    launchctl('bootout', dominio, rutaPlist)
    try {
      fs.rmSync(rutaPlist, { force: true })
    } catch {
      // Ya no existía.
    }
    return { ok: true }
  }

  function estaCargado() {
    const r = launchctl('print', objetivo)
    return { cargado: r.ok, salida: r.stdout }
  }

  function estado() {
    const { cargado, salida } = estaCargado()
    const mEstado = salida.match(/^\s*state\s*=\s*(\S+)/m)
    const mPid = salida.match(/^\s*pid\s*=\s*(\d+)/m)
    const activo =
      cargado && (mEstado ? mEstado[1] === 'running' : Boolean(mPid))
    return {
      gestor: 'launchd',
      instalado: fs.existsSync(rutaPlist),
      activo,
      estado: activo ? 'active' : cargado ? mEstado?.[1] || 'loaded' : 'inactive',
      subestado: cargado ? 'loaded' : '',
      pid: activo && mPid ? Number.parseInt(mPid[1], 10) : null,
      desde: null,
      habilitado: fs.existsSync(rutaPlist) ? !estaDeshabilitado() : 'desconocido',
      lingering: null
    }
  }

  function iniciar() {
    if (!fs.existsSync(rutaPlist)) {
      return { ok: false, error: 'El servicio no está instalado.' }
    }
    const { cargado } = estaCargado()
    if (cargado) {
      launchctl('kickstart', objetivo)
      return { ok: true }
    }
    let r = launchctl('bootstrap', dominio, rutaPlist)
    if (!r.ok) r = launchctl('load', ['-w', rutaPlist])
    if (!r.ok) {
      return { ok: false, error: r.stderr || r.stdout || 'launchctl bootstrap falló' }
    }
    launchctl('kickstart', objetivo)
    return { ok: true }
  }

  function detener() {
    const { cargado } = estaCargado()
    if (!cargado) return { ok: true }
    let r = launchctl('bootout', objetivo)
    if (!r.ok) r = launchctl('unload', ['-w', rutaPlist])
    if (!r.ok && /Could not find|No such process/i.test(r.stderr || r.stdout)) {
      return { ok: true }
    }
    return { ok: r.ok, error: r.ok ? '' : r.stderr || r.stdout || 'launchctl bootout falló' }
  }

  function reiniciar() {
    const { cargado } = estaCargado()
    if (!cargado) return iniciar()
    const r = launchctl('kickstart', ['-k', objetivo])
    if (r.ok) return { ok: true }
    const d = detener()
    if (!d.ok) return d
    return iniciar()
  }

  function habilitarAutoarranque(activar) {
    const r = launchctl(activar ? 'enable' : 'disable', objetivo)
    return { ok: r.ok, error: r.ok ? '' : r.stderr || r.stdout || 'launchctl falló' }
  }

  return {
    id: 'launchd',
    nombre: 'launchd (LaunchAgent)',
    rutaUnidad: rutaPlist,
    instalar,
    desinstalar,
    estado,
    iniciar,
    detener,
    reiniciar,
    habilitarAutoarranque
  }
}

// ---------------------------------------------------------------------------
// Backend de proceso desacoplado (Windows y respaldo sin gestor de servicios)
// ---------------------------------------------------------------------------

function crearBackendProceso({
  id = 'detached',
  nombre = 'proceso en segundo plano',
  rutaAutoarranque = '',
  generarAutoarranque = null
} = {}) {
  function estado() {
    const pid = leerPid()
    const activo = pid ? pidVivo(pid) : false
    let desde = null
    if (activo) {
      try {
        desde = fs.statSync(RUTAS.pid).mtime.toISOString()
      } catch {
        // Sin fecha.
      }
    }
    return {
      gestor: id,
      instalado: fs.existsSync(RUTA_CONFIG) || activo,
      activo,
      estado: activo ? 'active' : 'inactive',
      subestado: activo ? 'running' : 'dead',
      pid: activo ? pid : null,
      desde,
      habilitado: rutaAutoarranque ? fs.existsSync(rutaAutoarranque) : null,
      lingering: null
    }
  }

  function escribirAutoarranque() {
    if (!rutaAutoarranque || !generarAutoarranque) return false
    escribirArchivo(rutaAutoarranque, generarAutoarranque())
    return true
  }

  function quitarAutoarranque() {
    if (!rutaAutoarranque) return
    try {
      fs.rmSync(rutaAutoarranque, { force: true })
    } catch {
      // Nada que borrar.
    }
  }

  function instalar({ autoArranque = true } = {}) {
    try {
      fs.mkdirSync(RUTAS.base, { recursive: true })
      fs.mkdirSync(RUTAS.logsDir, { recursive: true })
      if (autoArranque) {
        if (!escribirAutoarranque()) {
          return {
            ok: false,
            error: 'El autoarranque no está disponible en este modo.'
          }
        }
      } else {
        quitarAutoarranque()
      }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }

  function desinstalar() {
    detener()
    quitarAutoarranque()
    try {
      fs.rmSync(RUTAS.pid, { force: true })
    } catch {
      // Sin PID.
    }
    return { ok: true }
  }

  function iniciar() {
    const actual = estado()
    if (actual.activo) return { ok: true, pid: actual.pid, yaActivo: true }
    try {
      fs.mkdirSync(RUTAS.base, { recursive: true })
      fs.mkdirSync(RUTAS.logsDir, { recursive: true })
      const logFd = fs.openSync(RUTAS.log, 'a')
      let hijo
      try {
        hijo = spawn(process.execPath, [RUTA_AGENTE], {
          cwd: DIR_PROYECTO,
          detached: true,
          windowsHide: true,
          stdio: ['ignore', logFd, logFd],
          env: { ...process.env, AGENTE_CONFIG: RUTA_CONFIG }
        })
      } finally {
        try {
          fs.closeSync(logFd)
        } catch {
          // Nada que hacer.
        }
      }
      let errorSpawn = null
      hijo.on('error', err => {
        errorSpawn = err
      })
      hijo.unref()
      fs.writeFileSync(RUTAS.pid, String(hijo.pid))
      dormirSync(400)
      if (errorSpawn) {
        try {
          fs.rmSync(RUTAS.pid, { force: true })
        } catch {
          // Nada que hacer.
        }
        return { ok: false, error: errorSpawn.message }
      }
      if (!pidVivo(hijo.pid)) {
        try {
          fs.rmSync(RUTAS.pid, { force: true })
        } catch {
          // Nada que hacer.
        }
        return {
          ok: false,
          error: `El agente terminó al arrancar. Revisa el log: ${RUTAS.log}`
        }
      }
      return { ok: true, pid: hijo.pid }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }

  function detener() {
    const pid = leerPid()
    if (!pid || !pidVivo(pid)) {
      try {
        fs.rmSync(RUTAS.pid, { force: true })
      } catch {
        // Sin PID.
      }
      return { ok: true, yaApagado: true }
    }
    if (process.platform === 'win32') {
      ejecutar('taskkill', ['/PID', String(pid), '/T', '/F'], { timeout: 15000 })
    } else {
      senalProceso(pid, 'SIGTERM')
      for (let i = 0; i < 45 && pidVivo(pid); i++) dormirSync(150)
      if (pidVivo(pid)) {
        senalProceso(pid, 'SIGKILL')
        dormirSync(300)
      }
    }
    try {
      fs.rmSync(RUTAS.pid, { force: true })
    } catch {
      // Sin PID.
    }
    return { ok: true }
  }

  function reiniciar() {
    detener()
    return iniciar()
  }

  function habilitarAutoarranque(activar) {
    if (!rutaAutoarranque) {
      return {
        ok: false,
        error: 'El autoarranque no está disponible en este modo.'
      }
    }
    try {
      if (activar) {
        escribirAutoarranque()
      } else {
        quitarAutoarranque()
      }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }

  return {
    id,
    nombre,
    rutaAutoarranque,
    instalar,
    desinstalar,
    estado,
    iniciar,
    detener,
    reiniciar,
    habilitarAutoarranque
  }
}

function crearBackendWindows() {
  const appData =
    process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
  const rutaAutoarranque = path.join(
    appData,
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    'Startup',
    NOMBRE_AUTOSTART_WINDOWS
  )
  return crearBackendProceso({
    id: 'windows',
    nombre: 'proceso en segundo plano (autoarranque de Windows)',
    rutaAutoarranque,
    generarAutoarranque: () => generarVbsWindows({ config: RUTA_CONFIG })
  })
}

function crearBackendLinuxDetached() {
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')
  const rutaAutoarranque = path.join(base, 'autostart', NOMBRE_AUTOSTART_LINUX)
  return crearBackendProceso({
    id: 'detached',
    nombre: 'proceso en segundo plano (autoarranque XDG)',
    rutaAutoarranque,
    generarAutoarranque: () => generarDesktopAutostart({ config: RUTA_CONFIG })
  })
}

function crearBackendDarwinDetached() {
  return crearBackendProceso({
    id: 'detached',
    nombre: 'proceso en segundo plano',
    rutaAutoarranque: '',
    generarAutoarranque: null
  })
}

// ---------------------------------------------------------------------------
// Selección del backend
// ---------------------------------------------------------------------------

let backendCache = null

function detectarBackend({
  platform = process.platform,
  env = process.env,
  ejecutarFn = ejecutar,
  buscarFn = buscarEnPath
} = {}) {
  const forzado = String(env.AGENTE_GESTOR_SERVICIO || '').trim().toLowerCase()
  if (forzado === 'detached' || forzado === 'proceso') {
    if (platform === 'win32') return crearBackendWindows()
    if (platform === 'darwin') return crearBackendDarwinDetached()
    return crearBackendLinuxDetached()
  }
  if (platform === 'win32') return crearBackendWindows()
  if (platform === 'darwin') {
    if (forzado === 'launchd' || buscarFn('launchctl')) return crearBackendLaunchd()
    return crearBackendDarwinDetached()
  }
  if (platform === 'linux') {
    if (forzado === 'systemd') return crearBackendSystemd()
    if (forzado && forzado !== 'systemd') return crearBackendLinuxDetached()
    if (buscarFn('systemctl')) {
      const prueba = ejecutarFn('systemctl', ['--user', 'show-environment'], {
        timeout: 5000
      })
      if (prueba.ok) return crearBackendSystemd()
    }
    return crearBackendLinuxDetached()
  }
  return crearBackendProceso({
    id: 'detached',
    nombre: 'proceso en segundo plano'
  })
}

function obtenerBackend() {
  if (!backendCache) backendCache = detectarBackend()
  return backendCache
}

function reiniciarCacheBackend() {
  backendCache = null
}

module.exports = {
  SERVICIO_SYSTEMD,
  ETIQUETA_LAUNCHD,
  generarUnidadSystemd,
  generarPlistLaunchd,
  generarVbsWindows,
  generarDesktopAutostart,
  argumentoSystemd,
  escaparSystemd,
  escaparXml,
  obtenerBackend,
  detectarBackend,
  reiniciarCacheBackend,
  fechaCompacta
}

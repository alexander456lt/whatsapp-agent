'use strict'

// Configuración, rutas y utilidades compartidas entre el agente y el CLI.
// Compatible con Linux, macOS y Windows (sin dependencias externas).

const fs = require('fs')
const os = require('os')
const path = require('path')

const DIR_PROYECTO = __dirname

const CONFIG_POR_DEFECTO = {
  provider: 'auto',
  model: '',
  url: '',
  apiKey: '',
  browserPath: '',
  fallback: true,
  timeoutMs: 60000,
  providers: {}
}

function esDirectorioEscribible(dir) {
  if (!dir) return false
  try {
    if (!fs.statSync(dir).isDirectory()) return false
    fs.accessSync(dir, fs.constants.W_OK)
    return true
  } catch {
    return false
  }
}

function resolverDirConfig(
  env = process.env,
  platform = process.platform,
  home = os.homedir()
) {
  if (env.AGENTE_CONFIG_DIR) return path.resolve(env.AGENTE_CONFIG_DIR)
  if (platform === 'win32') {
    const base = env.APPDATA || path.join(home, 'AppData', 'Roaming')
    return path.join(base, 'agente-whatsapp')
  }
  const base = env.XDG_CONFIG_HOME || path.join(home, '.config')
  return path.join(base, 'agente-whatsapp')
}

function sufijoSocket() {
  try {
    const usuario = os.userInfo().username
    if (usuario) return usuario.replace(/[^a-zA-Z0-9_.-]/g, '_')
  } catch {
    // Sin usuario disponible.
  }
  if (typeof process.getuid === 'function') return String(process.getuid())
  return 'user'
}

function rutaSocketTerminal(env = process.env, platform = process.platform) {
  if (env.AGENTE_SOCKET) return env.AGENTE_SOCKET
  // Ruta estable e independiente de TMPDIR: el servicio del sistema y la
  // terminal deben calcular exactamente el mismo socket aunque cambien su
  // entorno (por ejemplo, systemd no hereda TMPDIR de la sesión).
  const nombre = `agente-whatsapp-${sufijoSocket()}`
  if (platform === 'win32') return `\\\\.\\pipe\\${nombre}`
  return `/tmp/${nombre}.sock`
}

// Los datos de ejecución (sesión de WhatsApp, tareas, QR, logs, pid) viven en
// una carpeta de datos del usuario. Si el proyecto ya tenía datos locales
// (instalaciones antiguas), se siguen usando para no perder la sesión.
function resolverDatos({
  proyecto = DIR_PROYECTO,
  configDir = resolverDirConfig(),
  env = process.env,
  existe = fs.existsSync,
  platform = process.platform
} = {}) {
  let base
  if (env.AGENTE_DATA_DIR) {
    base = path.resolve(env.AGENTE_DATA_DIR)
  } else if (
    existe(path.join(proyecto, '.wwebjs_auth')) ||
    existe(path.join(proyecto, 'tareas.json'))
  ) {
    base = proyecto
  } else {
    base = path.join(configDir, 'datos')
  }

  const logsDir = path.join(base, 'logs')
  const resolver = (valor, porDefecto) =>
    valor ? path.resolve(valor) : porDefecto

  return {
    base,
    logsDir,
    auth: resolver(env.AGENTE_AUTH_DIR, path.join(base, '.wwebjs_auth')),
    cache: resolver(env.AGENTE_CACHE_DIR, path.join(base, '.wwebjs_cache')),
    tareas: resolver(env.TAREAS_FILE, path.join(base, 'tareas.json')),
    qrTxt: resolver(env.QR_FILE, path.join(base, 'whatsapp_qr.txt')),
    qrPng: resolver(env.QR_IMAGE, path.join(base, 'whatsapp_qr.png')),
    log: resolver(env.AGENTE_LOG, path.join(logsDir, 'agente_whatsapp.log')),
    pid: resolver(env.AGENTE_PID_FILE, path.join(base, 'agente.pid')),
    socket: rutaSocketTerminal(env, platform)
  }
}

const DIR_CONFIG = resolverDirConfig()
const RUTA_CONFIG = process.env.AGENTE_CONFIG
  ? path.resolve(process.env.AGENTE_CONFIG)
  : path.join(DIR_CONFIG, 'config.json')

const DATOS = resolverDatos({ configDir: DIR_CONFIG })

const RUTAS = {
  proyecto: DIR_PROYECTO,
  dirConfig: DIR_CONFIG,
  config: RUTA_CONFIG,
  ...DATOS
}

function normalizarConfig(datos) {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    return { ...CONFIG_POR_DEFECTO, providers: {} }
  }
  return {
    ...CONFIG_POR_DEFECTO,
    ...datos,
    providers:
      datos.providers &&
      typeof datos.providers === 'object' &&
      !Array.isArray(datos.providers)
        ? datos.providers
        : {}
  }
}

function cargarConfig() {
  try {
    const datos = JSON.parse(fs.readFileSync(RUTA_CONFIG, 'utf8'))
    return normalizarConfig(datos)
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(`No se pudo leer ${RUTA_CONFIG}: ${err.message}`)
    }
    return { ...CONFIG_POR_DEFECTO, providers: {} }
  }
}

function guardarConfig(config) {
  const dir = path.dirname(RUTA_CONFIG)
  fs.mkdirSync(dir, { recursive: true })
  const datos = normalizarConfig(config)
  const temporal = `${RUTA_CONFIG}.tmp-${process.pid}`
  fs.writeFileSync(temporal, JSON.stringify(datos, null, 2) + '\n', {
    mode: 0o600
  })
  try {
    fs.chmodSync(temporal, 0o600)
  } catch {
    // En Windows o sistemas sin permisos POSIX no es crítico.
  }
  try {
    fs.renameSync(temporal, RUTA_CONFIG)
  } catch (err) {
    // En algunos Windows rename no sobrescribe; borrar y reintentar.
    try {
      fs.rmSync(RUTA_CONFIG, { force: true })
      fs.renameSync(temporal, RUTA_CONFIG)
    } catch {
      try {
        fs.rmSync(temporal, { force: true })
      } catch {
        // Nada más que hacer.
      }
      throw err
    }
  }
  return datos
}

function existeEjecutable(ruta) {
  if (!ruta) return false
  try {
    const stats = fs.statSync(ruta)
    if (!stats.isFile()) return false
    fs.accessSync(ruta, process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}

function nombresEjecutable(
  nombre,
  platform = process.platform,
  env = process.env
) {
  if (platform !== 'win32') return [nombre]
  if (path.extname(nombre)) return [nombre]
  const extensiones = (env.PATHEXT || '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .map(ext => ext.trim().toLowerCase())
    .filter(Boolean)
  return [...new Set([...extensiones.map(ext => nombre + ext), nombre])]
}

function buscarEnPath(nombre, { env = process.env, platform = process.platform } = {}) {
  if (!nombre) return ''
  if (path.isAbsolute(nombre) || nombre.includes('/') || nombre.includes('\\')) {
    return existeEjecutable(nombre) ? nombre : ''
  }
  const pathEnv = env.PATH || env.Path || ''
  const dirs = pathEnv.split(path.delimiter).filter(Boolean)
  const nombres = nombresEjecutable(nombre, platform, env)
  for (const dir of dirs) {
    for (const candidato of nombres) {
      const completo = path.join(dir, candidato)
      if (existeEjecutable(completo)) return completo
    }
  }
  return ''
}

function candidatosNavegador(
  config = {},
  { env = process.env, platform = process.platform, home = os.homedir() } = {}
) {
  const candidatos = [env.CHROME_PATH, config.browserPath]
  const rutaConfig = config.browserPath

  if (platform === 'win32') {
    const raices = [
      env.PROGRAMFILES,
      env['PROGRAMFILES(X86)'],
      env.LOCALAPPDATA,
      path.join(home, 'AppData', 'Local')
    ].filter(Boolean)
    for (const raiz of [...new Set(raices)]) {
      candidatos.push(
        path.join(raiz, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(raiz, 'Chromium', 'Application', 'chrome.exe'),
        path.join(raiz, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
        path.join(raiz, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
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
      candidatos.push(path.join('/Applications', app))
      candidatos.push(path.join(home, 'Applications', app))
    }
  } else {
    candidatos.push(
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
      path.join(home, '.local', 'bin', 'chromium')
    )
  }

  for (const nombre of [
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
    const encontrado = buscarEnPath(nombre, { env, platform })
    if (encontrado) candidatos.push(encontrado)
  }

  const limpios = [
    ...new Set(
      candidatos
        .filter(c => typeof c === 'string' && c.trim())
        .map(c => c.trim())
    )
  ]
  // La ruta configurada explícitamente va primero.
  if (rutaConfig) {
    const i = limpios.indexOf(rutaConfig)
    if (i > 0) {
      limpios.splice(i, 1)
      limpios.unshift(rutaConfig)
    }
  }
  return limpios
}

function detectarNavegador(config = cargarConfig(), opciones = {}) {
  for (const ruta of candidatosNavegador(config, opciones)) {
    if (existeEjecutable(ruta)) return ruta
  }
  return ''
}

module.exports = {
  DIR_PROYECTO,
  DIR_CONFIG,
  RUTA_CONFIG,
  DATOS,
  RUTAS,
  CONFIG_POR_DEFECTO,
  esDirectorioEscribible,
  resolverDirConfig,
  resolverDatos,
  rutaSocketTerminal,
  normalizarConfig,
  cargarConfig,
  guardarConfig,
  detectarNavegador,
  candidatosNavegador,
  existeEjecutable,
  buscarEnPath,
  nombresEjecutable
}

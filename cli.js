#!/usr/bin/env node
'use strict'

// CLI de gestión del Agente de WhatsApp (Linux, macOS y Windows).
// Comandos principales:
//   install, uninstall, on, off, restart, status, logs, qr, reset, terminal
//   ai, config, tasks, autostart, doctor, completions, version, help

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn, spawnSync } = require('child_process')
const readline = require('readline')

const {
  DIR_PROYECTO,
  DIR_CONFIG,
  RUTA_CONFIG,
  RUTAS,
  CONFIG_POR_DEFECTO,
  cargarConfig,
  guardarConfig,
  detectarNavegador,
  esDirectorioEscribible,
  existeEjecutable,
  buscarEnPath
} = require('./config')
const {
  PROVEEDORES_LOCALES_OPENAI,
  PROVEEDORES_NUBE,
  normalizarNombreProveedor,
  detectarProveedores,
  crearClienteIA
} = require('./ia')
const { obtenerBackend, fechaCompacta } = require('./servicio')
const { ejecutar, esperar } = require('./util')

const DIR_LOGS = RUTAS.logsDir
const RUTA_LOG = RUTAS.log
const RUTA_QR_TXT = RUTAS.qrTxt
const RUTA_QR_PNG = RUTAS.qrPng
const RUTA_TAREAS = RUTAS.tareas
const RUTA_AUTH = RUTAS.auth
const RUTA_SOCKET = RUTAS.socket
const RUTA_PID = RUTAS.pid

// ---------------------------------------------------------------------------
// Salida con color y helpers generales
// ---------------------------------------------------------------------------

function usarColor() {
  return (
    Boolean(process.stdout.isTTY) &&
    !process.env.NO_COLOR &&
    process.env.TERM !== 'dumb'
  )
}

const pintar = (codigo, texto) =>
  usarColor() ? `\x1b[${codigo}m${texto}\x1b[0m` : String(texto)
const rojo = texto => pintar('31', texto)
const verde = texto => pintar('32', texto)
const amarillo = texto => pintar('33', texto)
const azul = texto => pintar('36', texto)
const gris = texto => pintar('90', texto)
const negrita = texto => pintar('1', texto)

function versionPaquete() {
  try {
    return require('./package.json').version || '0.0.0'
  } catch {
    return '0.0.0'
  }
}

function preguntar(texto) {
  if (!process.stdin.isTTY) return Promise.resolve('')
  return new Promise(resolve => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    })
    rl.question(texto, respuesta => {
      rl.close()
      resolve(String(respuesta || '').trim())
    })
  })
}

function normalizarArgumentos(argv) {
  const posicionales = []
  const opciones = {}
  const conValor = new Set([
    'provider',
    'proveedor',
    'model',
    'modelo',
    'url',
    'api-key',
    'apikey',
    'browser',
    'navegador',
    'lines',
    'lineas',
    'n',
    'key',
    'clave'
  ])
  const alias = {
    y: 'yes',
    f: 'follow',
    h: 'help',
    v: 'version',
    n: 'lines',
    purge: 'purge'
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('-') || arg === '-') {
      posicionales.push(arg)
      continue
    }
    if (arg === '--') {
      posicionales.push(...argv.slice(i + 1))
      break
    }
    let nombre = arg.replace(/^-+/, '')
    let valor = true
    const eq = nombre.indexOf('=')
    if (eq >= 0) {
      valor = nombre.slice(eq + 1)
      nombre = nombre.slice(0, eq)
    } else if (conValor.has(nombre)) {
      valor = argv[++i]
      if (valor === undefined) valor = ''
    }
    if (alias[nombre]) nombre = alias[nombre]
    if (nombre === 'apikey') nombre = 'api-key'
    if (nombre === 'modelo') nombre = 'model'
    if (nombre === 'proveedor') nombre = 'provider'
    if (nombre === 'navegador') nombre = 'browser'
    if (nombre === 'lineas') nombre = 'lines'
    if (nombre === 'clave') nombre = 'key'
    opciones[nombre] = valor
  }
  return { comando: posicionales[0] || '', resto: posicionales.slice(1), opciones }
}

function configConFlags(configOriginal, opciones) {
  const config = {
    ...configOriginal,
    providers: { ...(configOriginal.providers || {}) }
  }
  const proveedorFlag = opciones.provider
    ? normalizarNombreProveedor(opciones.provider)
    : ''
  if (proveedorFlag) config.provider = proveedorFlag
  if (opciones.model) config.model = opciones.model
  if (opciones.url) config.url = opciones.url
  if (opciones['api-key']) config.apiKey = opciones['api-key']
  if (opciones.browser) config.browserPath = opciones.browser

  const id =
    proveedorFlag && proveedorFlag !== 'auto'
      ? proveedorFlag
      : config.provider && config.provider !== 'auto'
        ? normalizarNombreProveedor(config.provider)
        : ''
  if (id) {
    config.providers[id] = { ...(config.providers[id] || {}) }
    if (opciones.model) config.providers[id].model = opciones.model
    if (opciones.url) config.providers[id].url = opciones.url
    if (opciones['api-key']) config.providers[id].apiKey = opciones['api-key']
  }
  return config
}

function opcionesDeteccion(opciones) {
  return {
    proveedor: opciones.provider
      ? normalizarNombreProveedor(opciones.provider)
      : undefined,
    modelo: opciones.model || undefined
  }
}

async function detectarConFlags(config, opciones) {
  const flags = configConFlags(config, opciones)
  const { candidatos } = await detectarProveedores(flags, opcionesDeteccion(opciones))
  return candidatos
}

function escribirAtomico(ruta, contenido, modo) {
  fs.mkdirSync(path.dirname(ruta), { recursive: true })
  const temporal = `${ruta}.tmp-${process.pid}`
  fs.writeFileSync(temporal, contenido, modo ? { mode: modo } : undefined)
  if (modo) {
    try {
      fs.chmodSync(temporal, modo)
    } catch {
      // Windows o sistema sin permisos POSIX.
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
        // Nada que hacer.
      }
      throw err
    }
  }
}

function comillasShell(texto) {
  return `'${String(texto).replace(/'/g, `'\\''`)}'`
}

function rutaLauncher() {
  if (process.platform === 'win32') {
    const base =
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
    return path.join(
      base,
      'Programs',
      'agente-whatsapp',
      'agente-whatsapp.cmd'
    )
  }
  const base =
    process.env.XDG_BIN_HOME || path.join(os.homedir(), '.local', 'bin')
  return path.join(base, 'agente-whatsapp')
}

function instalarLauncher() {
  const ruta = rutaLauncher()
  const cli = path.join(DIR_PROYECTO, 'cli.js')
  if (process.platform === 'win32') {
    const contenido = `@echo off\r\n"${process.execPath}" "${cli}" %*\r\n`
    escribirAtomico(ruta, contenido)
  } else {
    const contenido = `#!/bin/sh\nexec ${comillasShell(process.execPath)} ${comillasShell(cli)} "$@"\n`
    escribirAtomico(ruta, contenido, 0o755)
  }
  return ruta
}

function eliminarLauncher() {
  const ruta = rutaLauncher()
  if (!fs.existsSync(ruta)) return false
  try {
    fs.rmSync(ruta, { force: true })
    return true
  } catch {
    return false
  }
}

function limpiarSocketArchivo() {
  if (process.platform === 'win32') return
  if (path.isAbsolute(RUTA_SOCKET)) {
    try {
      fs.rmSync(RUTA_SOCKET, { force: true })
    } catch {
      // Sin socket.
    }
  }
}

function fechaLegible(valor) {
  if (!valor) return ''
  try {
    const d = new Date(valor)
    if (Number.isNaN(d.getTime())) return String(valor)
    return d.toLocaleString('es-CO')
  } catch {
    return String(valor)
  }
}

function leerUltimasLineas(cantidad, ruta = RUTA_LOG) {
  let fd
  try {
    fd = fs.openSync(ruta, 'r')
    const { size } = fs.fstatSync(fd)
    if (!size) return []
    const maxBytes = 4 * 1024 * 1024
    let bloque = 64 * 1024
    let contenido = ''
    while (true) {
      const leer = Math.min(bloque, size)
      const buffer = Buffer.alloc(leer)
      fs.readSync(fd, buffer, 0, leer, size - leer)
      contenido = buffer.toString('utf8') + contenido
      const lineas = contenido.split(/\r?\n/)
      if (
        lineas.length - 1 >= cantidad ||
        leer >= size ||
        contenido.length >= maxBytes
      ) {
        break
      }
      bloque *= 2
    }
    const lineas = contenido.split(/\r?\n/)
    if (lineas.length && lineas[lineas.length - 1] === '') lineas.pop()
    return lineas.slice(-cantidad)
  } catch {
    return []
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch {
        // Nada que hacer.
      }
    }
  }
}

function enPath(dir) {
  const pathEnv = process.env.PATH || process.env.Path || ''
  const objetivo = path.resolve(dir)
  return pathEnv
    .split(path.delimiter)
    .filter(Boolean)
    .some(d => path.resolve(d) === objetivo)
}

// ---------------------------------------------------------------------------
// Navegador e instalación de herramientas del sistema
// ---------------------------------------------------------------------------

function planPaqueteNavegador() {
  if (process.platform === 'win32') {
    const winget = buscarEnPath('winget')
    if (!winget) return null
    return {
      mostrar:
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
    const brew = buscarEnPath('brew')
    if (!brew) return null
    return {
      mostrar: 'brew install --cask chromium',
      cmd: brew,
      args: ['install', '--cask', 'chromium']
    }
  }

  const esRoot = typeof process.getuid === 'function' && process.getuid() === 0
  const sudo = esRoot ? '' : buscarEnPath('sudo')
  if (!esRoot && !sudo) return null
  const prefijo = sudo ? [sudo] : []
  const gestores = [
    {
      bin: 'pacman',
      args: ['-S', '--needed', '--noconfirm', 'chromium'],
      mostrar: 'pacman -S --needed --noconfirm chromium'
    },
    {
      bin: 'apt-get',
      args: ['install', '-y', 'chromium'],
      mostrar: 'apt-get install -y chromium'
    },
    {
      bin: 'dnf',
      args: ['install', '-y', 'chromium'],
      mostrar: 'dnf install -y chromium'
    },
    {
      bin: 'zypper',
      args: ['--non-interactive', 'install', 'chromium'],
      mostrar: 'zypper --non-interactive install chromium'
    },
    {
      bin: 'apk',
      args: ['add', 'chromium'],
      mostrar: 'apk add chromium'
    }
  ]
  for (const gestor of gestores) {
    const ruta = buscarEnPath(gestor.bin)
    if (!ruta) continue
    return {
      mostrar: `${sudo ? 'sudo ' : ''}${gestor.mostrar}`,
      cmd: ruta,
      args: [...prefijo, ...gestor.args]
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// ollama: estado, arranque e instalación
// ---------------------------------------------------------------------------

async function estadoOllamaLocal(url = 'http://127.0.0.1:11434') {
  const control = new AbortController()
  const temporizador = setTimeout(() => control.abort(), 1500)
  try {
    const res = await fetch(`${url}/api/tags`, { signal: control.signal })
    if (!res.ok) return { activo: false, modelos: [] }
    const data = await res.json().catch(() => ({}))
    const modelos = Array.isArray(data.models)
      ? data.models.map(m => m.name || m.model).filter(Boolean)
      : []
    return { activo: true, modelos }
  } catch {
    return { activo: false, modelos: [] }
  } finally {
    clearTimeout(temporizador)
  }
}

function iniciarOllamaDesacoplado() {
  const ollama = buscarEnPath('ollama')
  if (!ollama) return false
  try {
    const hijo = spawn(ollama, ['serve'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    })
    hijo.unref()
    return true
  } catch {
    return false
  }
}

async function arrancarOllama(interactivo) {
  if (process.platform === 'linux') {
    if (buscarEnPath('systemctl')) {
      const usuario = ejecutar(
        'systemctl',
        ['--user', 'list-unit-files', 'ollama.service'],
        { timeout: 8000 }
      )
      if (usuario.ok && /ollama\.service/.test(usuario.stdout)) {
        const activo =
          ejecutar('systemctl', ['--user', 'is-active', 'ollama.service'])
            .stdout === 'active'
        if (activo) return true
        const r = ejecutar('systemctl', ['--user', 'start', 'ollama.service'], {
          timeout: 20000
        })
        if (r.ok) {
          await esperar(1500)
          return true
        }
      }
      const sistema = ejecutar(
        'systemctl',
        ['list-unit-files', 'ollama.service'],
        { timeout: 8000 }
      )
      if (sistema.ok && /ollama\.service/.test(sistema.stdout)) {
        const activo =
          ejecutar('systemctl', ['is-active', 'ollama.service'], {
            timeout: 8000
          }).stdout === 'active'
        if (activo) return true
        let r = ejecutar(
          'sudo',
          ['-n', 'systemctl', 'start', 'ollama.service'],
          { timeout: 15000 }
        )
        if (!r.ok && interactivo) {
          console.log(gris('Arrancando ollama.service (puede pedir contraseña)...'))
          r = ejecutar('systemctl', ['start', 'ollama.service'], {
            inherit: true,
            timeout: 30000
          })
        }
        if (r.ok) {
          await esperar(1500)
          return true
        }
      }
    }
  } else if (process.platform === 'darwin') {
    const brew = buscarEnPath('brew')
    if (brew) {
      const r = ejecutar(brew, ['services', 'start', 'ollama'], {
        timeout: 30000
      })
      if (r.ok) {
        await esperar(1500)
        return true
      }
    }
  }

  if (iniciarOllamaDesacoplado()) {
    await esperar(2000)
    const estado = await estadoOllamaLocal()
    if (estado.activo) return true
  }
  return false
}

async function instalarOllama(interactivo) {
  if (process.platform === 'linux') {
    const r = ejecutar(
      'bash',
      ['-lc', 'curl -fsSL https://ollama.com/install.sh | sh'],
      { inherit: true, timeout: 300000 }
    )
    return r.ok
  }
  if (process.platform === 'darwin') {
    const brew = buscarEnPath('brew')
    if (brew) {
      const r = ejecutar(brew, ['install', 'ollama'], {
        inherit: true,
        timeout: 300000
      })
      if (r.ok) return true
    }
    console.log(
      gris('Descarga Ollama para macOS en https://ollama.com/download/mac y vuelve a ejecutar la instalación.')
    )
    return false
  }
  if (process.platform === 'win32') {
    const winget = buscarEnPath('winget')
    if (winget) {
      const r = ejecutar(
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
      gris('Descarga Ollama para Windows en https://ollama.com/download/windows y vuelve a ejecutar la instalación.')
    )
    return false
  }
  return false
}

async function intentarPrepararIA({ config, opciones, interactivo, yes }) {
  const ollama = buscarEnPath('ollama')
  if (ollama) {
    console.log(
      azul('🔧 Ollama está instalado pero no respondió. Intentando arrancarlo...')
    )
    await arrancarOllama(interactivo)
    let detectados = await detectarConFlags(config, opciones)
    if (detectados.length) return detectados

    const estado = await estadoOllamaLocal()
    if (estado.activo && estado.modelos.length === 0) {
      const quiere = yes
        ? true
        : interactivo
          ? !/^n/i.test(
              await preguntar(
                'Ollama no tiene modelos. ¿Descargar qwen2.5:3b (~1.9 GB)? [S/n] '
              )
            )
          : false
      if (quiere) {
        console.log(azul('⬇️ Descargando modelo qwen2.5:3b...'))
        ejecutar(ollama, ['pull', 'qwen2.5:3b'], { inherit: true })
        detectados = await detectarConFlags(config, opciones)
        if (detectados.length) return detectados
      }
    }
    return detectados
  }

  const quiereInstalar = yes
    ? true
    : interactivo
      ? !/^n/i.test(
          await preguntar(
            'No hay ningún proveedor de IA. ¿Instalar Ollama ahora? [S/n] '
          )
        )
      : false
  if (!quiereInstalar) return []

  console.log(azul('📥 Instalando Ollama...'))
  const instalado = await instalarOllama(interactivo)
  if (!instalado) {
    console.log(amarillo('⚠️ La instalación de Ollama no terminó bien.'))
    return []
  }
  await arrancarOllama(interactivo)
  const rutaOllama = buscarEnPath('ollama')
  if (rutaOllama) {
    console.log(azul('⬇️ Descargando modelo qwen2.5:3b...'))
    ejecutar(rutaOllama, ['pull', 'qwen2.5:3b'], { inherit: true })
  }
  return detectarConFlags(config, opciones)
}

// ---------------------------------------------------------------------------
// install
// ---------------------------------------------------------------------------

function asegurarLinger() {
  if (process.platform !== 'linux') return null
  if (!buscarEnPath('loginctl')) return null
  const usuario = os.userInfo().username
  const consulta = ejecutar(
    'loginctl',
    ['show-user', usuario, '-p', 'Linger', '--value'],
    { timeout: 8000 }
  )
  if (consulta.ok && consulta.stdout.trim() === 'yes') return true

  let r = ejecutar('loginctl', ['enable-linger', usuario], { timeout: 8000 })
  if (!r.ok) {
    r = ejecutar('sudo', ['-n', 'loginctl', 'enable-linger', usuario], {
      timeout: 8000
    })
  }
  if (r.ok) {
    console.log(
      verde('✓') + ' Lingering activado (el agente sigue tras cerrar sesión).'
    )
    return true
  }
  console.log(
    amarillo(
      `⚠️ No pude activar lingering automáticamente. Ejecuta: sudo loginctl enable-linger ${usuario}`
    )
  )
  return false
}

async function cmdInstall(opciones) {
  const yes = Boolean(opciones.yes)
  const interactivo = Boolean(process.stdin.isTTY && process.stdout.isTTY)
  const backend = obtenerBackend()

  console.log(negrita('🤖 Instalación del Agente de WhatsApp') + gris(` v${versionPaquete()}`))
  console.log(gris(`Proyecto: ${DIR_PROYECTO}`))
  console.log(gris(`Sistema: ${process.platform} ${process.arch} · Gestor: ${backend.nombre}`))

  const major = Number(String(process.versions.node).split('.')[0])
  if (major < 18) {
    console.log(rojo(`❌ Node.js 18+ requerido (tienes ${process.version}).`))
    return 1
  }
  console.log(verde('✓') + ` Node.js ${process.version}`)

  // 1. Navegador
  let navegador = opciones.browser || detectarNavegador(cargarConfig())
  if (!navegador) {
    console.log(amarillo('⚠️ No se encontró Chromium/Chrome/Brave/Edge.'))
    const plan = planPaqueteNavegador()
    let instalar = false
    if (plan) {
      if (yes) instalar = true
      else if (interactivo) {
        const resp = await preguntar(
          `¿Instalar un navegador con el gestor de paquetes? [S/n] `
        )
        instalar = !/^n/i.test(resp)
      }
      if (instalar) {
        console.log(gris(`$ ${plan.mostrar}`))
        const r = ejecutar(plan.cmd, plan.args, {
          inherit: true,
          timeout: 300000
        })
        if (!r.ok) {
          console.log(
            amarillo('⚠️ No se pudo instalar; se continuará con lo que haya.')
          )
        }
      }
    } else {
      console.log(
        amarillo(
          'Instala manualmente Chromium/Chrome/Edge o usa --browser <ruta>. ' +
            'Si no, Puppeteer intentará usar su propio navegador.'
        )
      )
    }
    navegador = opciones.browser || detectarNavegador(cargarConfig())
  }
  if (navegador) {
    console.log(verde('✓') + ` Navegador: ${navegador}`)
  } else if (opciones.browser) {
    console.log(amarillo(`⚠️ La ruta de navegador no existe: ${opciones.browser}`))
  } else {
    console.log(
      amarillo('⚠️ Sin navegador del sistema; se usará el que descargue Puppeteer.')
    )
  }

  // 2. Dependencias de Node
  const moduloWhats = path.join(DIR_PROYECTO, 'node_modules', 'whatsapp-web.js')
  if (opciones.force || !fs.existsSync(moduloWhats)) {
    const npm = buscarEnPath('npm')
    if (!npm) {
      console.log(rojo('❌ No encontré npm en el PATH.'))
      return 1
    }
    console.log(azul('📦 Instalando dependencias de Node (npm install)...'))
    const r = ejecutar(npm, ['install', '--no-audit', '--no-fund'], {
      cwd: DIR_PROYECTO,
      inherit: true,
      timeout: 600000
    })
    if (!r.ok) {
      console.log(rojo('❌ npm install falló.'))
      return 1
    }
    console.log(verde('✓') + ' Dependencias instaladas.')
  } else {
    console.log(
      verde('✓') +
        ' Dependencias de Node ya instaladas (usa --force para reinstalar).'
    )
  }

  // 3. Detectar IA
  const configBase = cargarConfig()
  console.log(azul('🔍 Detectando servicios de IA...'))
  let candidatos = await detectarConFlags(configBase, opciones)
  if (!candidatos.length) {
    console.log(amarillo('⚠️ No se detectó ningún servicio de IA.'))
    candidatos = await intentarPrepararIA({
      config: configBase,
      opciones,
      interactivo,
      yes
    })
  }

  if (candidatos.length) {
    console.log(
      verde('✓') + ` ${candidatos.length} servicio(s) de IA detectado(s):`
    )
    candidatos.forEach((cand, i) => {
      console.log(
        `  ${i + 1}. ${negrita(cand.nombre)} · ${cand.model} ${gris(`(${cand.url})`)}${
          cand.local ? ' ' + verde('[local]') : ''
        }`
      )
    })
  } else {
    console.log(amarillo('⚠️ No hay ningún proveedor de IA disponible todavía.'))
    console.log(
      gris(
        '   Puedes configurar uno al vuelo con variable de entorno, por ejemplo:\n' +
          '     OPENAI_API_KEY=... agente-whatsapp install --provider openai\n' +
          '     GROQ_API_KEY=... agente-whatsapp install --provider groq\n' +
          '     agente-whatsapp install --provider openai-compatible --url http://127.0.0.1:1234/v1 --model <modelo>'
      )
    )
  }

  // 4. Elegir proveedor
  let proveedorElegido = opciones.provider
    ? normalizarNombreProveedor(opciones.provider)
    : 'auto'
  let candidatoElegido = null
  const pedido = opciones.provider
    ? normalizarNombreProveedor(opciones.provider)
    : ''
  if (pedido && pedido !== 'auto') {
    candidatoElegido = candidatos.find(c => c.id === pedido) || null
  } else if (candidatos.length) {
    if (pedido === 'auto' || yes || !interactivo) {
      proveedorElegido = 'auto'
      candidatoElegido = candidatos[0]
    } else {
      const resp = await preguntar(
        `Elige proveedor [Enter = automático, 1-${candidatos.length}]: `
      )
      const num = Number.parseInt(resp, 10)
      if (Number.isInteger(num) && num >= 1 && num <= candidatos.length) {
        candidatoElegido = candidatos[num - 1]
        proveedorElegido = candidatoElegido.id
      } else if (resp) {
        const porId = candidatos.find(
          c => c.id === normalizarNombreProveedor(resp)
        )
        if (porId) {
          candidatoElegido = porId
          proveedorElegido = porId.id
        } else {
          proveedorElegido = 'auto'
          candidatoElegido = candidatos[0]
        }
      } else {
        proveedorElegido = 'auto'
        candidatoElegido = candidatos[0]
      }
    }
  } else if (pedido && pedido !== 'auto') {
    proveedorElegido = pedido
  }

  // 5. Guardar configuración
  const configFinal = {
    ...configBase,
    provider: proveedorElegido,
    model: opciones.model || configBase.model || '',
    url: opciones.url || configBase.url || '',
    apiKey: opciones['api-key'] || configBase.apiKey || '',
    browserPath: navegador || configBase.browserPath || '',
    fallback: configBase.fallback !== false,
    timeoutMs: configBase.timeoutMs || 60000,
    providers: { ...(configBase.providers || {}) }
  }

  const clavesGuardadas = []
  for (const cand of candidatos) {
    if (!cand.apiKey) continue
    const actual = configFinal.providers[cand.id] || {}
    if (actual.apiKey !== cand.apiKey) {
      configFinal.providers[cand.id] = { ...actual, apiKey: cand.apiKey }
      clavesGuardadas.push(cand.nombre)
    }
  }

  const idDestino =
    proveedorElegido !== 'auto'
      ? proveedorElegido
      : opciones.provider && opciones.provider !== 'auto'
        ? normalizarNombreProveedor(opciones.provider)
        : ''
  if (idDestino) {
    configFinal.providers[idDestino] = {
      ...(configFinal.providers[idDestino] || {})
    }
    if (opciones.model) configFinal.providers[idDestino].model = opciones.model
    if (opciones.url) configFinal.providers[idDestino].url = opciones.url
    if (opciones['api-key']) {
      configFinal.providers[idDestino].apiKey = opciones['api-key']
    }
    if (candidatoElegido) {
      if (!configFinal.providers[idDestino].url) {
        configFinal.providers[idDestino].url = candidatoElegido.url
      }
      if (!configFinal.providers[idDestino].model) {
        configFinal.providers[idDestino].model = candidatoElegido.model
      }
      if (candidatoElegido.apiKey && !configFinal.providers[idDestino].apiKey) {
        configFinal.providers[idDestino].apiKey = candidatoElegido.apiKey
      }
    }
  } else if (opciones.url) {
    configFinal.providers.custom = {
      ...(configFinal.providers.custom || {}),
      url: opciones.url,
      ...(opciones.model ? { model: opciones.model } : {}),
      ...(opciones['api-key'] ? { apiKey: opciones['api-key'] } : {})
    }
  }

  guardarConfig(configFinal)
  try {
    fs.mkdirSync(DIR_LOGS, { recursive: true })
    fs.mkdirSync(RUTAS.base, { recursive: true })
  } catch {
    // Se intentará de nuevo al escribir la unidad/servicio.
  }
  console.log(
    verde('✓') + ` Configuración guardada en ${RUTA_CONFIG} (permisos 600).`
  )
  if (proveedorElegido === 'auto') {
    const p = candidatos[0]
    console.log(
      verde('✓') +
        ` IA: modo automático${p ? ` (ahora usaría ${p.nombre} · ${p.model})` : ''}.`
    )
  } else {
    const p = candidatos.find(c => c.id === proveedorElegido)
    console.log(verde('✓') + ` IA: ${proveedorElegido}${p ? ` · ${p.model}` : ''}.`)
  }
  if (clavesGuardadas.length) {
    console.log(
      gris(
        `   Claves API guardadas en la configuración: ${clavesGuardadas.join(', ')}`
      )
    )
  }

  // 6. Servicio y lanzador
  if (typeof backend.migrarDropins === 'function') {
    for (const msg of backend.migrarDropins()) {
      console.log(msg.tipo === 'aviso' ? amarillo(`⚠️ ${msg.texto}`) : azul(`🔧 ${msg.texto}`))
    }
  }

  const autoarranque = !opciones['no-autostart']
  const instalacion = backend.instalar({ autoArranque: autoarranque })
  if (!instalacion.ok) {
    console.log(
      rojo(
        `❌ No se pudo configurar el servicio (${backend.nombre}): ${
          instalacion.error || 'error desconocido'
        }`
      )
    )
    if (instalacion.aviso) console.log(gris(instalacion.aviso))
    return 1
  }
  if (instalacion.aviso) console.log(amarillo(`⚠️ ${instalacion.aviso}`))

  if (backend.id === 'systemd') asegurarLinger()

  let rutaBin = ''
  try {
    rutaBin = instalarLauncher()
    console.log(verde('✓') + ` Lanzador instalado: ${rutaBin}`)
  } catch (err) {
    console.log(amarillo(`⚠️ No se pudo crear el lanzador: ${err.message}`))
  }

  if (!opciones['no-start']) {
    const previo = backend.estado()
    const r = previo.activo ? backend.reiniciar() : backend.iniciar()
    if (!r.ok) {
      console.log(rojo('❌ No se pudo arrancar el agente.'))
      if (r.error) console.log(gris(r.error))
      console.log(gris(`   Revisa el log: ${RUTA_LOG}`))
      return 1
    }
    await esperar(1500)
    const estadoFinal = backend.estado()
    if (estadoFinal.activo) {
      console.log(
        verde('✅ Servicio activo.') +
          gris(` (PID ${estadoFinal.pid || '?'})`)
      )
    } else {
      console.log(
        amarillo(
          `⚠️ El servicio quedó en estado: ${estadoFinal.estado || 'desconocido'}`
        )
      )
    }
  } else {
    console.log(
      gris('Servicio configurado pero no arrancado (--no-start).')
    )
  }

  if (rutaBin) {
    const dirBin = path.dirname(rutaBin)
    if (!enPath(dirBin)) {
      console.log(
        amarillo(
          `⚠️ ${dirBin} no está en tu PATH; añádelo para usar "agente-whatsapp" directamente.`
        )
      )
    }
  }

  console.log('')
  console.log(negrita('✅ Instalación completada.'))
  console.log('Comandos útiles:')
  console.log(`  agente-whatsapp status    ${gris('estado del servicio y de la IA')}`)
  console.log(`  agente-whatsapp on|off    ${gris('encender / apagar')}`)
  console.log(`  agente-whatsapp restart   ${gris('reiniciar')}`)
  console.log(`  agente-whatsapp logs -f   ${gris('ver logs en vivo')}`)
  console.log(`  agente-whatsapp qr        ${gris('ver QR si falta vincular WhatsApp')}`)
  console.log(`  agente-whatsapp terminal  ${gris('hablar con el agente en la terminal')}`)
  console.log(`  agente-whatsapp ai        ${gris('ver/cambiar proveedor de IA')}`)
  console.log(`  agente-whatsapp doctor    ${gris('diagnóstico completo')}`)
  console.log('')
  console.log(
    gris(
      'Si es la primera vez, escanea el QR: agente-whatsapp qr (o mira los logs con agente-whatsapp logs -f).'
    )
  )
  return 0
}

// ---------------------------------------------------------------------------
// on / off / restart / status
// ---------------------------------------------------------------------------

function requiereInstalado() {
  const backend = obtenerBackend()
  if (backend.estado().instalado) return true
  console.log(rojo('❌ El agente no está instalado.'))
  console.log(
    `   Ejecuta: ${negrita('agente-whatsapp install')} (o: node cli.js install)`
  )
  return false
}

function cmdOn() {
  if (!requiereInstalado()) return 1
  const backend = obtenerBackend()
  const estado = backend.estado()
  if (estado.activo) {
    console.log(verde(`✅ El agente ya está encendido (PID ${estado.pid || '?'}).`))
    return 0
  }
  const r = backend.iniciar()
  if (!r.ok) {
    console.log(rojo('❌ No se pudo encender el agente.'))
    if (r.error) console.log(gris(r.error))
    return 1
  }
  console.log(verde('✅ Agente encendido.'))
  return 0
}

function cmdOff() {
  if (!requiereInstalado()) return 1
  const backend = obtenerBackend()
  const estado = backend.estado()
  if (!estado.activo) {
    limpiarSocketArchivo()
    console.log(gris('El agente ya está apagado.'))
    return 0
  }
  const r = backend.detener()
  if (!r.ok) {
    console.log(rojo('❌ No se pudo apagar el agente.'))
    if (r.error) console.log(gris(r.error))
    return 1
  }
  limpiarSocketArchivo()
  console.log(verde('✅ Agente apagado.'))
  return 0
}

function cmdRestart() {
  if (!requiereInstalado()) return 1
  const backend = obtenerBackend()
  const r = backend.reiniciar()
  if (!r.ok) {
    console.log(rojo('❌ No se pudo reiniciar el agente.'))
    if (r.error) console.log(gris(r.error))
    return 1
  }
  console.log(verde('✅ Agente reiniciado.'))
  return 0
}

async function cmdStatus(opciones) {
  const backend = obtenerBackend()
  const config = cargarConfig()
  const estado = backend.estado()
  const instalado = Boolean(estado.instalado)
  const activo = Boolean(estado.activo)

  let candidatos = []
  try {
    const detectado = await detectarProveedores(config)
    candidatos = detectado.candidatos
  } catch {
    // Sin detección disponible.
  }

  const qrPendiente = fs.existsSync(RUTA_QR_TXT) || fs.existsSync(RUTA_QR_PNG)
  const sesionVinculada = fs.existsSync(path.join(RUTA_AUTH, 'session'))
  let tareas = 0
  try {
    const datos = JSON.parse(fs.readFileSync(RUTA_TAREAS, 'utf8'))
    if (Array.isArray(datos?.tareas)) tareas = datos.tareas.length
  } catch {
    // Sin tareas guardadas.
  }
  const ultimaLineaIA = leerUltimasLineas(200)
    .reverse()
    .find(l => l.includes('🧠 IA detectada:'))

  if (opciones.json) {
    console.log(
      JSON.stringify(
        {
          version: versionPaquete(),
          plataforma: {
            os: process.platform,
            arch: process.arch,
            node: process.version,
            gestor: estado.gestor
          },
          instalado,
          servicio: {
            activo,
            estado: estado.estado || 'desconocido',
            subestado: estado.subestado || '',
            pid: estado.pid || null,
            desde: estado.desde || null,
            habilitado: estado.habilitado,
            lingering: estado.lingering
          },
          config: {
            ruta: RUTA_CONFIG,
            proveedor: config.provider || 'auto',
            navegador: detectarNavegador(config) || null
          },
          ia: {
            detectados: candidatos,
            ultimaReportada: ultimaLineaIA || null
          },
          whatsapp: {
            qrPendiente,
            sesionVinculada
          },
          tareas,
          log: RUTA_LOG
        },
        null,
        2
      )
    )
    return activo ? 0 : 3
  }

  console.log(negrita('🤖 Agente de WhatsApp') + gris(` v${versionPaquete()}`))
  console.log('')
  if (!instalado) {
    console.log(
      `${negrita('Servicio')}   ${amarillo('no instalado')} ${gris('(ejecuta: agente-whatsapp install)')}`
    )
  } else {
    const icono = activo
      ? verde('● activo')
      : amarillo(`○ ${estado.estado || 'inactivo'}`)
    const pid = activo && estado.pid ? ` (PID ${estado.pid})` : ''
    const desde =
      activo && estado.desde
        ? gris(` · desde ${fechaLegible(estado.desde)}`)
        : ''
    console.log(`${negrita('Servicio')}   ${icono}${pid}${desde}`)
    const hab =
      estado.habilitado === true || estado.habilitado === 'enabled'
        ? 'sí'
        : estado.habilitado === false || estado.habilitado === 'disabled'
          ? 'no'
          : estado.habilitado || 'desconocido'
    let detalle = `Gestor: ${estado.gestor} · Autoarranque: ${hab}`
    if (estado.lingering !== null && estado.lingering !== undefined) {
      detalle += ` · Lingering: ${estado.lingering ? 'sí' : 'no'}`
    }
    console.log(`${' '.repeat(11)}${gris(detalle)}`)
    if (!activo) {
      console.log(gris('           Enciéndelo con: agente-whatsapp on'))
    }
  }

  const modo = config.provider || 'auto'
  if (candidatos.length) {
    const c = candidatos[0]
    console.log(
      `${negrita('IA')}         ${verde(c.nombre)} · ${c.model} ${gris(`@ ${c.url}`)} ${
        c.local ? verde('[local]') : gris('[nube]')
      }`
    )
    if (candidatos.length > 1) {
      console.log(
        `${' '.repeat(11)}${gris(
          'Alternativas: ' +
            candidatos
              .slice(1)
              .map(x => `${x.nombre} · ${x.model}`)
              .join(', ')
        )}`
      )
    }
    if (modo === 'auto') {
      console.log(
        `${' '.repeat(11)}${gris('Modo: automático (elige el mejor disponible al arrancar)')}`
      )
    } else if (modo !== c.id) {
      console.log(
        amarillo(
          `${' '.repeat(11)}Configurado "${modo}", pero ahora mismo se detectó "${c.id}".`
        )
      )
    } else {
      console.log(`${' '.repeat(11)}${gris(`Modo: fijo (${modo})`)}`)
    }
  } else {
    console.log(
      `${negrita('IA')}         ${rojo('ningún servicio detectado')} ${gris('(revisa con: agente-whatsapp doctor)')}`
    )
  }
  if (ultimaLineaIA) {
    console.log(
      `${' '.repeat(11)}${gris('Última del servicio: ' + ultimaLineaIA.trim())}`
    )
  }

  console.log(
    `${negrita('Config')}     ${RUTA_CONFIG} ${gris(`(proveedor: ${modo})`)}`
  )
  if (!instalado) {
    console.log(`${negrita('Log')}        ${RUTA_LOG}`)
    return 3
  }
  const estadoWhats = qrPendiente
    ? amarillo('⚠️ QR pendiente de escanear (agente-whatsapp qr)')
    : sesionVinculada
      ? verde('sesión vinculada')
      : gris('sin sesión vinculada todavía')
  console.log(`${negrita('WhatsApp')}   ${estadoWhats}`)
  console.log(`${negrita('Tareas')}     ${tareas} activa(s)`)
  console.log(`${negrita('Log')}        ${RUTA_LOG}`)
  return activo ? 0 : 3
}

// ---------------------------------------------------------------------------
// logs
// ---------------------------------------------------------------------------

async function cmdLogs(opciones) {
  if (opciones.clear) {
    try {
      fs.mkdirSync(DIR_LOGS, { recursive: true })
      fs.writeFileSync(RUTA_LOG, '')
      console.log(verde('✓') + ` Log vaciado: ${RUTA_LOG}`)
      return 0
    } catch (err) {
      console.log(rojo(`❌ No se pudo vaciar el log: ${err.message}`))
      return 1
    }
  }

  const n = Math.max(1, Number.parseInt(opciones.lines || '80', 10) || 80)
  if (!fs.existsSync(RUTA_LOG)) {
    if (!opciones.follow) {
      console.log(gris(`Todavía no hay log en ${RUTA_LOG}.`))
      return 1
    }
    console.log(gris(`Esperando a que se cree ${RUTA_LOG}...`))
  } else {
    const lineas = leerUltimasLineas(n)
    if (lineas.length) console.log(lineas.join('\n'))
  }

  if (!opciones.follow) return 0

  let offset = 0
  try {
    offset = fs.statSync(RUTA_LOG).size
  } catch {
    offset = 0
  }

  return new Promise(resolve => {
    const intervalo = setInterval(() => {
      let size
      try {
        size = fs.statSync(RUTA_LOG).size
      } catch {
        return
      }
      if (size < offset) offset = 0
      if (size === offset) return
      const leer = Math.min(size - offset, 1024 * 1024)
      const buffer = Buffer.alloc(leer)
      let fd
      try {
        fd = fs.openSync(RUTA_LOG, 'r')
        const leidos = fs.readSync(fd, buffer, 0, leer, size - leer)
        offset = size
        if (leidos > 0) process.stdout.write(buffer.subarray(0, leidos).toString('utf8'))
      } catch {
        // Reintentar en el siguiente ciclo.
      } finally {
        if (fd !== undefined) {
          try {
            fs.closeSync(fd)
          } catch {
            // Nada que hacer.
          }
        }
      }
    }, 400)

    const parar = () => {
      clearInterval(intervalo)
      process.off('SIGINT', parar)
      process.off('SIGTERM', parar)
      resolve(0)
    }
    process.on('SIGINT', parar)
    process.on('SIGTERM', parar)
  })
}

// ---------------------------------------------------------------------------
// qr / reset / terminal
// ---------------------------------------------------------------------------

function cmdQr() {
  const hayTexto = fs.existsSync(RUTA_QR_TXT)
  const hayImagen = fs.existsSync(RUTA_QR_PNG)
  if (!hayTexto && !hayImagen) {
    console.log(amarillo('No hay ningún QR pendiente.'))
    if (fs.existsSync(path.join(RUTA_AUTH, 'session'))) {
      console.log(gris('La sesión de WhatsApp ya está vinculada.'))
    }
    console.log(
      gris('Si necesitas volver a vincular: agente-whatsapp reset')
    )
    return 0
  }
  if (hayImagen) console.log(`🖼️ Imagen del QR: ${RUTA_QR_PNG}`)
  if (hayTexto) {
    const codigo = fs.readFileSync(RUTA_QR_TXT, 'utf8').trim()
    let mostrado = false
    try {
      const qrcodeTerminal = require('qrcode-terminal')
      if (codigo) {
        qrcodeTerminal.generate(codigo, { small: true })
        mostrado = true
      }
    } catch {
      // Sin qrcode-terminal: mostrar el texto.
    }
    if (!mostrado) console.log(codigo)
  }
  console.log('')
  console.log('📱 WhatsApp → Dispositivos vinculados → Vincular un dispositivo')
  return 0
}

async function cmdReset(opciones) {
  const yes = Boolean(opciones.yes)
  const interactivo = Boolean(process.stdin.isTTY && process.stdout.isTTY)
  if (!yes) {
    if (!interactivo) {
      console.log(rojo('❌ En modo no interactivo usa --yes para reiniciar la sesión.'))
      return 1
    }
    const resp = await preguntar(
      '¿Desvincular la sesión de WhatsApp actual y pedir un QR nuevo? [s/N] '
    )
    if (!/^s|^y/i.test(resp)) {
      console.log('Cancelado.')
      return 0
    }
  }
  if (!requiereInstalado()) return 1
  const backend = obtenerBackend()

  backend.detener()
  limpiarSocketArchivo()

  if (fs.existsSync(RUTA_AUTH)) {
    const respaldo = `${RUTA_AUTH}.bak-${fechaCompacta()}`
    try {
      fs.renameSync(RUTA_AUTH, respaldo)
      console.log(
        verde('✓') + ` Sesión anterior apartada en ${respaldo}`
      )
    } catch (err) {
      console.log(amarillo(`⚠️ No se pudo apartar la sesión: ${err.message}`))
    }
  }
  for (const archivo of [RUTA_QR_TXT, RUTA_QR_PNG]) {
    try {
      fs.rmSync(archivo, { force: true })
    } catch {
      // Sin QR previo.
    }
  }

  const r = backend.iniciar()
  if (!r.ok) {
    console.log(rojo('❌ No se pudo arrancar el agente tras reiniciar la sesión.'))
    if (r.error) console.log(gris(r.error))
    return 1
  }
  await esperar(1500)
  console.log(verde('✅ Agente encendido con una sesión nueva.'))
  console.log(
    'Espera unos segundos y escanea el QR con: agente-whatsapp qr'
  )
  return 0
}

function cmdTerminal() {
  const r = ejecutar(
    process.execPath,
    [path.join(DIR_PROYECTO, 'chat_terminal.js')],
    { inherit: true, cwd: DIR_PROYECTO }
  )
  return r.ok ? 0 : r.status || 1
}

// ---------------------------------------------------------------------------
// ai
// ---------------------------------------------------------------------------

function proveedoresConocidos() {
  return new Set([
    'ollama',
    'custom',
    ...PROVEEDORES_LOCALES_OPENAI.map(p => p.id),
    ...PROVEEDORES_NUBE.map(p => p.id)
  ])
}

async function cmdAi(resto, opciones) {
  const config = cargarConfig()
  const accion = (resto[0] || '').toLowerCase()

  if (
    !accion ||
    accion === 'list' ||
    accion === 'listar' ||
    accion === 'detect' ||
    accion === 'detectar'
  ) {
    const candidatos = await detectarConFlags(config, {})
    console.log(
      `${negrita('Modo configurado:')} ${config.provider || 'auto'}` +
        (config.model ? gris(` (modelo: ${config.model})`) : '')
    )
    if (!candidatos.length) {
      console.log(amarillo('No se detectó ningún servicio de IA.'))
    } else {
      console.log(negrita('Servicios detectados:'))
      candidatos.forEach((c, i) => {
        console.log(
          `  ${i + 1}. ${negrita(c.nombre)} · ${c.model} ${gris(`(${c.url})`)}${
            c.local ? ' ' + verde('[local]') : ''
          }`
        )
      })
    }
    console.log('')
    console.log('Uso:')
    console.log('  agente-whatsapp ai auto')
    console.log(
      '  agente-whatsapp ai set <proveedor> [--model <modelo>] [--url <url>] [--api-key <clave>]'
    )
    console.log('  agente-whatsapp ai test [texto de prueba]')
    return 0
  }

  if (accion === 'auto') {
    const nueva = { ...config, provider: 'auto' }
    guardarConfig(nueva)
    console.log(verde('✅ Proveedor en modo automático.'))
    console.log(gris('Reinicia para aplicar: agente-whatsapp restart'))
    return 0
  }

  if (accion === 'set' || accion === 'usar' || accion === 'use') {
    const id = normalizarNombreProveedor(resto[1])
    if (!id) {
      console.log(
        rojo('❌ Indica el proveedor. Ejemplo: agente-whatsapp ai set ollama')
      )
      return 1
    }
    const conocidos = proveedoresConocidos()
    if (!conocidos.has(id)) {
      console.log(rojo(`❌ Proveedor desconocido: ${resto[1]}`))
      console.log(gris('Disponibles: ' + [...conocidos].join(', ')))
      return 1
    }
    const nueva = configConFlags(config, {
      provider: id,
      model: opciones.model,
      url: opciones.url,
      'api-key': opciones['api-key']
    })
    nueva.provider = id
    // Los valores específicos viven dentro de providers[id]; no forzamos
    // el modelo/url/clave global para no afectar a otros proveedores.
    nueva.model = config.model || ''
    nueva.url = ''
    nueva.apiKey = ''
    guardarConfig(nueva)
    console.log(verde(`✅ Proveedor configurado: ${id}.`))
    if (opciones.model) console.log(`   Modelo: ${opciones.model}`)
    console.log(gris('Reinicia para aplicar: agente-whatsapp restart'))
    return 0
  }

  if (accion === 'test' || accion === 'probar') {
    const prompt =
      resto.slice(1).join(' ').trim() ||
      'Responde con una sola palabra: hola'
    const cliente = crearClienteIA({
      config,
      logger: { log() {}, error() {} }
    })
    try {
      await cliente.iniciar()
      const info = cliente.actual()
      if (!info) {
        console.log(rojo('❌ No se detectó ningún servicio de IA disponible.'))
        return 1
      }
      const respuesta = await cliente.chat({
        messages: [{ role: 'user', content: prompt }],
        json: false,
        temperature: 0
      })
      console.log(
        verde('✅') +
          ` ${info.nombre} · ${info.model} ${gris(`(${info.url})`)}`
      )
      console.log(respuesta.texto)
      return 0
    } catch (err) {
      console.log(rojo(`❌ La prueba de IA falló: ${err.message}`))
      return 1
    }
  }

  console.log(rojo(`❌ Acción desconocida para ai: ${accion}`))
  console.log(
    gris('Usa: agente-whatsapp ai | ai auto | ai set <proveedor> | ai test [texto]')
  )
  return 1
}

// ---------------------------------------------------------------------------
// config
// ---------------------------------------------------------------------------

const CLAVES_PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype'])

function leerRuta(objeto, ruta) {
  const partes = String(ruta || '').split('.').filter(Boolean)
  let actual = objeto
  for (const parte of partes) {
    if (CLAVES_PROHIBIDAS.has(parte)) return undefined
    if (!actual || typeof actual !== 'object' || !(parte in actual)) {
      return undefined
    }
    actual = actual[parte]
  }
  return actual
}

function escribirRuta(objeto, ruta, valor, borrar = false) {
  const partes = String(ruta || '').split('.').filter(Boolean)
  if (!partes.length) throw new Error('Ruta vacía')
  if (partes.some(p => CLAVES_PROHIBIDAS.has(p))) {
    throw new Error('Ruta no permitida')
  }
  let actual = objeto
  for (let i = 0; i < partes.length - 1; i++) {
    const parte = partes[i]
    if (!actual[parte] || typeof actual[parte] !== 'object' || Array.isArray(actual[parte])) {
      actual[parte] = {}
    }
    actual = actual[parte]
  }
  const ultima = partes[partes.length - 1]
  if (borrar) {
    delete actual[ultima]
  } else {
    actual[ultima] = valor
  }
}

function parsearValorConfig(valor, clave) {
  const esSecreto = /apikey|api_key|token|secret/i.test(clave)
  if (esSecreto) return String(valor)
  try {
    return JSON.parse(valor)
  } catch {
    return String(valor)
  }
}

function enmascararSecretos(valor) {
  if (Array.isArray(valor)) return valor.map(enmascararSecretos)
  if (!valor || typeof valor !== 'object') return valor
  const copia = {}
  for (const [clave, contenido] of Object.entries(valor)) {
    if (/apikey|api_key|token|secret/i.test(clave) && typeof contenido === 'string' && contenido) {
      copia[clave] =
        contenido.length > 10
          ? `${contenido.slice(0, 4)}…${contenido.slice(-2)}`
          : '***'
    } else {
      copia[clave] = enmascararSecretos(contenido)
    }
  }
  return copia
}

async function cmdConfig(resto, opciones) {
  const accion = (resto[0] || 'show').toLowerCase()

  if (accion === 'path' || accion === 'ruta') {
    console.log(RUTA_CONFIG)
    return 0
  }

  if (accion === 'show' || accion === 'mostrar' || accion === 'ver') {
    const config = cargarConfig()
    const salida =
      opciones.raw || opciones.secrets ? config : enmascararSecretos(config)
    console.log(JSON.stringify(salida, null, 2))
    if (!fs.existsSync(RUTA_CONFIG)) {
      console.log('')
      console.log(
        gris(`(No existe todavía el archivo; se creará con: agente-whatsapp install)`)
      )
    }
    return 0
  }

  if (accion === 'get' || accion === 'obtener') {
    const clave = resto[1]
    if (!clave) {
      console.log(rojo('❌ Uso: agente-whatsapp config get <clave>'))
      return 1
    }
    const valor = leerRuta(cargarConfig(), clave)
    if (valor === undefined) {
      console.log(rojo(`❌ La clave "${clave}" no existe.`))
      return 1
    }
    console.log(typeof valor === 'string' ? valor : JSON.stringify(valor, null, 2))
    return 0
  }

  if (accion === 'set' || accion === 'establecer') {
    const clave = resto[1]
    if (!clave || resto.length < 3) {
      console.log(
        rojo('❌ Uso: agente-whatsapp config set <clave> <valor>')
      )
      return 1
    }
    const valorBruto = resto.slice(2).join(' ')
    const config = cargarConfig()
    try {
      escribirRuta(config, clave, parsearValorConfig(valorBruto, clave))
      guardarConfig(config)
    } catch (err) {
      console.log(rojo(`❌ ${err.message}`))
      return 1
    }
    console.log(verde(`✅ ${clave} actualizado.`))
    return 0
  }

  if (accion === 'unset' || accion === 'borrar' || accion === 'eliminar') {
    const clave = resto[1]
    if (!clave) {
      console.log(rojo('❌ Uso: agente-whatsapp config unset <clave>'))
      return 1
    }
    const config = cargarConfig()
    try {
      escribirRuta(config, clave, undefined, true)
      guardarConfig(config)
    } catch (err) {
      console.log(rojo(`❌ ${err.message}`))
      return 1
    }
    console.log(verde(`✅ ${clave} eliminado.`))
    return 0
  }

  if (accion === 'reset' || accion === 'restablecer') {
    const yes = Boolean(opciones.yes)
    const interactivo = Boolean(process.stdin.isTTY && process.stdout.isTTY)
    if (!yes) {
      if (!interactivo) {
        console.log(
          rojo('❌ En modo no interactivo usa --yes para restablecer la configuración.')
        )
        return 1
      }
      const resp = await preguntar(
        '¿Restablecer la configuración a los valores por defecto? [s/N] '
      )
      if (!/^s|^y/i.test(resp)) {
        console.log('Cancelado.')
        return 0
      }
    }
    guardarConfig({ ...CONFIG_POR_DEFECTO, providers: {} })
    console.log(verde('✅ Configuración restablecida.'))
    return 0
  }

  if (accion === 'edit' || accion === 'editar') {
    if (!fs.existsSync(RUTA_CONFIG)) {
      guardarConfig({ ...CONFIG_POR_DEFECTO, providers: {} })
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
        ? ['-t', RUTA_CONFIG]
        : [RUTA_CONFIG]
    const r = ejecutar(editor, args, { inherit: true })
    if (!r.ok) {
      console.log(
        amarillo(
          `⚠️ No se pudo abrir el editor "${editor}". Edita manualmente: ${RUTA_CONFIG}`
        )
      )
      return 1
    }
    try {
      JSON.parse(fs.readFileSync(RUTA_CONFIG, 'utf8'))
      console.log(verde('✅ Configuración válida.'))
      return 0
    } catch (err) {
      console.log(rojo(`❌ La configuración quedó con JSON inválido: ${err.message}`))
      return 1
    }
  }

  console.log(rojo(`❌ Acción desconocida para config: ${accion}`))
  console.log(
    gris(
      'Usa: agente-whatsapp config [show|path|get <clave>|set <clave> <valor>|unset <clave>|reset|edit]'
    )
  )
  return 1
}

// ---------------------------------------------------------------------------
// tasks (tareas guardadas)
// ---------------------------------------------------------------------------

function leerTareas() {
  try {
    const datos = JSON.parse(fs.readFileSync(RUTA_TAREAS, 'utf8'))
    return {
      siguienteId: Number.isInteger(datos?.siguienteId)
        ? datos.siguienteId
        : 1,
      tareas: Array.isArray(datos?.tareas) ? datos.tareas : []
    }
  } catch {
    return { siguienteId: 1, tareas: [] }
  }
}

function guardarTareas(datos) {
  fs.mkdirSync(path.dirname(RUTA_TAREAS), { recursive: true })
  fs.writeFileSync(RUTA_TAREAS, JSON.stringify(datos, null, 2) + '\n')
}

function describirTareaCli(tarea) {
  if (tarea.tipo === 'vigilar_chat') {
    return `Vigilar "${tarea.chat}" (avisar de cada mensaje nuevo)`
  }
  if (tarea.tipo === 'avisar_persona') {
    return `Avisar cuando "${tarea.persona}" escriba en "${tarea.chat}"`
  }
  if (tarea.tipo === 'auto_responder') {
    return `Responder en "${tarea.chat}": "${tarea.texto}"`
  }
  return JSON.stringify(tarea)
}

async function cmdTasks(resto, opciones) {
  const accion = (resto[0] || 'list').toLowerCase()
  const datos = leerTareas()

  if (
    accion === 'list' ||
    accion === 'listar' ||
    accion === 'ls' ||
    accion === 'show'
  ) {
    if (!datos.tareas.length) {
      console.log(gris('No hay tareas activas.'))
      return 0
    }
    console.log(negrita(`${datos.tareas.length} tarea(s):`))
    for (const tarea of datos.tareas) {
      console.log(
        `  ${negrita(tarea.id)}  ${describirTareaCli(tarea)}${
          tarea.creada ? gris(` · ${fechaLegible(tarea.creada)}`) : ''
        }`
      )
    }
    return 0
  }

  if (accion === 'remove' || accion === 'eliminar' || accion === 'rm') {
    const id = normalizarNombreProveedor(resto[1])
    if (!id) {
      console.log(rojo('❌ Uso: agente-whatsapp tasks remove <id>'))
      return 1
    }
    const antes = datos.tareas.length
    datos.tareas = datos.tareas.filter(
      t => String(t.id).toLowerCase() !== id.toLowerCase()
    )
    if (datos.tareas.length === antes) {
      console.log(rojo(`❌ No existe la tarea "${resto[1]}".`))
      return 1
    }
    guardarTareas(datos)
    console.log(verde(`✅ Tarea ${resto[1]} eliminada.`))
    return 0
  }

  if (accion === 'clear' || accion === 'vaciar' || accion === 'limpiar') {
    const yes = Boolean(opciones.yes)
    const interactivo = Boolean(process.stdin.isTTY && process.stdout.isTTY)
    if (!datos.tareas.length) {
      console.log(gris('No hay tareas que borrar.'))
      return 0
    }
    if (!yes) {
      if (!interactivo) {
        console.log(rojo('❌ En modo no interactivo usa --yes para borrar las tareas.'))
        return 1
      }
      const resp = await preguntar(
        `¿Borrar las ${datos.tareas.length} tarea(s) guardadas? [s/N] `
      )
      if (!/^s|^y/i.test(resp)) {
        console.log('Cancelado.')
        return 0
      }
    }
    datos.tareas = []
    guardarTareas(datos)
    console.log(verde('✅ Tareas borradas.'))
    return 0
  }

  console.log(rojo(`❌ Acción desconocida para tasks: ${accion}`))
  console.log(gris('Usa: agente-whatsapp tasks [list|remove <id>|clear]'))
  return 1
}

// ---------------------------------------------------------------------------
// autostart
// ---------------------------------------------------------------------------

async function cmdAutostart(resto) {
  const backend = obtenerBackend()
  const accion = (resto[0] || 'status').toLowerCase()
  const estado = backend.estado()

  if (accion === 'status' || accion === 'estado' || accion === 'ver') {
    const hab =
      estado.habilitado === true || estado.habilitado === 'enabled'
        ? verde('sí')
        : estado.habilitado === false || estado.habilitado === 'disabled'
          ? amarillo('no')
          : gris('no disponible')
    console.log(`${negrita('Gestor:')}       ${backend.nombre}`)
    console.log(`${negrita('Instalado:')}     ${estado.instalado ? 'sí' : 'no'}`)
    console.log(`${negrita('Autoarranque:')}  ${hab}`)
    if (estado.lingering !== null && estado.lingering !== undefined) {
      console.log(
        `${negrita('Lingering:')}     ${estado.lingering ? 'sí (sigue tras cerrar sesión)' : 'no'}`
      )
    }
    return 0
  }

  if (
    accion === 'on' ||
    accion === 'enable' ||
    accion === 'activar' ||
    accion === 'activar'
  ) {
    if (!estado.instalado) {
      if (!requiereInstalado()) return 1
    }
    const r = backend.habilitarAutoarranque(true)
    if (!r.ok) {
      console.log(rojo('❌ No se pudo activar el autoarranque.'))
      if (r.error) console.log(gris(r.error))
      return 1
    }
    console.log(verde('✅ Autoarranque activado.'))
    return 0
  }

  if (
    accion === 'off' ||
    accion === 'disable' ||
    accion === 'desactivar'
  ) {
    const r = backend.habilitarAutoarranque(false)
    if (!r.ok) {
      console.log(rojo('❌ No se pudo desactivar el autoarranque.'))
      if (r.error) console.log(gris(r.error))
      return 1
    }
    console.log(verde('✅ Autoarranque desactivado.'))
    return 0
  }

  console.log(rojo(`❌ Acción desconocida para autostart: ${accion}`))
  console.log(gris('Usa: agente-whatsapp autostart [status|on|off]'))
  return 1
}

// ---------------------------------------------------------------------------
// doctor
// ---------------------------------------------------------------------------

async function cmdDoctor(opciones) {
  const resultados = []
  const agregar = (nivel, titulo, detalle = '') =>
    resultados.push({ nivel, titulo, detalle })

  const major = Number(String(process.versions.node).split('.')[0])
  if (major >= 18) {
    agregar('ok', `Node.js ${process.version}`)
  } else {
    agregar(
      'error',
      `Node.js ${process.version} es demasiado antiguo`,
      'Se requiere Node.js 18 o superior.'
    )
  }

  const backend = obtenerBackend()
  agregar(
    'ok',
    `Sistema: ${process.platform} ${process.arch}`,
    `Gestor de servicio: ${backend.nombre}`
  )

  const faltantes = []
  for (const dep of ['whatsapp-web.js', 'qrcode-terminal', 'qrcode']) {
    try {
      require.resolve(dep, { paths: [DIR_PROYECTO] })
    } catch {
      faltantes.push(dep)
    }
  }
  if (faltantes.length) {
    agregar(
      'error',
      `Dependencias de Node faltantes: ${faltantes.join(', ')}`,
      'Ejecuta: agente-whatsapp install --force'
    )
  } else {
    agregar('ok', 'Dependencias de Node instaladas')
  }

  const config = cargarConfig()
  const navegador = detectarNavegador(config)
  if (navegador) {
    agregar('ok', `Navegador: ${navegador}`)
  } else {
    agregar(
      'warn',
      'No se detectó navegador del sistema',
      'Se usará el de Puppeteer si está descargado; o instala Chromium/Chrome y ejecuta install.'
    )
  }

  if (!fs.existsSync(RUTA_CONFIG)) {
    agregar(
      'warn',
      'Sin archivo de configuración',
      'Se creará con: agente-whatsapp install'
    )
  } else {
    try {
      JSON.parse(fs.readFileSync(RUTA_CONFIG, 'utf8'))
      agregar('ok', `Configuración válida: ${RUTA_CONFIG}`)
      if (process.platform !== 'win32') {
        const modo = fs.statSync(RUTA_CONFIG).mode & 0o777
        if (modo & 0o077) {
          agregar(
            'warn',
            `Permisos de config inseguros: ${modo.toString(8)}`,
            `Ejecuta: chmod 600 "${RUTA_CONFIG}"`
          )
        } else {
          agregar('ok', 'Permisos de config seguros (600)')
        }
      }
    } catch (err) {
      agregar(
        'error',
        `Configuración inválida: ${err.message}`,
        `Revisa o restablece con: agente-whatsapp config edit`
      )
    }
  }

  let candidatos = []
  try {
    candidatos = (await detectarProveedores(config)).candidatos
  } catch (err) {
    agregar('warn', `Detección de IA con errores: ${err.message}`)
  }
  if (candidatos.length) {
    agregar(
      'ok',
      `IA detectada: ${candidatos[0].nombre} · ${candidatos[0].model}`,
      candidatos[0].url
    )
  } else {
    agregar(
      'warn',
      'Ningún servicio de IA detectado',
      'Arranca Ollama, configura una clave de nube o usa: agente-whatsapp install'
    )
  }

  const estado = backend.estado()
  if (!estado.instalado) {
    agregar(
      'warn',
      'Servicio no instalado',
      'Ejecuta: agente-whatsapp install'
    )
  } else if (estado.activo) {
    agregar(
      'ok',
      `Servicio activo (${backend.nombre})`,
      estado.pid ? `PID ${estado.pid}` : ''
    )
  } else {
    agregar(
      'warn',
      `Servicio inactivo (${estado.estado || 'inactivo'})`,
      'Ejecuta: agente-whatsapp on'
    )
  }

  if (fs.existsSync(RUTA_QR_TXT) || fs.existsSync(RUTA_QR_PNG)) {
    agregar('warn', 'QR pendiente de escanear', 'Ejecuta: agente-whatsapp qr')
  } else if (fs.existsSync(path.join(RUTA_AUTH, 'session'))) {
    agregar('ok', 'Sesión de WhatsApp vinculada')
  } else {
    agregar(
      'warn',
      'WhatsApp sin sesión vinculada',
      'Enciende el agente y escanea el QR con: agente-whatsapp qr'
    )
  }

  try {
    fs.mkdirSync(RUTAS.base, { recursive: true })
    fs.mkdirSync(DIR_LOGS, { recursive: true })
    const prueba = path.join(RUTAS.base, `.prueba-${process.pid}`)
    fs.writeFileSync(prueba, 'ok')
    fs.rmSync(prueba, { force: true })
    agregar('ok', `Carpeta de datos escribible: ${RUTAS.base}`)
  } catch (err) {
    agregar(
      'error',
      `No se puede escribir en ${RUTAS.base}: ${err.message}`
    )
  }

  const launcher = rutaLauncher()
  const dirLauncher = path.dirname(launcher)
  if (fs.existsSync(launcher)) {
    agregar('ok', `Lanzador: ${launcher}`)
    if (!enPath(dirLauncher)) {
      agregar(
        'warn',
        `${dirLauncher} no está en el PATH`,
        `Añádelo al PATH para usar "agente-whatsapp" directamente.`
      )
    }
  } else {
    agregar('warn', 'Lanzador no instalado', 'Ejecuta: agente-whatsapp install')
  }

  if (fs.existsSync(RUTA_LOG)) {
    agregar('info', `Log: ${RUTA_LOG}`)
  } else {
    agregar('info', 'Sin log todavía', RUTA_LOG)
  }

  const errores = resultados.filter(r => r.nivel === 'error').length
  const avisos = resultados.filter(r => r.nivel === 'warn').length

  if (opciones.json) {
    console.log(
      JSON.stringify(
        {
          ok: errores === 0,
          errores,
          avisos,
          resultados,
          plataforma: {
            os: process.platform,
            arch: process.arch,
            node: process.version,
            gestor: backend.id
          }
        },
        null,
        2
      )
    )
    return errores ? 1 : 0
  }

  console.log(negrita('🩺 Diagnóstico del Agente de WhatsApp') + '\n')
  const iconos = {
    ok: verde('✓'),
    warn: amarillo('!'),
    error: rojo('✗'),
    info: azul('ℹ')
  }
  for (const r of resultados) {
    console.log(`${iconos[r.nivel]} ${r.titulo}`)
    if (r.detalle) console.log(`   ${gris(r.detalle)}`)
  }
  console.log('')
  if (errores) {
    console.log(rojo(`❌ ${errores} error(es), ${avisos} aviso(s).`))
  } else if (avisos) {
    console.log(amarillo(`⚠️ Sin errores críticos, ${avisos} aviso(s).`))
  } else {
    console.log(verde('✅ Todo en orden.'))
  }
  return errores ? 1 : 0
}

// ---------------------------------------------------------------------------
// completions
// ---------------------------------------------------------------------------

function cmdCompletions(resto) {
  const shell = (resto[0] || '').toLowerCase()
  const comandos = [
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
    'completions',
    'version',
    'help'
  ]
  const lista = comandos.join(' ')
  if (shell === 'bash') {
    console.log(`_agente_whatsapp_completions() {
  local cur="\${COMP_WORDS[COMP_CWORD]}"
  if [ "\$COMP_CWORD" -eq 1 ]; then
    COMPREPLY=( \$(compgen -W "${lista}" -- "\$cur") )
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
complete -F _agente_whatsapp_completions agente-whatsapp`)
    return 0
  }
  if (shell === 'zsh') {
    console.log(`#compdef agente-whatsapp
_agente_whatsapp() {
  local -a comandos
  comandos=(${comandos.map(c => `'${c}'`).join(' ')})
  if (( CURRENT == 2 )); then
    _describe 'comando' comandos
  else
    case "\${words[2]}" in
      ai) _values 'acción' auto set list test ;;
      config) _values 'acción' show path get set unset reset edit ;;
      tasks) _values 'acción' list remove clear ;;
      autostart) _values 'acción' status on off ;;
      completions) _values 'shell' bash zsh fish powershell ;;
    esac
  fi
}
compdef _agente_whatsapp agente-whatsapp`)
    return 0
  }
  if (shell === 'fish') {
    const lineas = comandos.map(
      c => `complete -c agente-whatsapp -n "__fish_use_subcommand" -a "${c}"`
    )
    console.log(lineas.join('\n'))
    return 0
  }
  if (shell === 'powershell' || shell === 'pwsh') {
    console.log(`Register-ArgumentCompleter -Native -CommandName agente-whatsapp -ScriptBlock {
  param($wordToComplete, $commandAst, $cursorPosition)
  @(${comandos.map(c => `'${c}'`).join(', ')}) |
    Where-Object { $_ -like "$wordToComplete*" } |
    ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }
}`)
    return 0
  }
  console.log(rojo(`❌ Shell no soportado: ${shell || '(vacío)'}`))
  console.log(gris('Usa: agente-whatsapp completions bash|zsh|fish|powershell'))
  return 1
}

// ---------------------------------------------------------------------------
// uninstall
// ---------------------------------------------------------------------------

async function cmdUninstall(opciones) {
  const yes = Boolean(opciones.yes)
  const purge = Boolean(opciones.purge)
  const interactivo = Boolean(process.stdin.isTTY && process.stdout.isTTY)

  if (!yes) {
    if (!interactivo) {
      console.log(rojo('❌ En modo no interactivo usa --yes para desinstalar.'))
      return 1
    }
    const pregunta = purge
      ? '¿Desinstalar el servicio y BORRAR configuración, sesión de WhatsApp, tareas y logs? [s/N] '
      : '¿Desinstalar el servicio y el lanzador del agente? [s/N] '
    const resp = await preguntar(pregunta)
    if (!/^s|^y/i.test(resp)) {
      console.log('Cancelado.')
      return 0
    }
  }

  const backend = obtenerBackend()
  const estabaInstalado = backend.estado().instalado
  backend.desinstalar()
  limpiarSocketArchivo()
  if (estabaInstalado) {
    console.log(
      verde('✓') + ` Servicio detenido y eliminado (${backend.nombre}).`
    )
  } else {
    console.log(gris('El servicio no estaba instalado.'))
  }

  if (eliminarLauncher()) {
    console.log(verde('✓') + ` Lanzador eliminado (${rutaLauncher()}).`)
  }

  if (purge) {
    const rutas = [
      RUTA_CONFIG,
      RUTA_AUTH,
      RUTAS.cache,
      RUTA_TAREAS,
      RUTA_QR_TXT,
      RUTA_QR_PNG,
      RUTA_LOG,
      RUTA_PID
    ]
    const dirProyectoAbs = path.resolve(DIR_PROYECTO)
    const homeAbs = path.resolve(os.homedir())
    if (path.resolve(RUTAS.base) !== dirProyectoAbs) rutas.push(RUTAS.base)
    if (
      path.resolve(DIR_CONFIG) !== dirProyectoAbs &&
      path.resolve(DIR_CONFIG) !== homeAbs &&
      path.parse(path.resolve(DIR_CONFIG)).root !== path.resolve(DIR_CONFIG)
    ) {
      rutas.push(DIR_CONFIG)
    }
    for (const ruta of [...new Set(rutas.map(r => path.resolve(r)))]) {
      if (
        ruta === dirProyectoAbs ||
        ruta === homeAbs ||
        ruta === path.parse(ruta).root
      ) {
        continue
      }
      try {
        if (fs.existsSync(ruta)) fs.rmSync(ruta, { recursive: true, force: true })
      } catch (err) {
        console.log(amarillo(`⚠️ No pude borrar ${ruta}: ${err.message}`))
      }
    }
    // Restos de logs/backups de sesión dentro del proyecto.
    for (const ruta of [DIR_LOGS, `${RUTA_AUTH}.bak-`]) {
      try {
        if (ruta.endsWith('bak-')) {
          const dir = path.dirname(RUTA_AUTH)
          const prefijo = path.basename(RUTA_AUTH) + '.bak-'
          if (fs.existsSync(dir)) {
            for (const nombre of fs.readdirSync(dir)) {
              if (nombre.startsWith(prefijo)) {
                fs.rmSync(path.join(dir, nombre), { recursive: true, force: true })
              }
            }
          }
          continue
        }
        if (path.resolve(ruta) === path.join(dirProyectoAbs, 'logs')) {
          fs.rmSync(ruta, { recursive: true, force: true })
        } else if (fs.existsSync(ruta)) {
          fs.rmSync(ruta, { recursive: true, force: true })
        }
      } catch {
        // Sin permiso o ya no existe.
      }
    }
    console.log(
      verde('✓') +
        ' Datos borrados (configuración, sesión de WhatsApp, tareas, QR y logs).'
    )
  } else {
    console.log(
      gris(
        'Datos conservados (configuración, sesión, tareas, logs). Usa --purge para borrarlos.'
      )
    )
  }

  console.log('')
  console.log(
    gris(
      `La carpeta del proyecto sigue en ${DIR_PROYECTO}; bórrala manualmente si ya no la quieres.`
    )
  )
  return 0
}

// ---------------------------------------------------------------------------
// Ayuda
// ---------------------------------------------------------------------------

function mostrarAyuda(tema) {
  const t = String(tema || '').toLowerCase()
  if (t === 'install' || t === 'instalar') {
    console.log(negrita('agente-whatsapp install') + gris(' — instalar o actualizar todo'))
    console.log('')
    console.log(`Uso: agente-whatsapp install [opciones]`)
    console.log('')
    console.log('Opciones:')
    console.log('  --provider <id>   auto | ollama | openai | anthropic | gemini | openrouter |')
    console.log('                    groq | deepseek | mistral | together | xai | cerebras |')
    console.log('                    fireworks | deepinfra | lmstudio | llamacpp | vllm | jan |')
    console.log('                    localai | custom | openai-compatible')
    console.log('  --model <nombre>  Modelo a usar')
    console.log('  --url <url>       Endpoint personalizado (Ollama u OpenAI-compatible)')
    console.log('  --api-key <clave> Clave API (o usa OPENAI_API_KEY, GROQ_API_KEY, etc.)')
    console.log('  --browser <ruta>  Navegador para WhatsApp Web')
    console.log('  --no-start        Configurar sin arrancar el servicio')
    console.log('  --no-autostart    No registrar el autoarranque del sistema')
    console.log('  --force           Reinstalar dependencias de Node')
    console.log('  -y, --yes         No preguntar (modo desatendido)')
    console.log('')
    console.log('Variables de entorno para proveedores en la nube:')
    console.log(
      gris(
        '  OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY/GOOGLE_API_KEY,\n' +
          '  OPENROUTER_API_KEY, GROQ_API_KEY, DEEPSEEK_API_KEY, MISTRAL_API_KEY,\n' +
          '  TOGETHER_API_KEY, XAI_API_KEY, CEREBRAS_API_KEY, FIREWORKS_API_KEY,\n' +
          '  DEEPINFRA_API_KEY, AI_URL+AI_API_KEY+AI_MODEL'
      )
    )
    console.log('')
    console.log('Servidores locales detectados automáticamente:')
    console.log(
      gris(
        '  Ollama (11434/11435), LM Studio (1234), llama.cpp/LocalAI (8080), vLLM (8000), Jan (1337)'
      )
    )
    return
  }
  if (t === 'ai' || t === 'ia') {
    console.log(negrita('agente-whatsapp ai') + gris(' — proveedores de IA'))
    console.log('')
    console.log('  agente-whatsapp ai                  Lista proveedores detectados')
    console.log('  agente-whatsapp ai auto             Vuelve al modo automático')
    console.log('  agente-whatsapp ai set <id> [opts]  Fija un proveedor')
    console.log('      --model <modelo> --url <url> --api-key <clave>')
    console.log('  agente-whatsapp ai test [texto]     Prueba el proveedor actual')
    console.log('')
    console.log(
      'Proveedores: ' + [...proveedoresConocidos()].join(', ')
    )
    return
  }
  if (t === 'config' || t === 'configuracion' || t === 'configuración') {
    console.log(negrita('agente-whatsapp config') + gris(' — configuración'))
    console.log('')
    console.log('  agente-whatsapp config [show] [--raw]   Muestra la configuración')
    console.log('  agente-whatsapp config path             Ruta del archivo')
    console.log('  agente-whatsapp config get <clave>      Lee un valor (ej: provider)')
    console.log('  agente-whatsapp config set <clave> <valor>')
    console.log('  agente-whatsapp config unset <clave>')
    console.log('  agente-whatsapp config reset [--yes]')
    console.log('  agente-whatsapp config edit             Abre el archivo en el editor')
    console.log('')
    console.log(
      gris(
        'Claves: provider, model, url, apiKey, browserPath, fallback, timeoutMs,\n' +
          'providers.<id>.model, providers.<id>.url, providers.<id>.apiKey'
      )
    )
    return
  }
  if (t === 'doctor' || t === 'diagnostico' || t === 'diagnóstico') {
    console.log(negrita('agente-whatsapp doctor') + gris(' — diagnóstico completo'))
    console.log('')
    console.log('Comprueba Node, plataforma, gestor de servicio, dependencias,')
    console.log('navegador, configuración, IA detectada, servicio, WhatsApp y permisos.')
    console.log('Opciones: --json')
    return
  }

  console.log(`${negrita('agente-whatsapp')} ${gris('v' + versionPaquete())}`)
  console.log('')
  console.log('Uso: agente-whatsapp <comando> [opciones]')
  console.log('')
  console.log(negrita('Servicio:'))
  console.log('  install       Instala/actualiza todo (dependencias, IA, navegador, servicio, lanzador)')
  console.log('  uninstall     Quita el servicio y el lanzador (--purge borra datos, --yes sin preguntar)')
  console.log('  on / off      Enciende / apaga el agente')
  console.log('  restart       Reinicia el agente')
  console.log('  status        Estado del servicio, IA detectada, sesión y tareas (--json)')
  console.log('  autostart     Autoarranque con el sistema: status | on | off')
  console.log('  logs          Muestra los últimos logs (-f seguir, -n <líneas>, --clear vaciar)')
  console.log('  qr            Muestra el QR de WhatsApp si falta vincular')
  console.log('  reset         Desvincula WhatsApp y pide un QR nuevo (--yes)')
  console.log('  terminal      Abre el chat del agente en la terminal')
  console.log('')
  console.log(negrita('IA y datos:'))
  console.log('  ai            Lista servicios de IA detectados')
  console.log('  ai auto       Detecta automáticamente el mejor proveedor')
  console.log('  ai set <id>   Fija un proveedor (ollama, openai, anthropic, gemini, groq, ...)')
  console.log('  ai test       Prueba la conexión con el proveedor actual')
  console.log('  config        Ver/editar configuración de forma guiada')
  console.log('  tasks         Lista, elimina o limpia las tareas guardadas')
  console.log('')
  console.log(negrita('Diagnóstico y utilidades:'))
  console.log('  doctor        Diagnóstico completo del entorno (--json)')
  console.log('  completions   Genera autocompletado para bash, zsh, fish o powershell')
  console.log('  version       Muestra la versión')
  console.log('  help          Muestra esta ayuda (o: help install|ai|config|doctor)')
  console.log('')
  console.log(negrita('Plataformas:'))
  console.log(
    gris(
      '  Linux: systemd de usuario (respaldo: proceso desacoplado)\n' +
        '  macOS: launchd (LaunchAgent)\n' +
        '  Windows: proceso en segundo plano + autoarranque en Inicio'
    )
  )
  console.log('')
  console.log(
    gris('Variables: AGENTE_CONFIG, AGENTE_DATA_DIR, AGENTE_GESTOR_SERVICIO, NO_COLOR')
  )
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

async function main() {
  const argv = process.argv.slice(2)
  if (argv.includes('--no-color')) process.env.NO_COLOR = '1'
  const { comando, resto, opciones } = normalizarArgumentos(argv)

  if (
    opciones.version ||
    comando === 'version' ||
    comando === '--version' ||
    comando === '-v'
  ) {
    console.log(`agente-whatsapp ${versionPaquete()}`)
    return 0
  }

  if (
    opciones.help ||
    comando === 'help' ||
    comando === 'ayuda' ||
    comando === '--help' ||
    comando === '-h'
  ) {
    mostrarAyuda(comando === 'help' || comando === 'ayuda' ? resto[0] : '')
    return 0
  }

  if (!comando) {
    mostrarAyuda('')
    return 0
  }

  switch (comando) {
    case 'install':
    case 'instalar':
      return cmdInstall(opciones)
    case 'uninstall':
    case 'desinstalar':
      return cmdUninstall(opciones)
    case 'on':
    case 'start':
    case 'encender':
      return cmdOn()
    case 'off':
    case 'stop':
    case 'apagar':
      return cmdOff()
    case 'restart':
    case 'reiniciar':
      return cmdRestart()
    case 'status':
    case 'estado':
      return cmdStatus(opciones)
    case 'logs':
    case 'log':
    case 'registro':
      return cmdLogs(opciones)
    case 'qr':
      return cmdQr()
    case 'reset':
    case 'reiniciar-sesion':
      return cmdReset(opciones)
    case 'terminal':
    case 'chat':
      return cmdTerminal()
    case 'ai':
    case 'ia':
      return cmdAi(resto, opciones)
    case 'config':
    case 'configuracion':
    case 'configuración':
      return cmdConfig(resto, opciones)
    case 'tasks':
    case 'tareas':
      return cmdTasks(resto, opciones)
    case 'autostart':
    case 'autoarranque':
      return cmdAutostart(resto)
    case 'doctor':
    case 'diagnostico':
    case 'diagnóstico':
      return cmdDoctor(opciones)
    case 'completions':
    case 'completion':
    case 'completar':
      return cmdCompletions(resto)
    default:
      console.log(rojo(`❌ Comando desconocido: ${comando}`))
      console.log(gris('Ejecuta "agente-whatsapp --help" para ver los comandos.'))
      return 1
  }
}

process.stdout.on('error', err => {
  if (err && err.code === 'EPIPE') process.exit(0)
})

main()
  .then(codigo => {
    process.exitCode = typeof codigo === 'number' ? codigo : 0
  })
  .catch(err => {
    console.error(rojo('❌ Error: ') + (err && err.message ? err.message : String(err)))
    process.exitCode = 1
  })

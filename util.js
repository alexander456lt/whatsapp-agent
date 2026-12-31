'use strict'

// Utilidades comunes de ejecución de procesos (sin dependencias externas).

const { spawnSync } = require('child_process')

function ejecutar(comando, args = [], opciones = {}) {
  const resultado = spawnSync(comando, args, {
    encoding: 'utf8',
    stdio: opciones.inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    input: opciones.input,
    timeout: opciones.timeout,
    env: opciones.env || process.env,
    cwd: opciones.cwd,
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024
  })
  return {
    ok: !resultado.error && resultado.status === 0,
    status: resultado.status,
    stdout: (resultado.stdout || '').trim(),
    stderr: (resultado.stderr || '').trim(),
    error: resultado.error
  }
}

function esperar(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// Espera síncrona (para operaciones del CLI que no son async).
function dormirSync(ms) {
  const fin = Date.now() + Math.max(0, ms)
  const vista = new Int32Array(new SharedArrayBuffer(4))
  while (Date.now() < fin) {
    const resto = fin - Date.now()
    if (resto <= 0) break
    try {
      Atomics.wait(vista, 0, 0, Math.min(100, resto))
    } catch {
      break
    }
  }
}

function archivoExiste(ruta) {
  try {
    return require('fs').existsSync(ruta)
  } catch {
    return false
  }
}

module.exports = {
  ejecutar,
  esperar,
  dormirSync,
  archivoExiste
}

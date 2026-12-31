#!/usr/bin/env node
const net = require('net')
const readline = require('readline')
const { rutaSocketTerminal } = require('./config')

const SOCKET = rutaSocketTerminal()

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: 'Tú> '
})

let socket = null
let esperando = false
let lineasEnEspera = []
let cerrando = false

function mostrarPrompt() {
  if (!esperando && !cerrando) rl.prompt()
}

function enviar(texto) {
  if (!socket || socket.destroyed) {
    console.log('❌ Sin conexión con el agente. ¿Está activo el servicio?')
    return
  }
  esperando = true
  socket.write(JSON.stringify({ tipo: 'mensaje', texto }) + '\n')
}

function procesarLinea(linea) {
  if (!linea.trim()) return

  if (/^\/(salir|exit|quit)$/i.test(linea.trim())) {
    cerrando = true
    console.log('👋 Hasta luego.')
    if (socket) socket.end()
    rl.close()
    return
  }

  if (esperando) {
    lineasEnEspera.push(linea)
    return
  }

  enviar(linea)
}

function conectar() {
  socket = net.connect(SOCKET)
  socket.setEncoding('utf8')

  let buffer = ''

  socket.on('connect', () => {
    console.log('💬 Conectado al agente de WhatsApp.')
    console.log('   Escribe /ayuda para ver comandos. /salir para cerrar.\n')
    rl.prompt()
  })

  socket.on('data', chunk => {
    buffer += chunk
    let indice
    while ((indice = buffer.indexOf('\n')) >= 0) {
      const linea = buffer.slice(0, indice).trim()
      buffer = buffer.slice(indice + 1)
      if (!linea) continue

      let datos
      try {
        datos = JSON.parse(linea)
      } catch {
        console.log(`\n${linea}`)
        continue
      }

      if (datos.tipo === 'aviso') {
        console.log(`\n${datos.texto}`)
        mostrarPrompt()
        continue
      }

      if (datos.tipo === 'respuesta') {
        esperando = false
        console.log(`\n🤖 ${datos.texto}\n`)
        if (lineasEnEspera.length > 0) {
          const siguiente = lineasEnEspera.shift()
          enviar(siguiente)
        } else {
          rl.prompt()
        }
      }
    }
  })

  socket.on('error', err => {
    if (err.code === 'ENOENT' || err.code === 'ECONNREFUSED') {
      console.error(
        '❌ No pude conectar con el agente.\n' +
          '   Comprueba que esté encendido y vuelve a intentarlo:\n' +
          '   agente-whatsapp status\n' +
          '   agente-whatsapp on'
      )
    } else {
      console.error('❌ Error de conexión:', err.message)
    }
  })

  socket.on('close', () => {
    if (!cerrando) {
      console.log('\n⚠️ El agente cerró la conexión (¿se reinició el servicio?).')
      rl.close()
    }
  })
}

rl.on('line', procesarLinea)
rl.on('SIGINT', () => {
  cerrando = true
  console.log('\n👋 Hasta luego.')
  if (socket) socket.end()
  rl.close()
})

conectar()

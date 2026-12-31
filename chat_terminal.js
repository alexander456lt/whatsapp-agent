#!/usr/bin/env node
'use strict'

const net = require('net')
const readline = require('readline')
const { socketPath } = require('./config')

const SOCKET = socketPath()

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: 'You> '
})

let socket = null
let waiting = false
let pendingLines = []
let closing = false

function showPrompt() {
  if (!waiting && !closing) rl.prompt()
}

function send(text) {
  if (closing) return
  if (!socket || socket.destroyed || !socket.writable) {
    console.log('❌ Not connected to the agent. Is the service running?')
    return
  }
  waiting = true
  socket.write(JSON.stringify({ type: 'message', text }) + '\n')
}

function close() {
  closing = true
  pendingLines = []
  if (socket) socket.end()
  rl.close()
}

function handleLine(line) {
  if (!line.trim()) return

  if (/^\/(quit|exit)$/i.test(line.trim())) {
    console.log('👋 Goodbye.')
    close()
    return
  }

  if (waiting) {
    pendingLines.push(line)
    return
  }

  send(line)
}

function connect() {
  socket = net.connect(SOCKET)
  socket.setEncoding('utf8')

  let buffer = ''

  socket.on('connect', () => {
    console.log('💬 Connected to the WhatsApp agent.')
    console.log('   Type /help to see commands. /quit to close.\n')
    rl.prompt()
  })

  socket.on('data', chunk => {
    buffer += chunk
    let index
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim()
      buffer = buffer.slice(index + 1)
      if (!line) continue

      let data
      try {
        data = JSON.parse(line)
      } catch {
        console.log(`\n${line}`)
        continue
      }

      if (data.type === 'notice') {
        console.log(`\n${data.text}`)
        showPrompt()
        continue
      }

      if (data.type === 'response') {
        waiting = false
        console.log(`\n🤖 ${data.text}\n`)
        if (closing) continue
        if (pendingLines.length > 0) {
          const next = pendingLines.shift()
          send(next)
        } else {
          rl.prompt()
        }
      }
    }
  })

  socket.on('error', err => {
    if (closing) return
    if (err.code === 'ENOENT' || err.code === 'ECONNREFUSED') {
      console.error(
        '❌ Could not connect to the agent.\n' +
          '   Check that it is running and try again:\n' +
          '   whatsapp-agent status\n' +
          '   whatsapp-agent on'
      )
    } else {
      console.error('❌ Connection error:', err.message)
    }
  })

  socket.on('close', () => {
    if (!closing) {
      console.log('\n⚠️ The agent closed the connection (was the service restarted?).')
      rl.close()
    }
  })
}

rl.on('line', handleLine)
rl.on('SIGINT', () => {
  console.log('\n👋 Goodbye.')
  close()
})

connect()

'use strict'

// Shared process helpers (no external dependencies).

const { spawnSync } = require('child_process')

function run(command, args = [], options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: options.inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    input: options.input,
    timeout: options.timeout,
    env: options.env || process.env,
    cwd: options.cwd,
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024
  })
  return {
    ok: !result.error && result.status === 0,
    status: result.status,
    stdout: (result.stdout || '').trim(),
    stderr: (result.stderr || '').trim(),
    error: result.error
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// Synchronous wait for CLI operations that are not async.
function sleepSync(ms) {
  const end = Date.now() + Math.max(0, ms)
  const view = new Int32Array(new SharedArrayBuffer(4))
  while (Date.now() < end) {
    const remaining = end - Date.now()
    if (remaining <= 0) break
    try {
      Atomics.wait(view, 0, 0, Math.min(100, remaining))
    } catch {
      break
    }
  }
}

function fileExists(file) {
  try {
    return require('fs').existsSync(file)
  } catch {
    return false
  }
}

module.exports = {
  run,
  sleep,
  sleepSync,
  fileExists
}

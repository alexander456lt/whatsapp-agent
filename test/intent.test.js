'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const {
  normalize,
  detectLanguage,
  tr,
  actionHint,
  asksForLiveMonitoring,
  extractJSON,
  classifyConfirmation,
  smallTalkReply,
  sanitizeDecision,
  mentionsTaskId
} = require('../intent')

test('normalize strips accents, case and surrounding whitespace', () => {
  assert.equal(normalize('  ¡Hólá, señor!  '), '¡hola, senor!')
})

test('detectLanguage separates Spanish from English without false positives', () => {
  assert.equal(detectLanguage('Hola'), 'es')
  assert.equal(detectLanguage('¿Cómo estás?'), 'es')
  assert.equal(detectLanguage('lista las tareas'), 'es')
  assert.equal(detectLanguage('lee los mensajes de La Familia'), 'es')
  assert.equal(detectLanguage('Hello'), 'en')
  assert.equal(detectLanguage('read messages from La Familia'), 'en')
  assert.equal(detectLanguage('Good morning'), 'en')
  assert.equal(detectLanguage(''), 'en')
})

test('tr picks the localized string', () => {
  assert.equal(tr('en', 'Hello', 'Hola'), 'Hello')
  assert.equal(tr('es', 'Hello', 'Hola'), 'Hola')
})

test('smallTalkReply handles greetings in the user language without actions', () => {
  assert.equal(smallTalkReply('Hola'), '¡Hola! ¿En qué puedo ayudarte?')
  assert.equal(smallTalkReply('¡Hola!'), '¡Hola! ¿En qué puedo ayudarte?')
  assert.equal(smallTalkReply('Good morning'), 'Hello! How can I help you?')
  assert.equal(
    smallTalkReply('Hola, ¿cómo estás?'),
    '¡Estoy bien, gracias! ¿En qué puedo ayudarte?'
  )
  assert.equal(
    smallTalkReply('Gracias!'),
    '¡De nada! ¿Puedo ayudarte con algo más?'
  )
  assert.equal(
    smallTalkReply('adiós'),
    '¡Adiós! Aquí estaré si necesitas algo.'
  )
  assert.equal(smallTalkReply('Thanks!'), "You're welcome! Anything else I can help you with?")
  assert.equal(smallTalkReply('ok'), 'Got it. How can I help you?')

  assert.equal(smallTalkReply('Bonjour'), null)
  assert.equal(smallTalkReply('Read the messages from Juan'), null)
  assert.equal(smallTalkReply('Hola, lee los mensajes de Juan'), null)
  assert.equal(smallTalkReply('notify me when Ana writes'), null)
  assert.equal(smallTalkReply(''), null)
})

test('actionHint understands English and Spanish requests', () => {
  assert.match(actionHint('notify me when John writes'), /notify_person/)
  assert.match(actionHint('avísame cuando Ana escriba'), /notify_person/)
  assert.match(actionHint('monitorea el chat de clase'), /watch_chat/)
  assert.match(actionHint('respuesta automática en el grupo'), /auto_reply/)
  assert.match(actionHint('cancela la tarea T1'), /cancel_task/)
  assert.match(actionHint('muestra las tareas'), /list_tasks/)
  assert.equal(actionHint('Hola'), '')
})

test('asksForLiveMonitoring does not override summaries', () => {
  assert.equal(asksForLiveMonitoring('show me what they are writing'), true)
  assert.equal(asksForLiveMonitoring('show me what they are writing summary'), false)
  assert.equal(asksForLiveMonitoring('resumen de lo que escribieron'), false)
})

test('extractJSON parses JSON or falls back to a reply', () => {
  assert.deepEqual(extractJSON('{"action":"reply","text":"hi"}'), {
    action: 'reply',
    text: 'hi'
  })
  assert.deepEqual(extractJSON('```json\n{"action":"list_tasks"}\n```'), {
    action: 'list_tasks'
  })
  assert.deepEqual(extractJSON('plain text'), { action: 'reply', text: 'plain text' })
  assert.deepEqual(extractJSON(null), { action: 'reply', text: '' })
})

test('classifyConfirmation understands affirmatives and negatives', () => {
  assert.equal(classifyConfirmation('yes'), 'yes')
  assert.equal(classifyConfirmation('Sí, envíalo'), 'yes')
  assert.equal(classifyConfirmation('no'), 'no')
  assert.equal(classifyConfirmation('maybe later'), 'other')
})

test('sanitizeDecision drops placeholders, unknown actions and out-of-range limits', () => {
  assert.deepEqual(
    sanitizeDecision({ action: 'read_chat', chat: '<chat name>', limit: 25 }),
    { action: 'read_chat', limit: 25 }
  )
  assert.deepEqual(
    sanitizeDecision({
      action: 'notify_person',
      person: '<person>',
      chat: '<optional chat name>'
    }),
    { action: 'notify_person' }
  )
  assert.deepEqual(sanitizeDecision({ action: 'cancel_task', id: '<task id>' }), {
    action: 'cancel_task'
  })
  assert.deepEqual(
    sanitizeDecision({ action: 'read_chat', chat: 'Juan', limit: 500 }),
    { action: 'read_chat', chat: 'Juan', limit: 100 }
  )
  assert.deepEqual(
    sanitizeDecision({ action: 'notify_person', person: 'Ana', chat: 'Family' }),
    { action: 'notify_person', person: 'Ana', chat: 'Family' }
  )
  assert.deepEqual(sanitizeDecision({ action: 'hack', text: 'hello' }), {
    action: 'reply',
    text: 'hello'
  })
  assert.deepEqual(sanitizeDecision(null), { action: 'reply', text: '' })
})

test('mentionsTaskId requires the id or its number in the message', () => {
  assert.equal(mentionsTaskId('cancel task T1', 'T1'), true)
  assert.equal(mentionsTaskId('cancela la tarea t2', 'T2'), true)
  assert.equal(mentionsTaskId('cancela la tarea 3', 'T3'), true)
  assert.equal(mentionsTaskId('cancel the task', 'T1'), false)
  assert.equal(mentionsTaskId('Hola', 'T1'), false)
  assert.equal(mentionsTaskId('cancel task T10', 'T1'), false)
  assert.equal(mentionsTaskId('hola', '.*'), false)
})

'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')

const {
  normalize,
  detectLanguage,
  languageName,
  tr,
  actionHint,
  asksForLiveMonitoring,
  extractJSON,
  classifyConfirmation,
  smallTalkReply,
  capabilityReply,
  sanitizeDecision,
  mentionsTaskId
} = require('../intent')

test('normalize strips accents, case and surrounding whitespace', () => {
  assert.equal(normalize('  ¡Hólá, señor!  '), '¡hola, senor!')
})

test('detectLanguage identifies common languages without false positives', () => {
  assert.equal(detectLanguage('Hola'), 'es')
  assert.equal(detectLanguage('¿Cómo estás?'), 'es')
  assert.equal(detectLanguage('lista las tareas'), 'es')
  assert.equal(detectLanguage('lee los mensajes de La Familia'), 'es')
  assert.equal(detectLanguage('Hello'), 'en')
  assert.equal(detectLanguage('read messages from La Familia'), 'en')
  assert.equal(detectLanguage('Good morning'), 'en')
  assert.equal(detectLanguage('Bonjour, comment vas-tu ?'), 'fr')
  assert.equal(detectLanguage('Olá, tudo bem?'), 'pt')
  assert.equal(detectLanguage('Ciao, come stai?'), 'it')
  assert.equal(detectLanguage('Hallo, wie geht es dir?'), 'de')
  assert.equal(detectLanguage('Hoe gaat het?'), 'nl')
  assert.equal(detectLanguage('Merhaba, nasılsın?'), 'tr')
  assert.equal(detectLanguage('Cześć, jak się masz?'), 'pl')
  assert.equal(detectLanguage('Quelle est la capitale de la France ?'), 'fr')
  assert.equal(detectLanguage('Qual é a capital do Brasil?'), 'pt')
  assert.equal(detectLanguage("Qual è la capitale dell'Italia?"), 'it')
  assert.equal(detectLanguage('Was ist die Hauptstadt von Deutschland?'), 'de')
  assert.equal(detectLanguage('Wat is de hoofdstad van Nederland?'), 'nl')
  assert.equal(detectLanguage("Türkiye'nin başkenti neresi?"), 'tr')
  assert.equal(detectLanguage('Jaka jest stolica Polski?'), 'pl')
  assert.equal(detectLanguage('Какая столица России?'), 'ru')
  assert.equal(detectLanguage('Привіт, як справи?'), 'uk')
  assert.equal(detectLanguage('مرحبا، كيف حالك؟'), 'ar')
  assert.equal(detectLanguage('こんにちは'), 'ja')
  assert.equal(detectLanguage('你好吗'), 'zh')
  assert.equal(detectLanguage('안녕하세요'), 'ko')
  assert.equal(detectLanguage('Γεια σου'), 'el')
  assert.equal(detectLanguage('שלום'), 'he')
  assert.equal(detectLanguage('नमस्ते'), 'hi')
  assert.equal(detectLanguage('สวัสดี'), 'th')
  assert.equal(detectLanguage(''), 'und')
  assert.equal(detectLanguage('12345'), 'und')
  assert.equal(languageName('fr'), 'French')
  assert.equal(languageName('und'), null)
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

test('capabilityReply explains what the assistant can do in the user language', () => {
  assert.match(capabilityReply('What can you do?'), /read or summarize/)
  assert.match(capabilityReply('Explícame brevemente qué puedes hacer'), /Puedo leer o resumir/)
  assert.match(capabilityReply('Que peux-tu faire ?'), /Je peux lire ou résumer/)
  assert.match(capabilityReply('O que você pode fazer?'), /Posso ler ou resumir/)
  assert.match(capabilityReply('Cosa sai fare?'), /Posso leggere o riassumere/)
  assert.match(capabilityReply('Was kannst du machen?'), /Ich kann aktuelle Nachrichten/)
  assert.match(capabilityReply('help'), /read or summarize/)
  assert.match(capabilityReply('ayuda'), /Puedo leer o resumir/)

  assert.equal(capabilityReply('read the messages from Juan'), null)
  assert.equal(capabilityReply('avísame cuando Ana escriba'), null)
  assert.equal(capabilityReply(''), null)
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

test('sanitizeDecision rejects placeholders and ungrounded references', () => {
  assert.deepEqual(
    sanitizeDecision({ action: 'read_chat', chat: '<chat_name>', limit: 25 }),
    { action: 'read_chat', limit: 25 }
  )
  assert.deepEqual(
    sanitizeDecision({ action: 'read_chat', chat: 'general_chat' }, 'O que você pode fazer?'),
    { action: 'read_chat' }
  )
  assert.deepEqual(
    sanitizeDecision(
      { action: 'notify_person', person: 'Ana', chat: 'general' },
      'avísame cuando Ana escriba'
    ),
    { action: 'notify_person', person: 'Ana' }
  )
  assert.deepEqual(
    sanitizeDecision({ action: 'read_chat', chat: 'La Familia' }, 'lee los mensajes de La Familia'),
    { action: 'read_chat', chat: 'La Familia' }
  )
  assert.deepEqual(
    sanitizeDecision({ action: 'read_chat', chat: 'Juan' }, 'read the messages from Juan'),
    { action: 'read_chat', chat: 'Juan' }
  )
  assert.deepEqual(
    sanitizeDecision({ action: 'read_chat', chat: 'Ana' }, 'read the messages from Anabel'),
    { action: 'read_chat' }
  )
  assert.deepEqual(
    sanitizeDecision({ action: 'read_chat', chat: 'العائلة' }, 'اقرأ رسائل العائلة'),
    { action: 'read_chat', chat: 'العائلة' }
  )
  assert.deepEqual(
    sanitizeDecision({ action: 'read_chat', chat: 'Семья' }, 'прочитай сообщения Семья'),
    { action: 'read_chat', chat: 'Семья' }
  )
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

'use strict'

// Pure text helpers for interpreting user messages and AI decisions.

function normalize(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function actionHint(text) {
  const t = normalize(text)

  if (
    /(tell me|notify me|let me know|alert me|avisame|notificame|dime|alertame).*(when|if|cuando|si).*(writes?|sends?|replies?|messages?|escrib|envia|respond|mensaje)/.test(
      t
    )
  ) {
    return 'HINT: use the notify_person action.'
  }
  if (
    /(are writing|what they write|monitor|watch|live|real.?time|every new message|estan escribiendo|que escriben|monitorea|vigila|tiempo real|cada mensaje nuevo)/.test(
      t
    )
  ) {
    return 'HINT: use the watch_chat action.'
  }
  if (
    /(auto.?reply|reply automatically|answer automatically|respond automatically|respuesta automatica|responde automaticamente|responder automaticamente)/.test(
      t
    )
  ) {
    return 'HINT: use the auto_reply action.'
  }
  if (/(cancel|delete|remove|cancela|elimina|borra).*(task|tarea)/.test(t)) {
    return 'HINT: use the cancel_task action.'
  }
  if (/(list|show|see|which|lista|muestra|ver|cuales).*(tasks|tareas)/.test(t)) {
    return 'HINT: use the list_tasks action.'
  }
  return ''
}

function asksForLiveMonitoring(text) {
  const t = normalize(text)
  if (
    /(summary|summarize|recent messages|have written|said|history|resumen|resumir|mensajes recientes|historial|dijeron|dicho)/.test(
      t
    )
  ) {
    return false
  }
  return /(are writing|what they are writing|monitor|watch|live|real.?time|every new message|estan escribiendo|que escriben|monitorea|vigila|tiempo real|cada mensaje nuevo)/.test(
    t
  )
}

function extractJSON(text) {
  if (typeof text !== 'string') {
    return { action: 'reply', text: '' }
  }

  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) {
    return { action: 'reply', text: text.trim() }
  }

  try {
    const parsed = JSON.parse(text.slice(start, end + 1))
    return parsed && typeof parsed === 'object'
      ? parsed
      : { action: 'reply', text: text.trim() }
  } catch {
    return { action: 'reply', text: text.trim() }
  }
}

const AFFIRMATIVES = new Set([
  'yes', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'confirm', 'confirmed',
  'correct', 'go ahead', 'send it', 'do it', 'si', 'claro', 'confirmo',
  'correcto', 'enviar', 'envialo', 'mandalo'
])
const NEGATIVES = new Set([
  'no', 'nope', 'nah', 'cancel', 'stop', 'forget it', 'never', 'nop',
  'cancelar', 'nunca'
])

function classifyConfirmation(text) {
  const clean = normalize(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!clean) return 'other'
  if (/^(all right|alright|of course|sure thing)\b/.test(clean)) return 'yes'
  if (/^(no way|not a chance|better not)\b/.test(clean)) return 'no'

  const first = clean.split(' ')[0]
  if (AFFIRMATIVES.has(first)) return 'yes'
  if (NEGATIVES.has(first)) return 'no'
  return 'other'
}

function cleanSmallTalkText(text) {
  return normalize(text)
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function smallTalkReply(text) {
  const clean = cleanSmallTalkText(text)
  if (!clean) return null

  if (
    /^(?:(?:hola|hello|hi|hey) )?(?:how are you(?: doing)?|hows it going|how is it going|whats up|como estas|que tal|como te va|como andas)(?: (?:today|hoy))?$/.test(
      clean
    )
  ) {
    return "I'm doing well, thanks! How can I help you?"
  }
  if (
    /^(?:(?:hola|hello|hi|hey|buenas|salut|bonjour|ciao|hallo)(?: (?:there|bot|assistant|friend|amigo|amiga))?(?: |$)){1,3}$/.test(
      clean
    ) ||
    /^(?:good (?:morning|afternoon|evening)|buenos dias|buenas tardes|buenas noches|buen dia)$/.test(
      clean
    )
  ) {
    return 'Hello! How can I help you?'
  }
  if (
    /^(?:thanks|thank you|thanks a lot|thanks so much|thank you so much|thx|gracias|muchas gracias|mil gracias|merci)(?: (?:a lot|so much|bot))?$/.test(
      clean
    )
  ) {
    return "You're welcome! Anything else I can help you with?"
  }
  if (
    /^(?:bye|goodbye|bye bye|see you|see you later|see you soon|adios|chao|hasta luego|hasta manana|nos vemos)(?: (?:bot|friend))?$/.test(
      clean
    )
  ) {
    return 'Goodbye! I will be here if you need anything.'
  }
  if (
    /^(?:ok|okay|okey|vale|listo|entendido|perfecto|great|fine|got it|alright|all right|de acuerdo|sale)$/.test(
      clean
    )
  ) {
    return 'Got it. How can I help you?'
  }
  return null
}

const ALLOWED_ACTIONS = new Set([
  'reply',
  'read_chat',
  'send_message',
  'watch_chat',
  'notify_person',
  'auto_reply',
  'list_tasks',
  'cancel_task'
])

const PLACEHOLDER_VALUES = new Set([
  'name',
  'chat',
  'person',
  'placeholder',
  'chat name',
  'person name',
  'optional name',
  'optional chat',
  'optional chat name',
  'task id',
  'task',
  'id'
])

function cleanReference(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (!trimmed) return ''
  const key = normalize(trimmed)
    .replace(/^<+|>+$/g, '')
    .trim()
  if (PLACEHOLDER_VALUES.has(key)) return ''
  return trimmed
}

function sanitizeDecision(decision) {
  const value =
    decision && typeof decision === 'object' && !Array.isArray(decision)
      ? decision
      : {}
  const action = typeof value.action === 'string' ? value.action.trim() : ''
  if (!ALLOWED_ACTIONS.has(action)) {
    return {
      action: 'reply',
      text: typeof value.text === 'string' ? value.text.trim() : ''
    }
  }

  const clean = { action }
  for (const field of ['chat', 'person']) {
    const reference = cleanReference(value[field])
    if (reference) clean[field] = reference
  }
  if (typeof value.text === 'string' && value.text.trim()) {
    clean.text = value.text.trim()
  }
  if (typeof value.id === 'string') {
    const id = cleanReference(value.id)
    if (id) clean.id = id
  }
  if (value.limit !== undefined) {
    const parsed = Number.parseInt(value.limit, 10)
    if (Number.isFinite(parsed)) clean.limit = Math.min(Math.max(parsed, 1), 100)
  }
  return clean
}

function mentionsTaskId(message, id) {
  const cleanId = String(id || '').trim()
  if (!cleanId) return false
  const text = String(message || '')
  const escaped = cleanId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(text)) {
    return true
  }
  const match = /^t\s*(\d+)$/i.exec(cleanId)
  if (!match) return false
  return new RegExp(`(^|[^0-9])${match[1]}([^0-9]|$)`).test(text)
}

module.exports = {
  normalize,
  actionHint,
  asksForLiveMonitoring,
  extractJSON,
  classifyConfirmation,
  smallTalkReply,
  sanitizeDecision,
  mentionsTaskId
}

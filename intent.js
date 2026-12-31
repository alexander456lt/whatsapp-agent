'use strict'

// Pure text helpers for interpreting user messages and AI decisions.

function normalize(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function makeWordSet(words) {
  return new Set(words.split(/\s+/).filter(Boolean))
}

// Common function and content words used to identify the message language.
// Ambiguous short words shared by several languages are intentionally omitted
// to avoid false positives.
const LANGUAGE_WORDS = {
  en: makeWordSet(`
    the is are am be been being was were will would should could can
    what how when where which who why please hello hi hey thanks thank
    goodbye good morning afternoon evening well welcome anything else have
    has had want need help know tell give make get see look say said new all
    some more less very just now today tomorrow yesterday here there again
    still also only never always maybe doing done got understand request repeat
    send sent message messages chat chats group groups task tasks list show
    read write watch notify summary recent active connected agent yet find any
    named reply automatically auto cancel cancelled nothing expired ask able
    text or like i me my you your he she it we they their our this these those
    and but not yes okay with for from to of in on at by about into over under
    further once same such both each few other own than too
  `),
  es: makeWordSet(`
    hola buenas buenos dias tardes noches gracias adios chao como estas estan
    tal cuando donde quien quienes cual cuales cuanto cuanta cuantos cuantas
    lista listar muestrame muestra ver lee leer resumen resumir mensajes mensaje
    recientes tareas tarea cancela cancelar elimina eliminar borra borrar crea
    crear envia enviar manda mandar avisa avisame notifica notificame dime
    alerta alertame escribe escriba escriben escribiendo monitorea vigila
    respuesta automatica automatico responde responder automaticamente grupo
    grupos contacto persona quiero quieres puedes puedo podemos haz hazme favor
    estoy estas esta es estan ser fue son eres soy tengo tiene podrias cuentame
    explica explicame hora horas activas activa activo nada algo mas aqui
    estare necesitas encontre ningun llamado texto poder enviarlo confirmas
    enviar envio cancelado avisare de del la las el los un una unos unas mi mis
    tu tus su sus por para con sin en al se lo le les y o pero si no tambien
    solo aun antes despues sobre entre hasta desde mientras porque bien
    necesito necesita ayuda ayudame ayudarte sabes saber hacer haces funciona
    funcionas idioma espanol ingles vale listo entendido perfecto acuerdo mucho
    gusto encantado dame mira hay
  `),
  fr: makeWordSet(`
    bonjour bonsoir salut merci vous nous suis es etes sommes avez ont ai as
    avons veux voulez veulent peut pouvez pouvons peux dois doit devez faire
    fais faites sais savoir bien tres beaucoup aussi encore deja maintenant
    toujours jamais rien aide aider chose choses tache taches lire lis envoyer
    envoie envoyez surveiller surveille repondre reponds automatiquement resume
    resumer recents recentes groupe groupes demain hier heure heures pourquoi
    quand combien comment quelle quel quelles quels vas va allez allons vais
    parle parler parlez comprends comprend comprendre passe passer donne donner
    dis dire dites prends prendre mets mettre vois voir regarde regarder ecris
    ecrire ouvre ouvrir ferme fermer oui non avec pour dans sur mais ou et le
    la les des du au aux ce cette ces mon ma mes ton ta tes son sa ses votre vos
    notre nos leur leurs je tu il elle on qui que quoi dont est sont etait
    etaient un une de ca cela ceci ici
  `),
  pt: makeWordSet(`
    ola oi tudo bem obrigado obrigada voce voces estou estamos sou sao sera for
    foi era tem tenho temos quer quero queremos queres pode podes podemos
    poderia preciso precisa precisamos ajuda ajudar ajude favor bom boa dia
    tarde noite mensagem mensagens conversa conversas tarefa tarefas lista
    listar liste mostrar mostra mostre ler leia leiam enviar envie manda mandar
    avisar avise notificar notifique responder responda automaticamente resposta
    resumo resumir recentes novo nova hoje amanha ontem agora sempre nunca muito
    pouco mais menos tudo todos todas isto isso aqui ali onde quando quem qual
    quais porque consigo consegue consegues fazer faz faca fiz sabe sabes conhece
    chama nome grupo grupos contato contatos pessoa pessoas tchau adeus ate logo
    sim nao do da dos das um uma em no na nos nas ao aos com para por mas ou se
    seu sua seus suas ele ela eles elas como tambem ja so apenas ainda depois
    antes sobre entre
  `),
  it: makeWordSet(`
    ciao buongiorno buonasera buonanotte salve stai sta sto siamo siete sono sei
    bene grazie prego cosa quale quali qual quando dove chi perche come posso
    puoi puo possiamo potete voglio vuoi vuole vorrei bisogno aiuto aiutare
    aiutami fare fai fa fate sai sa sapere leggere leggi inviare manda mandare
    scrivere scrivi messaggio messaggi chat gruppo gruppi attivita compito
    compiti elenco elenca mostra mostrare notificare avvisare avvisami rispondere
    rispondi risposta automatica automatico automaticamente riassunto riassumere
    recenti nuovo nuova oggi domani ieri ora adesso sempre mai molto poco piu
    meno anche ancora gia tutto tutti tutte questo questa questi queste quello
    quella quelli quelle mio mia miei mie tuo tua tuoi tue suo sua loro con per
    senza tra fra sul sulla nel nella dei degli delle dal dalla al alla allo agli
    alle uno il lo gli le parlare parli parla dimmi dica dire dici buono buona
    giorno sera notte problema problemi aiutarmi potresti vorresti la un una che
    di del della dello da in su non si mi ti ci vi
  `),
  de: makeWordSet(`
    hallo servus moin guten morgen tag abend nacht wie geht gehts dir ihnen mir
    uns euch danke dank bitte gern gerne ich du er sie es wir ihr bin bist ist
    sind war waren habe hast hat haben habt kann kannst konnen konnte will
    willst wollen muss musst mussen soll sollst sollen darf durfen mochte
    mochtest mag magst machen mache machst macht tun tust tue lesen lies lese
    senden sende schick schicken schreibe schreiben nachricht nachrichten chat
    chats gruppe gruppen aufgabe aufgaben liste listen auflisten anzeigen zeige
    zeigen uberwachen beobachte benachrichtigen benachrichtige antworten
    antworte automatisch automatische zusammenfassung zusammenfassen neu neue
    neuen heute gestern jetzt immer nie viel wenig mehr weniger alles alle hier
    da dort wo wann warum wer welche welcher welches welchen verstehen verstehe
    helfen hilf hilfe brauche brauchen gut schlecht der die das den dem des ein
    eine einen einem einer und oder aber auch nicht kein keine mit von zu zum
    zur bei aus auf fur uber unter vor nach seit durch gegen ohne um bis
  `),
  nl: makeWordSet(`
    hoi goedemorgen goedemiddag goedenavond welterusten hoe gaat het bedankt
    dank alsjeblieft graag kun kunt kan kunnen je jij u wij we zij ze ik hij een
    dat dit deze wat waar wanneer wie waarom niet geen wel ja nee met voor van
    naar op bij over onder tussen door om en of maar want dus ook nog al pas
    heel erg veel weinig meer minder alles iets niets iemand niemand hier daar nu
    straks later vandaag morgen gisteren lezen lees stuur sturen bericht
    berichten chat chats taken taak lijst tonen laten zien melden waarschuwen
    automatisch antwoorden samenvatting recent recente groep groepen helpen
    wil wilt mag moeten heb hebt heeft hebben ben bent was waren wordt worden
    spreek spreken verstaan begrijp begrijpen doe doen maakt maken werk werkt
    werken hulp nodig sorry pardon oke ok de het is zijn zal zullen aan uit na
    tot als dan
  `),
  pl: makeWordSet(`
    czesc witaj hej siema dzien dobry dobranoc dziekuje prosze tak nie jak co
    gdzie kiedy kto dlaczego czy jest jestem jestes mam masz ma mamy maja chce
    chcesz chcemy mozna moge mozesz pomoc pomoz zrobic zrob pokaz pokazac liste
    listy lista zadania zadanie wiadomosc wiadomosci czat czaty czytaj czytac
    wyslij wyslac obserwuj obserwowac powiadom powiadomic odpowiedz odpowiedziec
    automatycznie podsumowanie podsumowac ostatnie nowe nowy grupa grupy
    dzisiaj jutro wczoraj teraz tutaj tam wszystko nic bardzo malo wiecej mniej
    tylko jeszcze juz zawsze nigdy moze trzeba bede bedzie sa jestesmy jestescie
    byli byly byc miec kogo komu ciebie mnie jego jej ich nas was pan pani sie
    na do dla ale lub
  `),
  tr: makeWordSet(`
    merhaba selam selamlar gunaydin iyi aksamlar geceler nasilsin nasilsiniz
    nasil neler yapabilirsin yapabilirim yapabilir yapmak yapar yap yapiyor
    tesekkurler tesekkur sagol sagolun evet hayir lutfen mesaj mesajlar mesaji
    mesajlari sohbet sohbetler gorev gorevler gorevi listede listele liste
    goster gosterir oku okur okumak gonder gonderir gondermek izle izler
    izlemek bildir bildirir bildirim otomatik yanitla yanit cevapla ozet ozetle
    son yeni bugun yarin dun simdi asla cok az daha gibi kadar sonra once
    burada orada her hic yine degil olur olmaz istiyorum istiyor ister istemek
    calis calisir calismak anlat anlatir soyle soyler soylemek anladim
    anlamadim tamam peki tamamdir kolay yardim yardimci eder ederim nedir
    nerede neresi nereye nereden kimin kime kimi hangi hangisi neden nicin ile
    bir ve bu su ben sen biz siz beni seni bize size var yok icin kac veya
    fakat ancak hem mi mu misin musun misiniz musunuz oldu
  `)
}

const LANGUAGE_NAMES = {
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  pt: 'Portuguese',
  it: 'Italian',
  de: 'German',
  nl: 'Dutch',
  tr: 'Turkish',
  pl: 'Polish',
  ru: 'Russian',
  uk: 'Ukrainian',
  ar: 'Arabic',
  he: 'Hebrew',
  ja: 'Japanese',
  zh: 'Chinese',
  ko: 'Korean',
  el: 'Greek',
  hi: 'Hindi',
  th: 'Thai'
}

function languageName(code) {
  return LANGUAGE_NAMES[code] || null
}

function detectLanguage(text) {
  const raw = String(text || '')
  if (!raw.trim()) return 'und'
  if (/[\u3040-\u30ff]/.test(raw)) return 'ja'
  if (/[\uac00-\ud7af]/.test(raw)) return 'ko'
  if (/[\u4e00-\u9fff]/.test(raw)) return 'zh'
  if (/[\u0600-\u06ff]/.test(raw)) return 'ar'
  if (/[\u0590-\u05ff]/.test(raw)) return 'he'
  if (/[\u0370-\u03ff]/.test(raw)) return 'el'
  if (/[\u0900-\u097f]/.test(raw)) return 'hi'
  if (/[\u0e00-\u0e7f]/.test(raw)) return 'th'
  if (/[\u0400-\u04ff]/.test(raw)) return /[іїєґ]/i.test(raw) ? 'uk' : 'ru'

  const words = normalize(
    raw
      .replace(/[ıİ]/g, 'i')
      .replace(/ł/g, 'l')
      .replace(/ß/g, 'ss')
  )
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 1)
  const unique = new Set(words)

  let best = 'und'
  let bestScore = 0
  let tied = false
  for (const [code, dictionary] of Object.entries(LANGUAGE_WORDS)) {
    let score = 0
    for (const word of unique) {
      if (dictionary.has(word)) score++
    }
    if (score > bestScore) {
      best = code
      bestScore = score
      tied = false
    } else if (score === bestScore && score > 0) {
      tied = true
    }
  }

  if (bestScore === 0 || tied) {
    if (/[¿¡ñ]/i.test(raw)) return 'es'
    if (!tied && bestScore > 0) return best
    return 'und'
  }
  return best
}

function tr(lang, english, spanish) {
  return lang === 'es' ? spanish : english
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
  'correcto', 'enviar', 'envialo', 'mandalo', 'oui', 'sim', 'si', 'sì', 'va bene',
  'ja', 'ok'
])
const NEGATIVES = new Set([
  'no', 'nope', 'nah', 'cancel', 'stop', 'forget it', 'never', 'nop',
  'cancelar', 'nunca', 'non', 'nao', 'nein'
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
  const lang = detectLanguage(text)

  if (
    /^(?:(?:hola|hello|hi|hey|buenas) )?(?:how are you(?: doing)?|hows it going|how is it going|whats up|como estas|que tal|como te va|como andas)(?: (?:today|hoy))?$/.test(
      clean
    )
  ) {
    return tr(
      lang,
      "I'm doing well, thanks! How can I help you?",
      '¡Estoy bien, gracias! ¿En qué puedo ayudarte?'
    )
  }
  if (
    /^(?:(?:hola|hello|hi|hey|buenas)(?: (?:there|bot|assistant|friend|amigo|amiga))?(?: |$)){1,3}$/.test(
      clean
    ) ||
    /^(?:good (?:morning|afternoon|evening)|buenos dias|buenas tardes|buenas noches|buen dia)$/.test(
      clean
    )
  ) {
    return tr(lang, 'Hello! How can I help you?', '¡Hola! ¿En qué puedo ayudarte?')
  }
  if (
    /^(?:thanks|thank you|thanks a lot|thanks so much|thank you so much|thx|gracias|muchas gracias|mil gracias)(?: (?:a lot|so much|bot))?$/.test(
      clean
    )
  ) {
    return tr(
      lang,
      "You're welcome! Anything else I can help you with?",
      '¡De nada! ¿Puedo ayudarte con algo más?'
    )
  }
  if (
    /^(?:bye|goodbye|bye bye|see you|see you later|see you soon|adios|chao|hasta luego|hasta manana|nos vemos)(?: (?:bot|friend))?$/.test(
      clean
    )
  ) {
    return tr(
      lang,
      'Goodbye! I will be here if you need anything.',
      '¡Adiós! Aquí estaré si necesitas algo.'
    )
  }
  if (
    /^(?:ok|okay|okey|vale|listo|entendido|perfecto|great|fine|got it|alright|all right|de acuerdo|sale)$/.test(
      clean
    )
  ) {
    return tr(lang, 'Got it. How can I help you?', 'Entendido. ¿En qué puedo ayudarte?')
  }
  return null
}

const CAPABILITY_REPLIES = {
  en:
    'I can read or summarize recent chat messages, send messages (with confirmation), ' +
    'watch chats, notify you when someone writes, reply automatically and manage tasks. ' +
    'Tell me which chat and what you need.',
  es:
    'Puedo leer o resumir los mensajes recientes de un chat, enviar mensajes (con confirmación), ' +
    'vigilar chats, avisarte cuando alguien escriba, responder automáticamente y gestionar tareas. ' +
    'Dime qué chat y qué necesitas.',
  fr:
    "Je peux lire ou résumer les messages récents d'un chat, envoyer des messages (avec confirmation), " +
    "surveiller des chats, vous prévenir lorsqu'une personne écrit, répondre automatiquement et gérer les tâches. " +
    'Dites-moi quel chat et ce dont vous avez besoin.',
  pt:
    'Posso ler ou resumir as mensagens recentes de um chat, enviar mensagens (com confirmação), ' +
    'monitorar chats, avisar quando alguém escrever, responder automaticamente e gerenciar tarefas. ' +
    'Diga qual chat e o que você precisa.',
  it:
    'Posso leggere o riassumere i messaggi recenti di una chat, inviare messaggi (con conferma), ' +
    'monitorare chat, avvisarti quando qualcuno scrive, rispondere automaticamente e gestire le attività. ' +
    'Dimmi quale chat e cosa ti serve.',
  de:
    'Ich kann aktuelle Nachrichten aus einem Chat lesen oder zusammenfassen, Nachrichten senden ' +
    '(mit Bestätigung), Chats überwachen, dich benachrichtigen, wenn jemand schreibt, automatisch ' +
    'antworten und Aufgaben verwalten. Sag mir, welcher Chat und was du brauchst.'
}

const CAPABILITY_PHRASES = {
  en: [
    'what can you do', 'what do you do', 'what are you able to do',
    'what are your capabilities', 'what are your features',
    'what are your functions', 'what are your skills', 'how can you help',
    'how do you work', 'who are you'
  ],
  es: [
    'que puedes hacer', 'que sabes hacer', 'que haces',
    'que eres capaz de hacer', 'para que sirves', 'como puedes ayudar',
    'como funcionas', 'que funciones tienes', 'cuales son tus funciones',
    'quien eres'
  ],
  fr: [
    'que peux tu faire', 'que sais tu faire', 'que fais tu',
    'tu peux faire quoi', 'que tu peux faire', 'comment peux tu aider',
    'a quoi sers tu', 'qui es tu', 'quelles sont tes fonctions',
    'quels sont tes fonctions', 'que peux tu m aider'
  ],
  pt: [
    'o que voce pode fazer', 'o que voce faz', 'que voce pode fazer',
    'que voce faz', 'o que sabe fazer', 'o que voce sabe fazer',
    'como voce pode ajudar', 'como pode ajudar', 'quem e voce',
    'quais sao suas funcoes', 'quais sao as suas funcoes'
  ],
  it: [
    'cosa sai fare', 'cosa puoi fare', 'che cosa sai fare',
    'che cosa puoi fare', 'cosa fai', 'cosa sei in grado di fare',
    'come puoi aiutare', 'chi sei', 'quali sono le tue funzioni'
  ],
  de: [
    'was kannst du machen', 'was kannst du tun', 'was kannst du',
    'was machst du', 'was sind deine fahigkeiten',
    'was sind deine funktionen', 'wie kannst du helfen', 'wer bist du'
  ]
}

const CAPABILITY_HELP_WORDS = {
  en: ['help'],
  es: ['ayuda'],
  fr: ['aide', 'aide moi'],
  pt: ['ajuda'],
  it: ['aiuto'],
  de: ['hilfe']
}

function capabilityReply(text) {
  const lang = detectLanguage(text)
  const reply = CAPABILITY_REPLIES[lang]
  if (!reply) return null
  const clean = cleanSmallTalkText(text)
  if (!clean) return null
  if ((CAPABILITY_HELP_WORDS[lang] || []).includes(clean)) return reply
  const padded = ` ${clean} `
  const matched = (CAPABILITY_PHRASES[lang] || []).some(phrase =>
    padded.includes(` ${phrase} `)
  )
  return matched ? reply : null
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
  'id',
  'any chat',
  'any person'
])

function cleanReference(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (!trimmed) return ''
  const key = normalize(trimmed)
    .replace(/^<+|>+$/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (PLACEHOLDER_VALUES.has(key)) return ''
  return trimmed
}

function isGroundedReference(message, reference) {
  const clean = value =>
    normalize(value)
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  const cleanMessage = clean(message)
  const haystack = ` ${cleanMessage} `
  const needle = clean(reference)
  if (!needle) return false
  if (/^[a-z0-9 ]+$/.test(needle)) {
    return haystack.includes(` ${needle} `)
  }
  return cleanMessage.includes(needle)
}

function sanitizeDecision(decision, message = null) {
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
    if (!reference) continue
    if (message !== null && !isGroundedReference(message, reference)) continue
    clean[field] = reference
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
}

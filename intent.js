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
    werken hulp nodig sorry pardon de het is zijn zal zullen aan uit na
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
  return normalize(
    String(text || '')
      .replace(/[ıİ]/g, 'i')
      .replace(/ł/g, 'l')
      .replace(/[أإآٱ]/g, 'ا')
  )
    .normalize('NFC')
    .replace(/[\u064b-\u065f\u0670]/g, '')
    .replace(/['\u2019]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const SMALL_TALK_REPLIES = {
  en: {
    howAreYou: "I'm doing well, thanks! How can I help you?",
    greeting: 'Hello! How can I help you?',
    thanks: "You're welcome! Anything else I can help you with?",
    bye: 'Goodbye! I will be here if you need anything.',
    ack: 'Got it. How can I help you?'
  },
  es: {
    howAreYou: '¡Estoy bien, gracias! ¿En qué puedo ayudarte?',
    greeting: '¡Hola! ¿En qué puedo ayudarte?',
    thanks: '¡De nada! ¿Puedo ayudarte con algo más?',
    bye: '¡Adiós! Aquí estaré si necesitas algo.',
    ack: 'Entendido. ¿En qué puedo ayudarte?'
  },
  fr: {
    howAreYou: 'Je vais bien, merci ! Comment puis-je vous aider ?',
    greeting: 'Bonjour ! Comment puis-je vous aider ?',
    thanks: 'De rien ! Puis-je vous aider avec autre chose ?',
    bye: 'Au revoir ! Je reste là si vous avez besoin de quelque chose.',
    ack: 'Bien reçu. Comment puis-je vous aider ?'
  },
  pt: {
    howAreYou: 'Estou bem, obrigado! Como posso ajudar?',
    greeting: 'Olá! Como posso ajudar?',
    thanks: 'De nada! Posso ajudar com mais alguma coisa?',
    bye: 'Até logo! Estarei aqui se precisar de algo.',
    ack: 'Entendido. Como posso ajudar?'
  },
  it: {
    howAreYou: 'Sto bene, grazie! Come posso aiutarti?',
    greeting: 'Ciao! Come posso aiutarti?',
    thanks: 'Prego! Posso aiutarti con altro?',
    bye: 'Arrivederci! Sarò qui se ti serve qualcosa.',
    ack: 'Capito. Come posso aiutarti?'
  },
  de: {
    howAreYou: 'Mir geht es gut, danke! Wie kann ich dir helfen?',
    greeting: 'Hallo! Wie kann ich dir helfen?',
    thanks: 'Gern geschehen! Kann ich dir noch bei etwas helfen?',
    bye: 'Auf Wiedersehen! Ich bin hier, wenn du etwas brauchst.',
    ack: 'Verstanden. Wie kann ich dir helfen?'
  },
  nl: {
    howAreYou: 'Het gaat goed, bedankt! Hoe kan ik je helpen?',
    greeting: 'Hallo! Hoe kan ik je helpen?',
    thanks: 'Graag gedaan! Kan ik je nog ergens mee helpen?',
    bye: 'Tot ziens! Ik ben er als je iets nodig hebt.',
    ack: 'Begrepen. Hoe kan ik je helpen?'
  },
  tr: {
    howAreYou: 'İyiyim, teşekkürler! Size nasıl yardımcı olabilirim?',
    greeting: 'Merhaba! Size nasıl yardımcı olabilirim?',
    thanks: 'Rica ederim! Başka bir konuda yardımcı olabilir miyim?',
    bye: 'Hoşça kalın! Bir şeye ihtiyacınız olursa buradayım.',
    ack: 'Anladım. Size nasıl yardımcı olabilirim?'
  },
  pl: {
    howAreYou: 'Mam się dobrze, dziękuję! Jak mogę ci pomóc?',
    greeting: 'Cześć! Jak mogę ci pomóc?',
    thanks: 'Nie ma za co! Mogę pomóc w czymś jeszcze?',
    bye: 'Do widzenia! Będę tutaj, jeśli czegoś potrzebujesz.',
    ack: 'Rozumiem. Jak mogę ci pomóc?'
  },
  ru: {
    howAreYou: 'У меня всё хорошо, спасибо! Чем могу помочь?',
    greeting: 'Привет! Чем могу помочь?',
    thanks: 'Пожалуйста! Могу помочь с чем-то ещё?',
    bye: 'До свидания! Я здесь, если что-то понадобится.',
    ack: 'Понял. Чем могу помочь?'
  },
  uk: {
    howAreYou: 'У мене все добре, дякую! Чим можу допомогти?',
    greeting: 'Привіт! Чим можу допомогти?',
    thanks: 'Будь ласка! Можу допомогти з чимось іншим?',
    bye: 'До побачення! Я тут, якщо щось потрібно.',
    ack: 'Зрозумів. Чим можу допомогти?'
  },
  ar: {
    howAreYou: 'أنا بخير، شكرًا! كيف يمكنني مساعدتك؟',
    greeting: 'مرحبًا! كيف يمكنني مساعدتك؟',
    thanks: 'على الرحب والسعة! هل يمكنني مساعدتك في شيء آخر؟',
    bye: 'إلى اللقاء! سأكون هنا إذا احتجت شيئًا.',
    ack: 'حسنًا. كيف يمكنني مساعدتك؟'
  },
  ja: {
    howAreYou: '元気です、ありがとうございます！どのようにお手伝いできますか？',
    greeting: 'こんにちは！どのようにお手伝いできますか？',
    thanks: 'どういたしまして！ほかに何かお手伝いできますか？',
    bye: 'さようなら！何かあればここにいます。',
    ack: '了解しました。どのようにお手伝いできますか？'
  },
  zh: {
    howAreYou: '我很好，谢谢！我能帮你什么？',
    greeting: '你好！我能帮你什么？',
    thanks: '不客气！还有什么需要我帮忙的吗？',
    bye: '再见！有需要的话我随时在这里。',
    ack: '明白了。我能帮你什么？'
  },
  ko: {
    howAreYou: '잘 지내고 있어요, 감사합니다! 무엇을 도와드릴까요?',
    greeting: '안녕하세요! 무엇을 도와드릴까요?',
    thanks: '천만에요! 다른 도움이 필요하신가요?',
    bye: '안녕히 가세요! 필요하시면 언제든지 여기 있어요.',
    ack: '알겠습니다. 무엇을 도와드릴까요?'
  },
  el: {
    howAreYou: 'Είμαι καλά, ευχαριστώ! Πώς μπορώ να σε βοηθήσω;',
    greeting: 'Γεια σου! Πώς μπορώ να σε βοηθήσω;',
    thanks: 'Παρακαλώ! Μπορώ να σε βοηθήσω με κάτι άλλο;',
    bye: 'Αντίο! Θα είμαι εδώ αν χρειαστείς κάτι.',
    ack: 'Εντάξει. Πώς μπορώ να σε βοηθήσω;'
  },
  he: {
    howAreYou: 'אני בסדר, תודה! איך אני יכול לעזור לך?',
    greeting: 'שלום! איך אני יכול לעזור לך?',
    thanks: 'על לא דבר! אפשר לעזור בעוד משהו?',
    bye: 'להתראות! אני כאן אם תצטרך משהו.',
    ack: 'הבנתי. איך אני יכול לעזור?'
  },
  hi: {
    howAreYou: 'मैं ठीक हूँ, धन्यवाद! मैं आपकी कैसे मदद कर सकता हूँ?',
    greeting: 'नमस्ते! मैं आपकी कैसे मदद कर सकता हूँ?',
    thanks: 'आपका स्वागत है! क्या मैं किसी और चीज़ में मदद कर सकता हूँ?',
    bye: 'अलविदा! ज़रूरत हो तो मैं यहाँ हूँ।',
    ack: 'समझ गया। मैं आपकी कैसे मदद कर सकता हूँ?'
  },
  th: {
    howAreYou: 'สบายดี ขอบคุณ! มีอะไรให้ช่วยไหม?',
    greeting: 'สวัสดี! มีอะไรให้ช่วยไหม?',
    thanks: 'ไม่เป็นไร! มีอะไรให้ช่วยอีกไหม?',
    bye: 'ลาก่อน! ถ้าต้องการอะไรบอกได้เลย',
    ack: 'เข้าใจแล้ว มีอะไรให้ช่วยไหม?'
  }
}

const SMALL_TALK_PHRASES = {
  fr: {
    greeting: ['bonjour', 'bonsoir', 'salut', 'coucou', 'bonjour a tous', 'bonjour tout le monde'],
    howAreYou: ['comment vas tu', 'comment allez vous', 'comment ca va', 'ca va', 'tu vas bien', 'vous allez bien', 'comment tu vas', 'comment vous allez'],
    thanks: ['merci', 'merci beaucoup', 'merci bien', 'merci infiniment'],
    bye: ['au revoir', 'a bientot', 'a plus', 'a demain', 'bonne journee', 'bonne soiree', 'bonne nuit'],
    ack: ['ok', 'daccord', 'tres bien', 'parfait', 'compris', 'entendu', 'bien recu', 'ca marche']
  },
  pt: {
    greeting: ['ola', 'oi', 'bom dia', 'boa tarde', 'boa noite', 'tudo bem', 'tudo bom', 'e ai'],
    howAreYou: ['como vai', 'como voce esta', 'como voce vai', 'como va', 'tudo certo', 'beleza', 'tudo joia'],
    thanks: ['obrigado', 'obrigada', 'muito obrigado', 'muito obrigada', 'valeu', 'brigado', 'brigada'],
    bye: ['tchau', 'adeus', 'ate logo', 'ate mais', 'ate breve', 'falou', 'fui'],
    ack: ['ok', 'certo', 'entendi', 'perfeito', 'beleza', 'combinado', 'ta bom', 'esta bem', 'esta certo', 'claro']
  },
  it: {
    greeting: ['ciao', 'buongiorno', 'buonasera', 'buon pomeriggio', 'salve', 'buongiorno a tutti'],
    howAreYou: ['come stai', 'come va', 'come sta', 'tutto bene', 'come te la passi', 'come stai oggi'],
    thanks: ['grazie', 'grazie mille', 'grazie tante', 'ti ringrazio', 'molte grazie'],
    bye: ['arrivederci', 'ciao ciao', 'a presto', 'a dopo', 'buonanotte', 'alla prossima', 'ci vediamo'],
    ack: ['ok', 'va bene', 'capito', 'perfetto', 'daccordo', 'ricevuto', 'certo', 'fantastico']
  },
  de: {
    greeting: ['hallo', 'guten morgen', 'guten tag', 'guten abend', 'servus', 'moin', 'moin moin'],
    howAreYou: ['wie geht es dir', 'wie geht es ihnen', 'wie gehts', 'wie gehts dir', 'wie gehts ihnen', 'alles gut', 'wie lauft es'],
    thanks: ['danke', 'danke schon', 'vielen dank', 'dankeschon', 'danke sehr', 'herzlichen dank'],
    bye: ['tschuss', 'auf wiedersehen', 'bis bald', 'bis spater', 'gute nacht', 'bis dann', 'mach es gut'],
    ack: ['ok', 'okay', 'alles klar', 'verstanden', 'genau', 'gut', 'passt', 'klar', 'super', 'prima']
  },
  nl: {
    greeting: ['hoi', 'hallo', 'goedemorgen', 'goedemiddag', 'goedenavond', 'goedendag', 'hey'],
    howAreYou: ['hoe gaat het', 'hoe is het', 'hoe gaat ie', 'alles goed', 'hoe gaat het met je', 'hoe gaat het met u'],
    thanks: ['bedankt', 'dank je', 'dank u', 'dankjewel', 'dank je wel', 'heel bedankt'],
    bye: ['doei', 'dag', 'tot ziens', 'tot straks', 'tot later', 'goedenacht', 'tot morgen'],
    ack: ['ok', 'okay', 'prima', 'begrepen', 'duidelijk', 'akkoord', 'top', 'mooi']
  },
  tr: {
    greeting: ['merhaba', 'selam', 'selamlar', 'gunaydin', 'iyi aksamlar', 'iyi geceler', 'iyi gunler', 'hosgeldin'],
    howAreYou: ['nasilsin', 'nasilsiniz', 'nasil gidiyor', 'iyi misin', 'iyi misiniz', 'ne haber', 'naber'],
    thanks: ['tesekkurler', 'tesekkur ederim', 'sagol', 'sagolun', 'cok tesekkurler', 'tesekkur', 'cok sagol'],
    bye: ['hosca kal', 'hosca kalin', 'gorusuruz', 'kendine iyi bak', 'bay bay', 'baybay', 'gorusmek uzere'],
    ack: ['tamam', 'peki', 'anladim', 'olur', 'tabi', 'harika', 'tamamdir', 'evet']
  },
  pl: {
    greeting: ['czesc', 'witaj', 'dzien dobry', 'dobry wieczor', 'hej', 'siema', 'hejka', 'witam'],
    howAreYou: ['jak sie masz', 'jak tam', 'co slychac', 'jak leci', 'wszystko dobrze', 'jak sie czujesz'],
    thanks: ['dziekuje', 'dzieki', 'dziekuje bardzo', 'bardzo dziekuje', 'wielkie dzieki'],
    bye: ['do widzenia', 'do zobaczenia', 'na razie', 'pa', 'pa pa', 'dobranoc', 'trzymaj sie', 'do jutra'],
    ack: ['ok', 'okej', 'dobrze', 'rozumiem', 'jasne', 'zgoda', 'super', 'swietnie', 'fajnie']
  },
  ru: {
    greeting: ['привет', 'здравствуйте', 'здравствуй', 'доброе утро', 'добрый день', 'добрый вечер', 'приветствую', 'хай'],
    howAreYou: ['как дела', 'как ты', 'как вы', 'как настроение', 'все хорошо', 'как сам', 'как оно'],
    thanks: ['спасибо', 'благодарю', 'спасибо большое', 'огромное спасибо', 'спасибо огромное'],
    bye: ['пока', 'до свидания', 'до встречи', 'до завтра', 'спокойной ночи', 'всего доброго', 'увидимся', 'пока пока'],
    ack: ['ок', 'хорошо', 'понял', 'поняла', 'ладно', 'ясно', 'отлично', 'договорились', 'ага']
  },
  uk: {
    greeting: ['привіт', 'вітаю', 'доброго ранку', 'добрий день', 'добрий вечір', 'доброго дня', 'доброго вечора', 'хай'],
    howAreYou: ['як справи', 'як ти', 'як ви', 'як настрій', 'все добре', 'як сам', 'як воно'],
    thanks: ['дякую', 'дякую велике', 'щиро дякую', 'спасибі', 'дуже дякую'],
    bye: ['до побачення', 'до зустрічі', 'до завтра', 'на добраніч', 'бувай', 'па', 'побачимось', 'щасливо'],
    ack: ['ок', 'добре', 'зрозумів', 'зрозуміла', 'гаразд', 'ясно', 'відмінно', 'домовились', 'так']
  },
  ar: {
    greeting: ['مرحبا', 'اهلا', 'اهلا وسهلا', 'السلام عليكم', 'سلام', 'صباح الخير', 'مساء الخير', 'صباح النور', 'مساء النور', 'هلا'],
    howAreYou: ['كيف حالك', 'كيفك', 'كيف الحال', 'شلونك', 'كيف الامور', 'كيف حالكم', 'اخبارك'],
    thanks: ['شكرا', 'شكرا جزيلا', 'مشكور', 'يعطيك العافية', 'شكرا لك', 'الف شكر'],
    bye: ['مع السلامة', 'الى اللقاء', 'وداعا', 'تصبح على خير', 'باي', 'الى اللقاء قريبا'],
    ack: ['حسنا', 'تمام', 'موافق', 'فهمت', 'ماشي', 'اوكي', 'طيب', 'حاضر', 'نعم']
  },
  ja: {
    greeting: ['こんにちは', 'こんばんは', 'おはよう', 'おはようございます', 'やあ', 'はじめまして', 'ヤッホー', 'どうも'],
    howAreYou: ['お元気ですか', 'げんきですか', '元気', '調子はどうですか', '最近どうですか', '元気ですか', '調子どう'],
    thanks: ['ありがとう', 'ありがとうございます', 'ありがとうございました', 'どうもありがとう', 'サンキュー', '感謝します'],
    bye: ['さようなら', 'さよなら', 'またね', 'じゃあね', 'おやすみなさい', 'おやすみ', 'バイバイ', 'またあとで'],
    ack: ['了解', 'わかりました', '分かりました', 'オッケー', 'ok', 'はい', 'うん', '了解です', 'なるほど']
  },
  zh: {
    greeting: ['你好', '您好', '早上好', '下午好', '晚上好', '嗨', '哈喽', '大家好', '早安'],
    howAreYou: ['你好吗', '您好吗', '最近怎么样', '你怎么样', '最近好吗', '还好吗', '过得怎么样'],
    thanks: ['谢谢', '谢谢你', '谢谢您', '多谢', '感谢', '非常感谢'],
    bye: ['再见', '拜拜', '回头见', '晚安', '明天见', '再会'],
    ack: ['好的', '好', '明白了', '懂了', '知道了', '可以', '行', '嗯', '没问题', '收到']
  },
  ko: {
    greeting: ['안녕하세요', '안녕', '반가워요', '좋은 아침이에요', '좋은 아침'],
    howAreYou: ['잘 지내세요', '잘 지내', '어떻게 지내세요', '어떻게 지내', '요즘 어때요'],
    thanks: ['감사합니다', '고마워요', '고맙습니다', '감사해요', '고마워'],
    bye: ['안녕히 가세요', '안녕히 계세요', '잘 가요', '다음에 봐요', '잘 자요'],
    ack: ['알겠습니다', '알겠어요', '네', '좋아요', '오케이', 'ok', '그래요']
  },
  el: {
    greeting: ['γεια σου', 'γεια σας', 'γεια', 'καλημερα', 'καλησπερα', 'καληνυχτα'],
    howAreYou: ['τι κανεις', 'τι κανετε', 'πως εισαι', 'πως ειστε', 'ολα καλα'],
    thanks: ['ευχαριστω', 'ευχαριστω πολυ', 'σας ευχαριστω'],
    bye: ['αντιο', 'τα λεμε', 'καληνυχτα', 'στο καλο'],
    ack: ['ενταξει', 'οκ', 'καταλαβα', 'τελεια']
  },
  he: {
    greeting: ['שלום', 'היי', 'אהלן', 'בוקר טוב', 'ערב טוב', 'צהריים טובים'],
    howAreYou: ['מה שלומך', 'מה נשמע', 'איך אתה', 'איך את', 'הכל בסדר'],
    thanks: ['תודה', 'תודה רבה', 'תודות'],
    bye: ['להתראות', 'ביי', 'לילה טוב', 'נתראה'],
    ack: ['בסדר', 'אוקיי', 'הבנתי', 'סבבה', 'מעולה', 'טוב']
  },
  hi: {
    greeting: ['नमस्ते', 'नमस्कार', 'हैलो', 'सुप्रभात', 'शुभ संध्या'],
    howAreYou: ['कैसे हो', 'कैसी हो', 'कैसे हैं', 'आप कैसे हैं', 'सब ठीक है'],
    thanks: ['धन्यवाद', 'शुक्रिया', 'बहुत धन्यवाद'],
    bye: ['अलविदा', 'फिर मिलेंगे', 'शुभ रात्रि', 'बाय'],
    ack: ['ठीक है', 'ओके', 'समझ गया', 'हाँ', 'बिल्कुल']
  },
  th: {
    greeting: ['สวัสดี', 'สวัสดีครับ', 'สวัสดีค่ะ', 'หวัดดี', 'อรุณสวัสดิ์'],
    howAreYou: ['สบายดีไหม', 'เป็นยังไงบ้าง', 'สบายดีหรือเปล่า', 'วันนี้เป็นยังไงบ้าง'],
    thanks: ['ขอบคุณ', 'ขอบคุณครับ', 'ขอบคุณค่ะ', 'ขอบใจ'],
    bye: ['ลาก่อน', 'บ๊ายบาย', 'แล้วเจอกัน', 'ฝันดี'],
    ack: ['โอเค', 'ได้', 'เข้าใจแล้ว', 'เรียบร้อย', 'ตกลง']
  }
}

for (const entry of Object.values(SMALL_TALK_PHRASES)) {
  for (const intent of Object.keys(entry)) {
    entry[intent] = entry[intent].map(phrase => cleanSmallTalkText(phrase))
  }
}

function lexiconIntent(clean, entry) {
  for (const intent of ['howAreYou', 'greeting', 'thanks', 'bye', 'ack']) {
    if ((entry[intent] || []).includes(clean)) return intent
  }
  for (const greeting of entry.greeting || []) {
    for (const question of entry.howAreYou || []) {
      if (clean === `${greeting} ${question}` || clean === `${question} ${greeting}`) {
        return 'howAreYou'
      }
    }
  }
  return null
}

function smallTalkReply(text, lang = detectLanguage(text)) {
  const clean = cleanSmallTalkText(text)
  if (!clean) return null

  if (lang === 'en' || lang === 'es' || lang === 'und') {
    const legacy = cleanSmallTalkLegacy(clean, lang)
    if (legacy) return legacy
  }

  const own = SMALL_TALK_PHRASES[lang]
  if (own) {
    const intent = lexiconIntent(clean, own)
    if (intent) return SMALL_TALK_REPLIES[lang][intent]
  }

  // Exact phrases from another language still get a localized reply even when
  // the heuristic detector could not identify the language.
  if (clean.length >= 4) {
    for (const [code, entry] of Object.entries(SMALL_TALK_PHRASES)) {
      if (code === lang) continue
      const intent = lexiconIntent(clean, entry)
      if (intent && intent !== 'ack') {
        return SMALL_TALK_REPLIES[code][intent]
      }
    }
  }
  return null
}

function cleanSmallTalkLegacy(clean, lang) {
  if (
    /^(?:(?:hola|hello|hi|hey|buenas) )?(?:how are you(?: doing)?|hows it going|how is it going|whats up|como estas|que tal|como te va|como andas)(?: (?:today|hoy))?$/.test(
      clean
    )
  ) {
    return tr(lang, SMALL_TALK_REPLIES.en.howAreYou, SMALL_TALK_REPLIES.es.howAreYou)
  }
  if (
    /^(?:(?:hola|hello|hi|hey|buenas)(?: (?:there|bot|assistant|friend|amigo|amiga))?(?: |$)){1,3}$/.test(
      clean
    ) ||
    /^(?:good (?:morning|afternoon|evening)|buenos dias|buenas tardes|buenas noches|buen dia)$/.test(
      clean
    )
  ) {
    return tr(lang, SMALL_TALK_REPLIES.en.greeting, SMALL_TALK_REPLIES.es.greeting)
  }
  if (
    /^(?:thanks|thank you|thanks a lot|thanks so much|thank you so much|thx|gracias|muchas gracias|mil gracias)(?: (?:a lot|so much|bot))?$/.test(
      clean
    )
  ) {
    return tr(lang, SMALL_TALK_REPLIES.en.thanks, SMALL_TALK_REPLIES.es.thanks)
  }
  if (
    /^(?:bye|goodbye|bye bye|see you|see you later|see you soon|adios|chao|hasta luego|hasta manana|nos vemos)(?: (?:bot|friend))?$/.test(
      clean
    )
  ) {
    return tr(lang, SMALL_TALK_REPLIES.en.bye, SMALL_TALK_REPLIES.es.bye)
  }
  if (
    /^(?:ok|okay|okey|vale|listo|entendido|perfecto|great|fine|got it|alright|all right|de acuerdo|sale)$/.test(
      clean
    )
  ) {
    return tr(lang, SMALL_TALK_REPLIES.en.ack, SMALL_TALK_REPLIES.es.ack)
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
    'antworten und Aufgaben verwalten. Sag mir, welcher Chat und was du brauchst.',
  nl:
    'Ik kan recente chatberichten lezen of samenvatten, berichten versturen (met bevestiging), ' +
    'chats volgen, je waarschuwen wanneer iemand schrijft, automatisch antwoorden en taken beheren. ' +
    'Vertel me welke chat en wat je nodig hebt.',
  tr:
    'Son sohbet mesajlarını okuyabilir veya özetleyebilir, mesaj gönderebilir (onaylı), sohbetleri ' +
    'izleyebilir, biri yazdığında seni bilgilendirebilir, otomatik yanıtlayabilir ve görevleri ' +
    'yönetebilirim. Hangi sohbet ve neye ihtiyacın olduğunu söyle.',
  pl:
    'Mogę czytać lub podsumowywać ostatnie wiadomości z czatu, wysyłać wiadomości (z potwierdzeniem), ' +
    'obserwować czaty, powiadamiać cię, gdy ktoś napisze, odpowiadać automatycznie i zarządzać zadaniami. ' +
    'Powiedz, który czat i czego potrzebujesz.',
  ru:
    'Я могу читать или кратко излагать последние сообщения в чате, отправлять сообщения ' +
    '(с подтверждением), отслеживать чаты, уведомлять тебя, когда кто-то пишет, отвечать ' +
    'автоматически и управлять задачами. Скажи, какой чат и что тебе нужно.',
  uk:
    'Я можу читати або переказувати останні повідомлення в чаті, надсилати повідомлення ' +
    '(з підтвердженням), стежити за чатами, повідомляти тебе, коли хтось пише, відповідати ' +
    'автоматично та керувати завданнями. Скажи, який чат і що тобі потрібно.',
  ar:
    'أستطيع قراءة رسائل المحادثات الأخيرة أو تلخيصها، وإرسال الرسائل (بعد التأكيد)، ومراقبة ' +
    'المحادثات، وإشعارك عندما يكتب شخص ما، والرد تلقائيًا، وإدارة المهام. أخبرني ما هي المحادثة وماذا تحتاج.',
  ja:
    '最近のチャットメッセージの読み取りや要約、メッセージの送信（確認あり）、チャットの監視、' +
    '相手が書き込んだときの通知、自動返信、タスク管理ができます。チャット名とご用件を教えてください。',
  zh:
    '我可以读取或总结最近的聊天消息、发送消息（需确认）、监视聊天、在有人发消息时通知你、' +
    '自动回复以及管理任务。告诉我聊天名称和你的需求。',
  ko:
    '최근 채팅 메시지를 읽거나 요약하고, 메시지를 보내고(확인 후), 채팅을 지켜보고, 누군가 ' +
    '메시지를 보내면 알려주고, 자동으로 답장하고, 작업을 관리할 수 있습니다. 어떤 채팅에서 ' +
    '무엇이 필요한지 알려주세요.',
  el:
    'Μπορώ να διαβάσω ή να συνοψίσω πρόσφατα μηνύματα συνομιλίας, να στείλω μηνύματα (με ' +
    'επιβεβαίωση), να παρακολουθήσω συνομιλίες, να σε ειδοποιήσω όταν κάποιος γράφει, να ' +
    'απαντήσω αυτόματα και να διαχειριστώ εργασίες. Πες μου ποια συνομιλία και τι χρειάζεσαι.',
  he:
    'אני יכול לקרוא או לסכם הודעות צ\'אט אחרונות, לשלוח הודעות (עם אישור), לעקוב אחרי צ\'אטים, ' +
    'ליידע אותך כשמישהו כותב, להשיב אוטומטית ולנהל משימות. ספר לי איזה צ\'אט ומה אתה צריך.',
  hi:
    'मैं हाल की चैट संदेश पढ़ या सारांशित कर सकता हूँ, संदेश भेज सकता हूँ (पुष्टि के साथ), चैट पर ' +
    'नज़र रख सकता हूँ, किसी के लिखने पर आपको सूचित कर सकता हूँ, स्वचालित जवाब दे सकता हूँ और ' +
    'कार्य प्रबंधित कर सकता हूँ। बताइए कौन सी चैट और आपको क्या चाहिए।',
  th:
    'ฉันสามารถอ่านหรือสรุปข้อความแชทล่าสุด ส่งข้อความ (เมื่อยืนยันแล้ว) เฝ้าดูแชท แจ้งเตือนคุณเมื่อมีคนส่งข้อความ ' +
    'ตอบกลับอัตโนมัติ และจัดการงานได้ บอกฉันได้เลยว่าแชทไหนและต้องการอะไร'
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
  ],
  nl: [
    'wat kun je doen', 'wat kan je doen', 'wat kun jij doen', 'wat doe je',
    'waarmee kun je helpen', 'hoe kun je helpen', 'wie ben je',
    'wat zijn je mogelijkheden'
  ],
  tr: [
    'neler yapabilirsin', 'neler yapabilirsiniz', 'ne yapabilirsin',
    'ne yapabilirsiniz', 'neler yapabiliyorsun', 'ne yapabiliyorsun',
    'ne yaparsin', 'yapabileceklerin neler', 'nasil yardimci olabilirsin',
    'kimsin'
  ],
  pl: [
    'co mozesz zrobic', 'co potrafisz', 'co potrafisz zrobic',
    'czym sie zajmujesz', 'w czym mozesz pomoc', 'jak mozesz pomoc',
    'co mozesz dla mnie zrobic', 'kim jestes'
  ],
  ru: [
    'что ты умеешь', 'что ты умеешь делать', 'что можешь делать',
    'что ты можешь', 'что можешь', 'чем можешь помочь',
    'как ты можешь помочь', 'кто ты', 'твои возможности'
  ],
  uk: [
    'що ти вмієш', 'що ти вмієш робити', 'що можеш робити',
    'що ти можеш', 'що можеш', 'чим можеш допомогти',
    'як ти можеш допомогти', 'хто ти', 'твої можливості'
  ],
  ar: [
    'ماذا يمكنك ان تفعل', 'ماذا تستطيع ان تفعل', 'ما الذي يمكنك فعله',
    'ماذا تفعل', 'ما قدراتك', 'كيف يمكنك مساعدتي', 'من انت', 'ما خدماتك'
  ],
  ja: [
    '何ができますか', 'なにができますか', '何ができる', 'できること',
    '何をしてくれる', '何ができるの', 'どんなことができる', 'あなたは誰',
    '誰ですか'
  ],
  zh: [
    '你能做什么', '你可以做什么', '你会做什么', '你能干什么',
    '你有什么功能', '你能帮我什么', '你是谁', '怎么用'
  ],
  ko: [
    '뭘 할 수 있어', '뭐 할 수 있어', '무엇을 할 수 있어',
    '무엇을 할 수 있나요', '뭘 할 수 있나요', '어떤 일을 할 수 있어',
    '무슨 일을 할 수 있어', '누구세요', '너는 누구야'
  ],
  el: [
    'τι μπορεις να κανεις', 'τι ξερεις να κανεις', 'τι κανεις',
    'πως μπορεις να βοηθησεις', 'ποιος εισαι', 'τι δυνατοτητες εχεις'
  ],
  he: [
    'מה אתה יכול לעשות', 'מה את יכולה לעשות', 'מה אפשר לעשות',
    'מה אתה יודע לעשות', 'איך אתה יכול לעזור', 'מי אתה',
    'מה התכונות שלך'
  ],
  hi: [
    'आप क्या कर सकते हैं', 'तुम क्या कर सकते हो', 'आप क्या करते हैं',
    'आप कैसे मदद कर सकते हैं', 'तुम कौन हो', 'आप कौन हैं',
    'आपकी क्षमताएं क्या हैं'
  ],
  th: [
    'คุณทําอะไรได้บ้าง', 'คุณทำอะไรได้บ้าง', 'คุณท่าอะไรได้บ้าง',
    'คุณช่วยอะไรได้บ้าง', 'คุณเป็นใคร'
  ]
}

for (const [code, phrases] of Object.entries(CAPABILITY_PHRASES)) {
  CAPABILITY_PHRASES[code] = phrases.map(phrase => cleanSmallTalkText(phrase))
}

const CAPABILITY_HELP_WORDS = {
  en: ['help'],
  es: ['ayuda'],
  fr: ['aide'],
  pt: ['ajuda'],
  it: ['aiuto'],
  de: ['hilfe'],
  nl: ['help'],
  tr: ['yardim'],
  pl: ['pomoc'],
  ru: ['помощь'],
  uk: ['допомога'],
  ar: ['مساعدة'],
  ja: ['ヘルプ', '助けて'],
  zh: ['帮助'],
  ko: ['도움', '도움말'],
  el: ['βοηθεια'],
  he: ['עזרה'],
  hi: ['मदद'],
  th: ['ช่วยด้วย']
}

function capabilityReply(text) {
  const lang = detectLanguage(text)
  const reply = CAPABILITY_REPLIES[lang]
  if (!reply) return null
  const clean = cleanSmallTalkText(text)
  if (!clean) return null
  if ((CAPABILITY_HELP_WORDS[lang] || []).includes(clean)) return reply
  const padded = ` ${clean} `
  const matched = (CAPABILITY_PHRASES[lang] || []).some(phrase => {
    if (padded.includes(` ${phrase} `)) return true
    return !/^[a-z0-9 ]+$/.test(phrase) && clean.includes(phrase)
  })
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

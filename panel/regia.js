import {t as ui, errorText, initLanguage} from './locale.js'
import {loadPortrait} from './portrait.js'
import {installLayout,key as layoutKey,clean} from './layout.js'
import { wireGraph, elapsedLabel } from './organization.js'
import { roster } from './matrix.js'
import { createReviewController } from './review.js'
// La colla del pannello: chiede il quadro al worker, lo ridisegna quando cambia e inoltra i clic.
// Tutto l'HTML viene da viste.js. Il pannello non chiama mai la rete né la CLI: parla solo col worker.
import * as V from './viste.js'
import { T } from './testi.js'

const api = globalThis.orca
const $ = (id) => document.getElementById(id)
const VISTE = { doing: V.doing, pending: V.pending, completed: V.completed, panoramica: V.panoramica, coda: V.coda, flussi: V.flussi, ufficio: V.ufficio, contesto: V.contesto, incroci: V.incroci, review: V.pending }
let reviewState = null
let reviewUnreviewedPrev = null
let reviewNewPulse = false
const reviewCtrl = createReviewController({
  mode: 'ipc',
  getState: () => api.plugin.request('beta.review.state', { forceScan: false }),
  refresh: () => api.plugin.request('beta.review.refresh', {}),
  saveDecision: (payload) => api.plugin.request('beta.review.decision', payload ?? {}),
  saveBatch: (payload) => api.plugin.request('beta.review.batch', payload ?? {}),
  saveCrop: (payload) => api.plugin.request('beta.review.crop', payload ?? {}),
  deleteCrop: (payload) => api.plugin.request('beta.review.cropDelete', payload ?? {}),
  updateAutoPass: (payload) => api.plugin.request('beta.review.autopass', payload ?? {}),
  updateOptIn: (payload) => api.plugin.request('beta.review.optin', payload ?? {}),
  sendFeedback: (payload) => api.plugin.request('beta.review.sendFeedback', payload ?? {}),
  exportStandards: () => api.plugin.request('beta.review.exportStandards', {}),
  getThumbnail: (id, side) => api.plugin.request('beta.review.thumb', { id, side }),
  imageChunk: input => api.plugin.request('beta.review.imageChunk', input),
  getExport: (scope) => api.plugin.request('beta.review.export', scope ?? {}),
  openFull: (id) => api.plugin.request('beta.review.openFull', id ? { id } : {}),
  moveWindow: () => api.plugin.request('beta.review.moveWindow', {})
}, {
  onFallbackZoom: () => {
    if (!document.body.classList.contains('zoomed')) $('zoom')?.click()
  },
  onFullTabOpened: () => {
    scelte.fullTabOpen = true
    scelte.showReviewInSidebar = false
    if (!document.body.classList.contains('zoomed') && (vista === 'pending' || vista === 'review')) {
      vista = 'panoramica'
      disegna()
    }
  }
})
function showVersion(version) {
  if (typeof version !== 'string' || !version.trim()) return
  const el=$('beta-ver')
  if (el && el.textContent !== `v${version}`) {
    el.textContent=`v${version}`
    el.title=`Beta Hub v${version}`
  }
}
// A large or unavailable media folder must not delay the header.
void api.plugin.request('beta.version', {}).then(showVersion).catch(()=>{})
let reviewRevision = 0
function applyReviewState(next) {
  if (!next || typeof next !== 'object') return
  const prevUnreviewed = reviewUnreviewedPrev
  const nextUnreviewed = Number(next.stats?.unreviewed ?? 0)
  reviewState = next
  reviewUnreviewedPrev = nextUnreviewed
  reviewRevision++
  showVersion(next.version)
  if (next.tabPageId) scelte.fullTabOpen = true
  if (prevUnreviewed !== null && nextUnreviewed > prevUnreviewed && !fermo) {
    reviewNewPulse = true
    setTimeout(() => { reviewNewPulse = false; paintReviewBadge() }, 900)
  }
  reviewCtrl.updateData(next)
  paintReviewBadge()
  if (quadro && (vista === 'panoramica' || vista === 'pending' || vista === 'completed')) disegna()
}
function paintReviewBadge() {
  const tabBtn = document.querySelector('#schede button[data-vista="pending"]')
  if (!tabBtn) return
  const rvCount = Number(reviewState?.stats?.unreviewed ?? 0)
  const decCount = quadro ? V.tasks(quadro).pending.length : 0
  const count = rvCount + decCount
  let badge = tabBtn.querySelector('.rv-tab-badge')
  if (count > 0) {
    if (!badge) {
      badge = document.createElement('span')
      badge.className = 'rv-tab-badge'
      tabBtn.append(badge)
    }
    if (badge.textContent !== String(count)) badge.textContent = String(count)
  } else if (badge) {
    badge.remove()
  }
  tabBtn.classList.toggle('rv-has-new', Boolean(reviewNewPulse))
}
function completedTitlesFromQuadro() {
  const done = quadro?.board?.completed || []
  return done
    .map((r) => String(r?.title || '').trim())
    .filter((t) => t.length >= 3)
    .slice(0, 80)
}
let reviewPoll
function pollReview(forceScan = false) {
  if (reviewPoll || document.hidden) return reviewPoll
  const revision = reviewRevision
  // State reads do not echo beta.review.changed back to the same panel.
  reviewPoll = api.plugin.request('beta.review.state', { forceScan, completedTitles: completedTitlesFromQuadro() })
    .then(next => { if (revision === reviewRevision) applyReviewState(next) })
    .catch(() => {})
    .finally(() => { reviewPoll = null })
  return reviewPoll
}

// Fermo: lo chiede il sistema («riduci movimento») oppure l'impostazione «Animations: off» del plugin, che
// arriva col quadro e mette la classe `fermo` sulla pagina (il CSS ferma tutto anche lì).
const diSistema = matchMedia('(prefers-reduced-motion: reduce)').matches
let fermo = diSistema
function animazioni(q) {
  fermo = diSistema || Boolean(q && q.fermo)
  document.documentElement.classList.toggle('fermo', fermo)
}

let quadro = null
let ricevuto = null
let completo = false
let erroreLettura = ''
let richiesta = 0

// Keep diagnostics out of the sticky header's flow, including multi-line errors.
const fonti = $('fonti')
$('scr').closest('footer').append(fonti)
Object.assign(fonti.style, { position: 'absolute', bottom: '100%', left: '0', right: '0',
  maxHeight: '30vh', overflow: 'auto', background: 'var(--fondo)', paddingBottom: '6px' })
function stato(ora) {
  const avviso = erroreLettura ? `<span class="fonte guasto">${V.e(erroreLettura)}</span>` : ''
  metti(fonti, avviso + (ricevuto ? V.fonti(ricevuto, ora) : ''), 'fonti')
}

let vista = 'panoramica'
// `aperte`: le voci della coda con la domanda aperta (per uid), così un ridisegno non le richiude.
// Della coda: `filtro` («oggi», «decidere», «corso»), `progetto` (una corsia sola; undefined: tutte) e
// `chiuse`, le corsie richiuse, che restano nello storage del plugin (storage:own) tra una volta e l'altra.
// Dell'Office: `lista` (l'elenco di schede al posto della mappa) e `scelto` (l'avatar con la scheda aperta).
// Della sandbox: `prova`, l'id della prova di cui è aperta la scheda (da qualsiasi vista).
// Della coda anche `esiti`: le scelte premute in questo pannello (copiate, in invio, non riuscite, cambiate), per
// V.chiaveScelta; quelle già inviate le sa il worker (`quadro.scelte`). Spariscono quando la domanda cambia
// o la voce esce dalla coda.
const scelte = { lista: false, scelto: '', tipo: '', tutti: false, stato: '', fornitore: '', aperte: [], filtro: '', progetto: undefined, chiuse: [], prova: '', esiti: {}, pendCat: 'all', fullTabOpen: false, showReviewInSidebar: false }
const CHIAVE_CHIUSE = 'coda.corsieChiuse'
// L'elenco aperto sotto il tabellone: `fisso` l'ha aperto un clic (o un tocco), `sopra` il passaggio del mouse.
const tab = { fisso: '', sopra: '' }
const chiudiTab = () => { tab.fisso = ''; tab.sopra = '' }
// Gli agenti avviati dai bot che sono appena nati, che hanno appena finito o che non ci sono più: per un
// attimo il diagramma li disegna con la loro animazione (viste.js: nasce, spegne, esce).
// `passati`: chi è appena entrato nella stanza Sandbox dell'Office, o ne è appena uscito.
const mosse = { nati: new Map(), spenti: new Map(), usciti: [], entrati: new Map(), partiti: [], passati: new Map() }
const DURA_MOSSA = 1400
let timerMosse = 0
const ultimo = { vista: '', fonti: '', schede: '', piede: '', tabellone: '', prova: '' }
// I numeri del tabellone all'ultimo disegno: quando uno cambia, per un attimo si accende.
const contiPrima = new Map()
let timerAvviso = 0

// The overview embeds elapsed time in text, tooltips and accessible labels.
// Keep the loaded portraits and animated paths mounted when only these change.
function aggiornaTesti(el, prima, html) {
  const struttura = s => s.replace(/ (data-info|aria-label|data-age|title)="[^"]*"/g, ' $1=""').replace(/>[^<]+</g, '>#<')
  if (!prima || struttura(prima) !== struttura(html)) return false
  const modello = document.createElement('template')
  modello.innerHTML = html
  const testi = root => document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const a = testi(el), b = testi(modello.content)
  while (b.nextNode()) {
    if (!a.nextNode()) return false
    if (a.currentNode.data !== b.currentNode.data && !a.currentNode.parentElement?.classList.contains('gira')) a.currentNode.data = b.currentNode.data
  }
  for (const attr of ['aria-label', 'data-info','data-age','title']) {
    const vecchi = el.querySelectorAll('[' + attr + ']')
    const nuovi = modello.content.querySelectorAll('[' + attr + ']')
    if (vecchi.length !== nuovi.length) return false
    nuovi.forEach((n, i) => {
      const value = n.getAttribute(attr)
      if (vecchi[i].getAttribute(attr) !== value) vecchi[i].setAttribute(attr, value)
    })
  }
  return true
}

function metti(el, html, chiave) {
  // Ridisegna solo se cambia: uno scorrimento o un fuoco non saltano a ogni giro.
  if (ultimo[chiave] === html) return
  const prima = ultimo[chiave]
  ultimo[chiave] = html
  if (chiave === 'vista' && aggiornaTesti(el, prima, html)) return
  // Un ridisegno non deve far perdere il punto: restano lo scorrimento dei riquadri che si scorrono
  // e il fuoco della tastiera, ritrovati per chiave.
  const scorsi = [...el.querySelectorAll('[data-scorre]')].map((r) => [r.dataset.scorre, r.scrollTop])
  const fuoco = el.contains(document.activeElement) ? document.activeElement.dataset.k : ''
  const expanded=new Set([...el.querySelectorAll('details[data-owner-detail][open]')].map(n=>n.dataset.ownerDetail))
  el.innerHTML = html
  for (const n of el.querySelectorAll('details[data-owner-detail]')) if(expanded.has(n.dataset.ownerDetail))n.open=true
  for (const [nome, alto] of scorsi) for (const r of el.querySelectorAll('[data-scorre]')) if (r.dataset.scorre === nome) r.scrollTop = alto
  if (fuoco) [...el.querySelectorAll('[data-k]')].find((x) => x.dataset.k === fuoco && x.getClientRects().length)?.focus({ preventScroll: true })
  if (chiave === 'vista') nascondiFumetto()
  // Una foto profilo che non si è caricata non viene ritentata a ogni giro: resta l'icona disegnata.
  for (const f of el.querySelectorAll('[data-foto]')) if (rotte.has(sorgente(f))) f.classList.add('rotta')
  vesti(el)
  if (chiave === 'vista') wireGraph(el)
}

// Foto profilo: se il file di una mascotte non si carica, al suo posto resta l'icona disegnata.
const rotte = new Set()
const sorgente = (f) => { const i = f.querySelector('img, image'); return i ? i.getAttribute('src') || i.getAttribute('href') : '' }
document.addEventListener('error', (evento) => {
  const bossWrap = evento.target instanceof Element ? evento.target.closest('[data-boss-avatar]') : null
  if (bossWrap) {
    bossWrap.classList.add('is-broken')
    return
  }
  const f = evento.target instanceof Element ? evento.target.closest('[data-foto]') : null
  if (!f) return
  rotte.add(sorgente(f))
  f.classList.add('rotta')
}, true)

// ---------- le immagini caricate dei bot (avatar.png nella casa del bot) ----------
// Nel quadro c'è solo l'impronta del file: l'immagine arriva dal worker con regia.foto, una volta per
// impronta, e resta qui. viste.js lascia il posto vuoto (data-sua: l'id del bot; data-impronta) e `vesti` lo riempie.
const sue = new Map()
const chieste = new Map()
const guaste = new Set()
const IMMAGINE = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/
function vesti(el) {
  for (const f of el.querySelectorAll('[data-sua]')) {
    const { sua: id, impronta } = f.dataset
    const s = sue.get(id)
    if (s?.impronta !== impronta) {
      void chiedi(id, impronta)
      continue
    }
    const i = f.querySelector('img, image')
    i.setAttribute(i.localName === 'image' ? 'href' : 'src', s.url)
    f.classList.remove('rotta')
  }
}
async function chiedi(id, impronta) {
  if (chieste.get(id) === impronta) return
  chieste.set(id, impronta)
  try {
    const r = await api.plugin.request('regia.foto', { bot: id })
    if (!r || typeof r.url !== 'string' || !IMMAGINE.test(r.url)) return
    sue.set(id, { impronta: String(r.impronta), url: r.url })
    vesti(document)
  } catch {
    // Il worker non risponde: resta l'icona, e si riprova al prossimo ridisegno.
    chieste.delete(id)
  }
}
// Un'immagine caricata che il browser non riesce a mostrare: quel bot resta con l'icona disegnata.
const senzaGuaste = (q) => (guaste.size ? { ...q, bot: q.bot.map((b) => (b.fotoSua && guaste.has(b.id + '\n' + b.fotoSua.impronta) ? { ...b, fotoSua: null } : b)) } : q)
document.addEventListener('error', (evento) => {
  // Il simbolo di un fornitore che non si carica non c'entra con la foto del bot che gli sta sopra.
  const f = evento.target instanceof Element && !evento.target.closest('.marchio') ? evento.target.closest('[data-sua]') : null
  if (!f) return
  guaste.add(f.dataset.sua + '\n' + f.dataset.impronta)
  disegna()
}, true)

function disegna() {
  if (!quadro) return
  const ora = Date.now()
  document.documentElement.dataset.display=vista==='doing'?scelte.display:'visual'
  const schede = V.navigation.map(([id,name])=>[id,ui(name)])
  const data = V.tasks(quadro)
  const current = schede.some(([id]) => id === vista) ? vista : 'panoramica'
  stato(ora)
  metti(
    $('schede'),
    schede
      .map(([id, nome]) => `<button role="tab" type="button" data-vista="${id}" aria-selected="${id === current}">${nome}</button>`)
      .join(''),
    'schede'
  )
  metti($('scr'), !completo && quadro.preview ? ui('正在补充事项和消息…') : V.piede(ricevuto), 'piede')
  metti($('tabellone'), vista === 'panoramica' ? V.summary(quadro,data,reviewState) : vista !== 'ufficio' ? '' : V.tabellone(senzaGuaste(quadro), { vista, stato: scelte.stato, fornitore: scelte.fornitore, aperto: tab.sopra || tab.fisso, prova: scelte.prova }), 'tabellone')
  for (const el of $('tabellone').querySelectorAll('[data-conta]')) {
    const prima = contiPrima.get(el.dataset.conta)
    contiPrima.set(el.dataset.conta, el.textContent)
    // Il numero è cambiato: una piccola animazione (il CSS la spegne con «riduci movimento»).
    if (prima !== undefined && prima !== el.textContent && !fermo) el.classList.add(Number(el.textContent) > Number(prima) ? 'sale' : 'scende')
  }
  const viewProps = {
    ...scelte,
    data,
    reviewState,
    reviewByGroup: reviewState?.stats?.byGroupUnreviewed || {},
    nati: [...mosse.nati.keys()],
    spenti: [...mosse.spenti.keys()],
    usciti: mosse.usciti,
    entrati: [...mosse.entrati.keys()],
    partiti: mosse.partiti,
    passati: [...mosse.passati.keys()]
  }
  const activeView = vista === 'review' ? 'pending' : vista
  if (activeView === 'pending') {
    const existingHost = $('vista').querySelector('#rv-host')
    const desiredHtml = V.pending(senzaGuaste(quadro), ora, viewProps)
    const sig = 'pending:' + desiredHtml
    if (ultimo.vista !== sig || (!existingHost && desiredHtml.includes('id="rv-host"'))) {
      ultimo.vista = sig
      const nextView = document.createElement('template')
      nextView.innerHTML = desiredHtml
      const replacement = nextView.content.querySelector('#rv-host')
      if (existingHost && replacement) replacement.replaceWith(existingHost)
      else if (existingHost) reviewCtrl.unmount()
      $('vista').replaceChildren(nextView.content)
      vesti($('vista'))
    }
    const rvHost = $('vista').querySelector('#rv-host')
    if (rvHost) {
      reviewCtrl.setMediaFilter?.(scelte.pendCat === 'ui' || scelte.pendCat === 'video' || scelte.pendCat === 'other' ? scelte.pendCat : 'all')
      reviewCtrl.mount(rvHost)
      if (!reviewState) void pollReview(false)
    }
  } else {
    if ($('rv-host')) reviewCtrl.unmount()
    metti($('vista'), VISTE[activeView](senzaGuaste(quadro), ora, viewProps), 'vista')
  }
  paintReviewBadge()
  if ($('vista').dataset.renderedView !== vista) $('vista').dataset.renderedView = vista
  // La scheda della prova scelta sta sotto ogni vista: dal vivo finché gira, col registro quando è finita.
  const prova = scelte.prova ? (quadro.sandbox?.prove ?? []).find((p) => p.id === scelte.prova) : null
  if (prova) copiaProva = prova
  if ($('prova')) metti($('prova'), scelte.prova ? V.schedaProva(quadro, ora, { prova: scelte.prova, registro: registri.get(scelte.prova), copia: copiaProva }) : '', 'prova')
  if (scelte.prova && (!prova || prova.stato === 'finita')) void chiediRegistro(scelte.prova)
}

// ---------- la sandbox: il registro di una prova, e il lampo a ogni tentativo bloccato ----------
// Il registro la sandbox lo scrive solo a prova finita: lo si chiede al worker allora, per id della prova.
// Se non c'è ancora si riprova qualche volta (la prova può essere finita un attimo prima del file).
const registri = new Map()
const tentativi = new Map()
const chiestoIl = new Map()
let copiaProva = null
async function chiediRegistro(id) {
  const fatti = tentativi.get(id) ?? 0
  if (registri.get(id)?.stato === 'pronto' || registri.get(id)?.attesa || fatti >= 4 || Date.now() - (chiestoIl.get(id) ?? 0) < 1500) return
  chiestoIl.set(id, Date.now())
  tentativi.set(id, fatti + 1)
  registri.set(id, { ...registri.get(id), attesa: true })
  let r
  try {
    r = await api.plugin.request('regia.registro', { prova: id })
  } catch {
    r = null
  }
  registri.set(id, r && r.stato === 'pronto' && typeof r.testo === 'string' ? { stato: 'pronto', nome: String(r.nome ?? ''), testo: r.testo } : fatti + 1 >= 4 || r?.stato === 'sconosciuta' ? { stato: 'manca' } : {})
  if (r?.stato === 'sconosciuta') tentativi.set(id, 4)
  if (scelte.prova !== id) return
  disegna()
  // La scheda cresce col registro: resta in vista.
  if (registri.get(id).stato === 'pronto') $('scheda-prova')?.scrollIntoView({ block: 'nearest', behavior: fermo ? 'auto' : 'smooth' })
}
/** Quanti tentativi bloccati aveva ogni prova all'ultimo quadro. */
const bloccatiPrima = new Map()
const DURA_LAMPO = 950
let timerLampo = 0
/**
 * Un tentativo bloccato in più (rete, file, limiti): un lampo rosso sulla stanza, sul lucchetto e sul
 * conteggio di quella prova. Con «riduci movimento» niente lampo: cambia solo il numero.
 */
function lampeggia(q) {
  const scattate = new Set()
  for (const p of q.sandbox?.prove ?? []) {
    const prima = bloccatiPrima.get(p.id)
    bloccatiPrima.set(p.id, p.bloccati)
    if (prima !== undefined && p.bloccati > prima && p.stato !== 'finita') scattate.add(p.id)
  }
  for (const id of bloccatiPrima.keys()) if (!(q.sandbox?.prove ?? []).some((p) => p.id === id)) bloccatiPrima.delete(id)
  if (fermo || !scattate.size) return
  for (const el of document.querySelectorAll('[data-blocchi]')) {
    if (el.dataset.blocchi !== '*' && !scattate.has(el.dataset.blocchi)) continue
    el.classList.remove('lampo-r')
    void el.getBoundingClientRect()
    el.classList.add('lampo-r')
  }
  clearTimeout(timerLampo)
  timerLampo = setTimeout(() => { for (const el of document.querySelectorAll('.lampo-r')) el.classList.remove('lampo-r') }, DURA_LAMPO)
}
/** Gli agenti che in un quadro stanno nella stanza Sandbox, per chiave (anche gli ospiti). */
const nellaSandbox = (q) => {
  if (!q?.sandbox) return new Set()
  const s = V.inSandbox(q)
  return new Set([...s.perAgente.keys(), ...s.deiBot.map((x) => 'bot:' + x.bot.id), ...s.sciolte.map((p) => 'prova:' + p.id)])
}

function avviso(testo) {
  const el = $('avviso')
  el.textContent = testo
  el.hidden = !testo
  clearTimeout(timerAvviso)
  if (testo) timerAvviso = setTimeout(() => avviso(''), 6000)
}

/** Chi sono i figli dei bot in un quadro, per chiave. */
const figliIn = (q) => new Map((q ? roster(q) : []).flatMap((b) => (b.figli ?? []).map((f) => [f.chiave, { ...f, bot: b.nome }])))
/** Gli agenti dell'Office in un quadro, per chiave, ognuno con la sua stanza. */
const agentiIn = (q) => new Map((q?.progetti ?? []).flatMap((p) => p.agenti.map((a) => [V.chiaveAgente(a, p.nome), { ...a, chiave: V.chiaveAgente(a, p.nome), progetto: p.nome }])))
/**
 * Tra un quadro e il successivo: chi è nato, chi ha appena finito, chi è sparito. Con «riduci movimento»
 * non si anima niente: i nodini compaiono e spariscono e basta. Al primo quadro nessuno «nasce».
 */
function muovi(prima, dopo) {
  if (fermo || !prima) return
  const c = Date.now() + DURA_MOSSA, vecchi = figliIn(prima), nuovi = figliIn(dopo)
  for (const [k, f] of nuovi) {
    const era = vecchi.get(k)
    if (!era) mosse.nati.set(k, c)
    else if (era.stato !== f.stato && (f.stato === 'finito' || f.stato === 'fermo')) mosse.spenti.set(k, c)
  }
  for (const [k, f] of vecchi) if (!nuovi.has(k)) mosse.usciti.push({ ...f, fino: c })
  mosse.usciti = mosse.usciti.filter((u) => !nuovi.has(u.chiave)).slice(-24)
  // Lo stesso per gli agenti nelle stanze dell'Office: chi arriva entra, chi non c'è più esce.
  const erano = agentiIn(prima), sono = agentiIn(dopo)
  for (const k of sono.keys()) if (!erano.has(k)) mosse.entrati.set(k, c)
  for (const [k, a] of erano) if (!sono.has(k)) mosse.partiti.push({ ...a, fino: c })
  mosse.partiti = mosse.partiti.filter((u) => !sono.has(u.chiave)).slice(-24)
  // Chi entra nella stanza Sandbox o ne esce compare lì (o di nuovo nella sua stanza) con un'animazione sua.
  const fuori = nellaSandbox(prima), dentro = nellaSandbox(dopo)
  for (const k of dentro) if (!fuori.has(k)) mosse.passati.set(k, c)
  for (const k of fuori) if (!dentro.has(k)) mosse.passati.set(k, c)
  if (!mosse.nati.size && !mosse.spenti.size && !mosse.usciti.length && !mosse.entrati.size && !mosse.partiti.length && !mosse.passati.size) return
  clearTimeout(timerMosse)
  timerMosse = setTimeout(posa, DURA_MOSSA + 50)
}
/** Finita l'animazione, nodini e avatar tornano fermi e quelli spariti se ne vanno. */
function posa() {
  const ora = Date.now()
  for (const m of [mosse.nati, mosse.spenti, mosse.entrati, mosse.passati]) for (const [k, fino] of m) if (fino <= ora) m.delete(k)
  mosse.usciti = mosse.usciti.filter((u) => u.fino > ora)
  mosse.partiti = mosse.partiti.filter((u) => u.fino > ora)
  disegna()
  if (mosse.nati.size || mosse.spenti.size || mosse.usciti.length || mosse.entrati.size || mosse.partiti.length || mosse.passati.size) timerMosse = setTimeout(posa, 300)
}

async function carica(nome = 'regia.quadro') {
  const id = ++richiesta
  try {
    const next = await api.plugin.request(nome)
    if (ricevuto && (next.quando < ricevuto.quando || (next.quando === ricevuto.quando && next.preview && !ricevuto.preview))) return
    const prima = quadro
    ricevuto = next
    erroreLettura = ''
    // Missing workspace data is a failed read. An empty array is a valid update.
    if (!next.matrix && quadro?.matrix) {
      quadro={...quadro,matrixPartial:true,board:next.board}
      disegna()
      return
    }
    scelte.ordineBot = V.ordineBot(next, scelte.ordineBot)
    // Retain missing *local* cards on truncated reads, without counting them as active.
    if (next.matrixPartial && next.matrix && prima) {
      const current=new Set(next.matrix.map(t=>t.projectKey))
      const saved=new Map()
      for (const t of [...(prima.matrix||[]),...(prima.staleProjects||[])]) {
        if(t.projectKey && t.target && !t.target.server && !current.has(t.projectKey))
          saved.set(t.projectKey,{...t,state:'stale',started:null})
      }
      quadro={...next,staleProjects:[...saved.values()]}
    } else quadro = next
    if (!next.preview && next.matrix) completo = true
    animazioni(quadro)
    muovi(prima, quadro)
    scelte.esiti = esitiVivi(scelte.esiti, quadro)
    disegna()
    lampeggia(quadro)
  } catch (errore) {
    // Resta scritto nei log del plugin (`orca plugin logs`): un errore qui non deve passare in silenzio.
    console.error('[panel]', errore)
    if (id !== richiesta) return
    erroreLettura = quadro ? T.pannello.workerDownStale : T.pannello.workerDown(errore?.code || errore?.message || T.pannello.errorWord)
    if (!quadro) {
      $('vista').replaceChildren()
      stato(Date.now())
    } else {
      quadro={...quadro,matrixPartial:true}
      disegna()
    }
  }
}


// ---------- andare a una scheda: si scorre fin lì e la si evidenzia un attimo ----------
const spegni = new WeakMap()
function lampo(el) {
  clearTimeout(spegni.get(el))
  el.classList.remove('lampo')
  void el.offsetWidth
  el.classList.add('lampo')
  spegni.set(el, setTimeout(() => el.classList.remove('lampo'), 1800))
}

/** `dove` è «coda» (la vista Queue, da capo e senza filtri) oppure «bot:Nome» (la sua scheda nella Panoramica). */
function vai(dove) {
  if (dove === 'coda') {
    vista = 'coda'
    scelte.filtro = ''
    scelte.progetto = undefined
    disegna()
    scrollTo({ top: 0, behavior: fermo ? 'auto' : 'smooth' })
    const cima = $('decidi')
    if (!cima) return true
    lampo(cima)
    cima.focus({ preventScroll: true })
    return true
  }
  if (vista !== 'doing') {
    vista = 'doing'
    disegna()
  }
  const nome = dove.startsWith('bot:') ? dove.slice(4) : ''
  const scheda = [...document.querySelectorAll('[data-bot]')].find((x) => x.dataset.bot === nome)
  if (!scheda) return false
  // Sotto la testata che resta ferma in alto.
  const testa = document.querySelector('.testa')
  const sopra = (getComputedStyle(testa).position === 'sticky' ? testa.offsetHeight : 0) + 12
  scrollTo({ top: Math.max(0, scheda.getBoundingClientRect().top + scrollY - sopra), behavior: fermo ? 'auto' : 'smooth' })
  lampo(scheda)
  scheda.focus({ preventScroll: true })
  return true
}

async function apriInOrca(d) {
  let esito
  try {
    esito = await api.plugin.request('regia.apri', JSON.parse(d.apri))
  } catch {
    esito = { aperto: false }
  }
  if (esito.aperto) return
  // Orca non lo trova: se l'elemento ha un ripiego (la scheda del bot qui nel pannello) si va lì.
  if (d.ripiego && vai(d.ripiego)) avviso(T.pannello.openChatFallback)
  else avviso(errorText(esito.motivo) || T.pannello.cannotOpen)
}

/**
 * Gli esiti di questo pannello che valgono ancora: la voce aspetta ancora una risposta, la sua domanda è la
 * stessa (stesso evento), e il worker non la sa già inviata (allora vale la sua, in `q.scelte`). Uno «in
 * invio» resta finché la richiesta non torna.
 */
function esitiVivi(esiti, q) {
  const vive = (q?.coda?.voci ?? []).filter((v) => v.stato === 'needs_you' && v.domanda?.evento).map((v) => `${v.uid}:${v.domanda.evento}:`)
  return Object.fromEntries(Object.entries(esiti).filter(([k, es]) => vive.some((t) => k.startsWith(t)) && (es.stato === 'invio' || !q?.scelte?.[k])))
}

/** Quanto aspetta il pannello il worker: rilegge l'item e manda il messaggio, due comandi della CLI. */
const ATTESA_SCELTA_MS = 45_000

/**
 * Niente parte: si segna la scelta, si prova a copiare la risposta pronta (V.testoRisposta) e si apre la
 * chat del bot che ha l'item, dove la si incolla o la si scrive.
 */
async function copiaEApri(d, voce, q, o, chiave) {
  // Prima si segna la scelta, così si vede subito; la copia può non riuscire, o non rispondere mai (un
  // pannello senza gli appunti): le si dà al massimo un attimo.
  scelte.esiti = { ...scelte.esiti, [chiave]: { o, stato: 'aperta', copiata: false } }
  disegna()
  let copiata = false
  try {
    await Promise.race([navigator.clipboard.writeText(V.testoRisposta(voce, q, o)), new Promise((_, no) => setTimeout(() => no(new Error('clipboard timeout')), 800))])
    copiata = true
  } catch {
    // Il pannello può non avere gli appunti: la scelta resta scritta sotto la domanda.
  }
  if (copiata) {
    scelte.esiti = { ...scelte.esiti, [chiave]: { o, stato: 'aperta', copiata } }
    disegna()
  }
  if (d.apri) await apriInOrca(d)
  else if (d.vai) vai(d.vai)
}

/**
 * Un'opzione di una domanda della coda. Con un bot nel menu «Send choices to» la scelta va a lui: il pannello
 * manda al worker solo la voce, l'evento della domanda e due numeri, e il worker rilegge l'item da Orca e
 * manda il messaggio. Mentre parte, e dopo, i tasti di quella domanda sono spenti; se non parte si dice
 * perché e si può riprovare. Senza un bot non parte niente: copia e apre la chat.
 */
async function scegli(d) {
  const voce = (quadro?.coda?.voci ?? []).find((v) => v.uid === d.scelta)
  const q = Number(d.q), o = Number(d.o)
  const quesito = voce && voce.domanda?.evento === d.evento ? voce.domanda.domande?.[q] : undefined
  if (!quesito || !quesito.opzioni?.[o]) {
    // La domanda è cambiata tra il disegno e il clic: si ridisegna e non parte niente.
    avviso(T.pannello.questionChanged)
    disegna()
    return
  }
  const chiave = V.chiaveScelta(voce.uid, voce.domanda.evento, q, quesito.multi ? o : undefined)
  if (!V.botScelte(quadro)) return copiaEApri(d, voce, q, o, chiave)
  const prima = V.esitiDi(quadro, scelte.esiti)[chiave]
  // Un secondo clic (o un doppio clic) mentre parte, o dopo che è partita, non fa niente.
  if (prima && (prima.stato === 'invio' || prima.stato === 'inviata')) return
  scelte.esiti = { ...scelte.esiti, [chiave]: { o, stato: 'invio' } }
  disegna()
  let esito
  try {
    esito = await api.plugin.request('regia.scelta', { item: voce.uid, evento: voce.domanda.evento, q, o }, { timeoutMs: ATTESA_SCELTA_MS })
  } catch (errore) {
    esito = { stato: 'errore', motivo: errore?.code === 'timeout' ? T.pannello.workerSlow : T.pannello.workerNoAnswer(errore?.code || errore?.message || T.pannello.errorWord) }
  }
  // L'impostazione è stata svuotata intanto: niente è partito, si fa come senza.
  if (esito?.stato === 'spento') {
    const { [chiave]: _, ...resto } = scelte.esiti
    scelte.esiti = resto
    return copiaEApri(d, voce, q, o, chiave)
  }
  const stato = ['inviata', 'cambiata', 'errore'].includes(esito?.stato) ? esito.stato : 'errore'
  scelte.esiti = { ...scelte.esiti, [chiave]: { o: stato === 'inviata' && Number.isInteger(esito.o) ? esito.o : o, stato, quando: esito?.quando, motivo: typeof esito?.motivo === 'string' ? errorText(esito.motivo) : undefined } }
  disegna()
  // Una domanda cambiata: si rilegge subito la coda, così la carta mostra quella nuova.
  if (stato === 'cambiata') void carica('regia.aggiorna')
}

document.addEventListener('click', async (evento) => {
  // Il lucchetto, la stanza Sandbox, «N in sandbox» e «N blocked» aprono la scheda di quella prova; un altro
  // clic sullo stesso, o la ✕, la chiude. Viene prima di tutto: un lucchetto può stare dentro un altro tasto.
  const sbx = evento.target instanceof Element ? evento.target.closest('[data-prova]') : null
  if (sbx) {
    nascondiFumetto()
    chiudiTab()
    const id = sbx.dataset.prova
    scelte.prova = scelte.prova === id ? '' : id
    if (scelte.prova) {
      scelte.scelto = ''
      tentativi.delete(scelte.prova)
      chiestoIl.delete(scelte.prova)
    }
    disegna()
    if (scelte.prova) $('scheda-prova')?.scrollIntoView({ block: 'nearest', behavior: fermo ? 'auto' : 'smooth' })
    return
  }
  const el = evento.target instanceof Element ? evento.target.closest('button, [data-apri], [data-vai], [data-vista], [data-scegli]') : null
  // Un clic fuori dal tabellone richiude il suo elenco; uno dentro (una riga, «show in Office») pure, dopo aver fatto il suo.
  const fuori = !(evento.target instanceof Element && evento.target.closest('#tabellone'))
  if ((tab.fisso || tab.sopra) && (fuori || (el && !('tab' in el.dataset)))) {
    chiudiTab()
    if (!el) disegna()
  }
  if (!el) return
  const d = el.dataset
  nascondiFumetto()
  if (d.display) {
    displayMode(d.display)
    disegna()
    try {await api.storage.set('beta.display.v1',scelte.display)} catch {avviso(ui('当前显示偏好未能保存。'))}
  } else if (d.pendCat) {
    scelte.pendCat = d.pendCat
    disegna()
  } else if (d.openReviewGroup) {
    vista = 'pending'
    scelte.pendCat = 'all'
    scelte.showReviewInSidebar = true
    reviewCtrl.setGroupFilter?.(d.openReviewGroup)
    disegna()
    scrollTo(0, 0)
  } else if ('focusFullReview' in d) {
    const res = await api.plugin.request('beta.review.openFull', {})
    if (res?.ok && res.mode === 'tab') avviso('已切回顶部大屏审图标签页。')
  } else if ('showSidebarReview' in d) {
    scelte.showReviewInSidebar = true
    disegna()
  } else if (d.includeOptin) {
    try {
      const next = await api.plugin.request('beta.review.optin', { op: 'include_item', itemId: d.includeOptin })
      applyReviewState(next)
      avviso('已加入待批。')
    } catch {
      avviso('加入失败，请重试。')
    }
  } else if (d.restoreAutopass) {
    try {
      const next = await api.plugin.request('beta.review.autopass', { op: 'restore_item', itemId: d.restoreAutopass })
      applyReviewState(next)
      avviso('已恢复到待审队列。')
    } catch {
      avviso('恢复失败，请重试。')
    }
  } else if (d.node) {
    scelte.node = d.node
    disegna()
    document.getElementById('node-detail')?.scrollIntoView({block:'nearest'})
  } else if ('idle' in d) {
    scelte.idle = !scelte.idle
    disegna()
  } else if (d.link) {
    try {
      const url = new URL(d.link)
      if (url.protocol === 'https:' && (await api.shell?.openExternal(url.href))?.opened) return
    } catch {}
    avviso(ui('未打开链接，请从 Orca 原事项查看交付。'))
  } else if ('scelta' in d) {
    await scegli(d)
  } else if ('tab' in d) {
    // Un numero del tabellone: il clic (o il tocco) apre e fissa l'elenco dei suoi agenti, un altro lo chiude.
    tab.fisso = tab.fisso === d.tab ? '' : d.tab
    tab.sopra = ''
    disegna()
  } else if (el.id === 'aggiorna') {
    el.disabled = true
    await carica('regia.aggiorna')
    el.disabled = false
  } else if (d.vista) {
    vista = d.vista in VISTE ? d.vista : 'panoramica'
    // Dal diagramma si arriva all'Ufficio anche già filtrato su chi aspetta.
    if ('stato' in d) {
      scelte.stato = d.stato
      // Dal tabellone anche per fornitore; da ogni altro punto il filtro del fornitore si toglie.
      scelte.fornitore = d.fornitore || ''
    }
    disegna()
    scrollTo(0, 0)
  } else if (d.vai) {
    vai(d.vai)
  } else if ('scegli' in d) {
    // Un clic su un avatar apre la sua scheda sotto la mappa; un altro clic, o la ✕, la chiude.
    scelte.scelto = scelte.scelto === d.scegli ? '' : d.scegli
    if (scelte.scelto) scelte.prova = ''
    disegna()
    if (scelte.scelto) $('scheda-agente')?.scrollIntoView({ block: 'nearest', behavior: fermo ? 'auto' : 'smooth' })
  } else if ('ufficioLista' in d) {
    scelte.lista = Boolean(d.ufficioLista)
    disegna()
  } else if ('filtroCoda' in d) {
    // «all» toglie anche il progetto; gli altri filtri si sommano alla corsia scelta.
    scelte.filtro = d.filtroCoda
    if (!d.filtroCoda) scelte.progetto = undefined
    disegna()
  } else if ('corsia' in d) {
    scelte.chiuse = scelte.chiuse.includes(d.corsia) ? scelte.chiuse.filter((p) => p !== d.corsia) : [...scelte.chiuse, d.corsia]
    disegna()
    // Le corsie richiuse si ricordano. Se lo storage non risponde, valgono fino alla chiusura del pannello.
    void api.storage?.set(CHIAVE_CHIUSE, scelte.chiuse).catch(() => {})
  } else if (d.voce) {
    scelte.aperte = scelte.aperte.includes(d.voce) ? scelte.aperte.filter((u) => u !== d.voce) : [...scelte.aperte, d.voce]
    disegna()
  } else if ('filtroTipo' in d) {
    scelte.tipo = d.filtroTipo
    disegna()
  } else if ('tutti' in d) {
    scelte.tutti = Boolean(d.tutti)
    disegna()
  } else if ('filtroStato' in d) {
    scelte.stato = d.filtroStato
    disegna()
  } else if (d.apri) {
    if (el.closest("[data-item]") && !evento.isTrusted) return
    disegna()
    await apriInOrca(d)
  }
})

// Col mouse basta passare sopra un numero del tabellone; l'elenco resta finché il mouse è sul tabellone.
document.addEventListener('pointerover', (evento) => {
  if (evento.pointerType === 'touch') return
  const el = evento.target instanceof Element ? evento.target.closest('[data-tab]') : null
  if (!el || el.disabled || tab.sopra === el.dataset.tab) return
  tab.sopra = el.dataset.tab
  disegna()
})
$('tabellone').addEventListener('mouseleave', () => {
  if (!tab.sopra) return
  tab.sopra = ''
  disegna()
})

// Il filtro per progetto è un menu: una corsia sola, oppure tutte.
// Il menu «Send choices to» della Queue: il bot che riceve le scelte, salvato dal worker nello storage del
// plugin. Cambiarlo non manda niente; se il worker lo rifiuta, il menu torna com'era e lo si dice.
document.addEventListener('change', async (evento) => {
  const el = evento.target instanceof HTMLSelectElement && 'botScelte' in evento.target.dataset ? evento.target : null
  if (!el || !quadro) return
  el.disabled = true
  let r
  try {
    r = await api.plugin.request('regia.botScelte', { bot: el.value })
  } catch (errore) {
    r = { errore: errore?.code || errore?.message || T.pannello.errorWord }
  }
  if (r && 'invioScelte' in r) quadro = { ...quadro, invioScelte: r.invioScelte }
  else avviso(T.coda.menuFailed(errorText(r?.errore) || T.pannello.errorWord))
  // Il menu si ridisegna sempre: col bot nuovo, o con quello di prima se non è cambiato.
  ultimo.vista = ''
  disegna()
})

document.addEventListener('change', (evento) => {
  const el = evento.target instanceof HTMLSelectElement && 'filtroProgetto' in evento.target.dataset ? evento.target : null
  if (!el) return
  scelte.progetto = el.value === '·tutti' ? undefined : el.value
  disegna()
})

// Il menu «Paired servers» in fondo alla Overview: quali server abbinati leggere, salvato dal worker nello storage
// del plugin. Cambiarlo non manda niente a nessun bot; il giro che il worker fa subito dopo porta i dati nuovi.
document.addEventListener('change', async (evento) => {
  const el = evento.target instanceof HTMLSelectElement && 'serverScelto' in evento.target.dataset ? evento.target : null
  if (!el || !quadro) return
  el.disabled = true
  let r
  try {
    r = await api.plugin.request('regia.server', { server: el.value })
  } catch (errore) {
    r = { errore: errore?.code || errore?.message || T.pannello.errorWord }
  }
  if (r && 'serverScelto' in r) {
    const { serverScelto: _, ...senza } = quadro
    quadro = r.serverScelto ? { ...senza, serverScelto: r.serverScelto } : senza
  } else avviso(T.server.failed(errorText(r?.errore) || T.pannello.errorWord))
  // Il menu si ridisegna sempre: con la scelta nuova, o con quella di prima se non è cambiata.
  ultimo.vista = ''
  disegna()
})

// Da tastiera: i nodi del diagramma non sono <button>, quindi Invio e Spazio li premono qui.
document.addEventListener('keydown', (evento) => {
  if (evento.key === 'Escape') {
    if (tab.fisso || tab.sopra) { chiudiTab(); disegna() }
    else if (scelte.prova) { scelte.prova = ''; disegna() }
    return nascondiFumetto()
  }
  if (evento.key !== 'Enter' && evento.key !== ' ') return
  const el = evento.target instanceof Element && evento.target.matches('[role="button"]:not(button)') ? evento.target : null
  if (!el) return
  evento.preventDefault()
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
})

// ---------- il riquadro al passaggio del mouse (e col fuoco da tastiera) ----------
// Il testo è in data-info, una riga per riga: la prima fa da titolo. Si scrive con textContent.
const fumetto = document.createElement('div')
fumetto.className = 'fumetto'
fumetto.setAttribute('role', 'tooltip')
fumetto.hidden = true
document.body.append(fumetto)
let sotto = null

function nascondiFumetto() {
  sotto = null
  fumetto.hidden = true
}
function mettiFumetto(x, y, sopraDi = y) {
  const l = fumetto.offsetWidth, a = fumetto.offsetHeight
  const giu = y + 16 + a <= innerHeight - 4
  fumetto.style.left = Math.max(4, Math.min(x + 12, innerWidth - l - 4)) + 'px'
  fumetto.style.top = Math.max(4, giu ? y + 16 : sopraDi - a - 10) + 'px'
}
function mostraFumetto(el) {
  if (sotto === el) return
  sotto = el
  fumetto.replaceChildren(...el.dataset.info.split('\n').map((riga, i) => {
    const r = document.createElement(i ? 'span' : 'b')
    r.textContent = riga
    if (riga.startsWith(T.click)) r.className = 'fa'
    return r
  }))
  fumetto.hidden = false
}
const conInfo = (bersaglio) => (bersaglio instanceof Element ? bersaglio.closest('[data-info]') : null)
document.addEventListener('pointermove', (evento) => {
  if (evento.pointerType === 'touch') return
  const el = conInfo(evento.target)
  if (!el) return void (sotto && !sotto.matches(':focus-visible') && nascondiFumetto())
  mostraFumetto(el)
  mettiFumetto(evento.clientX, evento.clientY)
})
document.addEventListener('pointerleave', nascondiFumetto)
document.addEventListener('focusin', (evento) => {
  const el = conInfo(evento.target)
  if (!el || !el.matches(':focus-visible')) return
  mostraFumetto(el)
  const r = el.getBoundingClientRect()
  mettiFumetto(r.left + r.width / 2 - fumetto.offsetWidth / 2 - 12, r.bottom - 8, r.top)
})
document.addEventListener('focusout', nascondiFumetto)
addEventListener('scroll', nascondiFumetto, { passive: true })

api.plugin.on('regia.cambiato', () => void carica())
api.plugin.on('beta.review.changed', (payload) => applyReviewState(payload))
// «da 4 min», «tra 15 h»: si aggiornano da soli, senza nuove letture.
setInterval(() => { if (!document.hidden) disegna() }, 30_000)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void pollReview(true)
})
setInterval(() => void pollReview(true), 20_000)
void pollReview(false)

// Come nella prova 2: l'orologio in fondo, e il segno di chi lavora che gira (/ - \ |).
// Con prefers-reduced-motion il segno resta fermo.
// Il conto alla rovescia della cache scende ogni secondo; a zero la riga si ridisegna («fredda»).
// Con prefers-reduced-motion i numeri non scorrono: si aggiornano quando si ridisegna la vista.
const orologio = () => {
  if (document.hidden) return
  const tick=Date.now()
  for (const el of document.querySelectorAll('time[data-age]')) {
    const label=elapsedLabel(Number(el.dataset.age),tick)
    if (el.textContent!==label) el.textContent=label
  }
  $('orol').textContent = new Date().toTimeString().slice(0, 8)
  // «aggiornato 3 s fa»: l'età dei dati scorre ogni secondo, anche tra un quadro e l'altro.
  stato(Date.now())
  if (fermo) return
  const ora = Date.now()
  let scaduta = false
  for (const el of document.querySelectorAll('[data-scade]')) {
    const resta = (Number(el.dataset.scade) - ora) / 1000
    if (resta <= 0) scaduta = true
    else el.textContent = V.conto(resta)
  }
  if (scaduta) disegna()
}
orologio()
setInterval(orologio, 1000)
const GIRO = ['/', '-', '\\', '|']
let tic = 0
{
  setInterval(() => {
    if (fermo || document.hidden) return
    const g = GIRO[++tic % 4]
    for (const el of document.querySelectorAll('.gira')) el.textContent = g
  }, 140)
}

// Automatically migrate legacy local.regia-beta config once on first empty start (read-only on source).
// P0 config safety: check MIGRATION_MARKER in plugin storage first so already-migrated installs
// never even issue a worker migration probe.
try {
  const alreadyMigrated = await api.storage?.get('beta.migratedFrom.v1')
  if (!alreadyMigrated) {
    const migrated = await api.plugin?.request('beta.migrate', { mode: 'auto' })
    if (migrated?.status === 'migrated' && migrated.copiedKeys?.length) {
      if (migrated.copiedKeys.includes('beta.theme.v1')) {
        try {
          const theme = await api.storage?.get('beta.theme.v1')
          if (typeof theme === 'string' && theme) document.documentElement.dataset.theme = theme
        } catch {}
      }
      avviso(ui('已从旧版配置自动迁移布局与偏好。'))
    }
  }
} catch {}

try {scelte.layout=clean(await api.storage?.get(layoutKey))} catch {scelte.layout=clean()}
function displayMode(mode) {
  scelte.display=['text','compact'].includes(mode)?mode:'visual'

}
try {displayMode(await api.storage.get('beta.display.v1'))} catch {displayMode('visual')}
await initLanguage(disegna)
scelte.portrait=await loadPortrait(api.storage)
installLayout(api,scelte,disegna)

// Le corsie richiuse l'ultima volta.
try {
  const salvate = await api.storage?.get(CHIAVE_CHIUSE)
  if (Array.isArray(salvate)) scelte.chiuse = salvate.filter((p) => typeof p === 'string').slice(0, 60)
} catch {
  // Lo storage non risponde: le corsie partono tutte aperte.
}

// Il pannello si apre sempre sulla Panoramica: il diagramma dei flussi è la prima cosa che si vede.
await carica()

import { fileURLToPath } from 'node:url'
import { FORMAL_PLUGIN_KEY, orbAction, pluginKey } from './orbInstaller'
import { migrateLegacyStorage } from './storageMigration'
import { ReviewService } from './review'
import {pendingPrompts} from './board'
// Il worker del plugin. Tiene il quadro aggiornato in tempo reale: giri di lettura che non si
// sovrappongono, fatti partire dal tempo, dagli eventi di Orca e dai file che cambiano; a ogni giro
// avvisa il pannello, aggiorna la voce nella barra di stato.
//
// In lettura, con due eccezioni volute: portare Orca su una scheda o un terminale (workspace:write),
// e, solo se nel menu «Send choices to» della Queue c'è un bot,
// mandargli con la CLI di Orca la scelta premuta su un'opzione della coda (`regia.scelta`). Non scrive ad
// agenti o terminali e non risponde agli item.
//
// I server Orca abbinati si leggono solo se nel menu «Paired servers» del pannello se ne sceglie uno, o tutti. Quello
// che riguarda un bot di un server (la domanda riletta, la scelta mandata, la scheda aperta) va a quel server, o niente.
import { mailBridge } from './mail'
import { readFile } from 'node:fs/promises'
import { sidebar } from './sidebar'
import type { OrcaWorkerApi } from 'orca/worker'
import { CASE_BOT, comandiARotazione, dipendenzeVere, eseguibileBuono, espandi, FILE_DI_CASA, ID_BOT, leggiCliAGiri, leggiFoto, leggiItem, leggiMotore, leggiRegistro, leggiSandbox, mandaScelta, memoriaCli, SANDBOX, FORSE, type Dipendenze, type Presa } from './fonti'
import { botScelteDa, chiaveScelta, componi, corto, destinoScelte, fotoDi, messaggioScelta, NOME_SERVER, normaCli, normaDomanda, normaMotore, normaSandbox, orchestratoreTra, proveFinite, quesitiDi, richiestaScelta, schedaPer, scelteVive, serverLetto, serverSceltoDa, voceBarra, type FotoBot, type ParteCli } from './norma'
import { EDIZIONE } from './edizione'
import { impostazioniDa, NOME, type Impostazioni } from './opzioni'
import type { Bersaglio, BotScelte, EsitoScelta, Prova, Quadro, SceltaInviata, ServerDiBot, ServerScelto } from './protocol'

/** L'id della voce nella barra di stato e quello del comando, come nel manifest. */
const VOCE = EDIZIONE.voce ?? 'status'
const COMANDO = EDIZIONE.comando ?? 'show'
/** Le impostazioni del manifest, per chiave. */
const CHIAVI: readonly string[] = EDIZIONE.chiavi ?? ['queueBot', 'titleFormat', 'laneOrder', 'animations', 'refreshSeconds', 'notifications', 'expectedBots', 'stateFile', 'orcaCli', 'reviewDirs']
const PRIMO_GIRO_MS = 1500
/**
 * Ogni quanto parte un giro sulla CLI. In ogni giro ci sono sempre la coda dell'orchestratore, gli stati
 * degli agenti e la posta; il resto (item, lavori e chat degli altri bot, automazioni) va a rotazione, e
 * l'impostazione «refreshSeconds» dice in quanto tempo la rotazione fa il giro completo.
 */
export const GIRO_CLI_MS = 4000
/** Dopo un evento di Orca o un file che cambia si aspetta un attimo, per prenderne più d'uno insieme. */
const DOPO_EVENTO_MS = 400
/** Mai due giri più vicini di così, nemmeno sotto una raffica di eventi. */
const MINIMO_TRA_GIRI_MS = 1000

/** Dove restano le scelte già mandate, nello storage del plugin: un pannello riaperto o un worker ripartito non le rimanda. */
const CHIAVE_INVIATE = 'scelte.inviate'
/**
 * Il bot scelto nel menu «Send choices to» della Queue, nello storage del plugin (`storage:own`): non è
 * un'impostazione del manifest, così la 0.8.5 non aggiunge contributi e l'aggiornamento non chiede di
 * nuovo l'approvazione. Lo scrive solo il worker, su richiesta del pannello (`regia.botScelte`).
 */
const CHIAVE_BOT = 'scelte.bot'
/**
 * La scelta del menu «Paired servers», nello storage del plugin: nessun server (il default), tutti, o uno. Non è
 * un'impostazione del manifest, per lo stesso motivo del menu «Send choices to».
 */
const CHIAVE_SERVER = 'server.scelto'
/** Come finisce, col registro condiviso, il motivo di un invio che forse è arrivato. */
const FORSE_E_BASTA = '请查看聊天：选项可能已经送达。Beta Hub 不会为同一个问题重复发送；如果聊天里没有，请在那里回复。'

let ferma: (() => void) | null = null

export function avvia(orca: OrcaWorkerApi, dip: Dipendenze = dipendenzeVere()): void {
  let quadro: Quadro | null = null
  let preview: Quadro | null = null
  let inCorso: Promise<Quadro> | null = null
  let timer: { annulla: () => void } | null = null
  let scadenza = Infinity
  let ultimoGiro = -Infinity
  let ultimoCli = -Infinity
  let viva = true
  // Cosa deve fare il prossimo giro: i file locali (Motore, case dei bot) si rileggono sempre, la CLI solo
  // se `cli`, e tutta insieme se `tutto` (il primo giro, e quando si preme «refresh»).
  // `ancora`: qualcosa è cambiato mentre un giro girava, quindi ne serve un altro appena finisce.
  const daFare = { cli: true, tutto: true, ancora: false }
  let inCorsoTutto = false
  const memoria = memoriaCli()
  // Ultimi dati buoni della CLI: restano a schermo, con la loro età, se la CLI smette di rispondere.
  let cli: { parte: ParteCli | null; quando: number | null; errore: string | null } = { parte: null, quando: null, errore: null }
  // I bot di cui nell'ultimo giro sulla CLI si sono letti davvero gli item.
  let itemLetti = new Set<string>()
  let schedeApi: { id: string; path: string; host: string | null }[] = []
  const daApi = (w: any): { id: string; path: string; host: string | null } => ({ id: String(w.id), path: String(w.path), host: typeof w.hostId === 'string' ? w.hostId : null })
  let workspaces: any[] | null = null
  // Le foto profilo dei bot: restano le ultime lette se una lettura fallisce.
  let foto: FotoBot[] = []
  // La sandbox degli audit: le prove vive e quelle appena finite. Null: su questa macchina non c'è.
  let sandbox: { prove: Prova[] } | null = null
  let barra = ''
  // Le scelte già mandate (per chiaveScelta) e quelle che stanno partendo adesso: la stessa scelta
  // non parte due volte, nemmeno con due clic di fila o due pannelli aperti. `inviate` è null finché lo storage
  // non si è letto: quello mandato intanto sta in `daSalvare`, e nello storage non si scrive.
  let inviate: Record<string, SceltaInviata> | null = null
  let daSalvare: Record<string, SceltaInviata> = {}
  // Il bot scelto nel menu «Send choices to»: undefined finché non si è letto lo storage, null se non c'è.
  let botScelte: BotScelte | null | undefined
  // La scelta del menu «Paired servers»: undefined finché non si è letto lo storage, null se è spento.
  let serverScelto: ServerScelto | null | undefined
  const inVolo = new Map<string, Promise<EsitoScelta>>()
  // Il registro delle scelte condiviso con altri processi che le mandano, se c'è.
  const registro = dip.registro?.(dip.casa)
  // Se le scelte dello storage ci sono già entrate, e le domande (o le scelte) che erano aperte all'ultimo giro
  // coi dati nuovi: quando una non lo è più, il registro la dimentica.
  let migrata = false
  let apertePrima: string[] = []
  // Le cartelle tenute d'occhio, per percorso.
  const occhi = new Map<string, { chiudi: () => void }>()
  // Cosa fare quando in una cartella tenuta d'occhio cambia qualcosa, per percorso.
  const cambi = new Map<string, (nome: string | null) => void>()

  /** Le impostazioni di adesso. Una che non si legge prende il suo valore neutro: nessun bot, nessun file. */
  const leggiImpostazioni = async (): Promise<Impostazioni> => {
    const grezze: Record<string, unknown> = {}
    for (const chiave of CHIAVI) {
      try {
        grezze[chiave] = await orca.settings.get(chiave)
      } catch {
        // Resta il valore neutro.
      }
    }
    return (EDIZIONE.impostazioni ?? impostazioniDa)(grezze)
  }
  const messaggio = (e: unknown): string => String((e as Error)?.message ?? e).slice(0, 160)

  /**
   * I file che cambiano fanno partire un giro, senza aspettare il tempo: il file di stato facoltativo
   * (solo se le impostazioni ne indicano uno), la cartella delle case dei bot (un bot nuovo) e, in ogni casa, bot.json, avatar.png e pfp.*. Si guarda
   * e basta; a ogni giro l'elenco si riallinea (case nuove, file di stato cambiato o tolto, sguardi persi).
   * Se uno sguardo perde un cambio c'è la rete di sicurezza: ogni giro a tempo (4 secondi) rilegge il
   * bot.json di ogni bot e riguarda misura e data della sua immagine, sguardi o no.
   */
  function guarda(percorsoStato: string): void {
    const radice = espandi(CASE_BOT, dip.casa)
    // Senza un file di stato nelle impostazioni non si guarda niente fuori dalle case dei bot.
    const stato = percorsoStato ? espandi(percorsoStato, dip.casa) : ''
    const taglio = stato.lastIndexOf('/')
    const voluti = new Map<string, (nome: string | null) => void>()
    if (taglio > 0) voluti.set(stato.slice(0, taglio), (nome) => (nome === null || nome === stato.slice(taglio + 1)) && chiedi(false))
    // Nella cartella delle case cambia qualcosa quando nasce o sparisce un bot: serve anche la CLI.
    voluti.set(radice, () => chiedi(true))
    // In una casa conta la faccia del bot. Orca riscrive bot.json e avatar.png con «scrivi e rinomina»:
    // lo sguardo sulla cartella regge (uno sul file no, resterebbe sul file vecchio), ma dopo ogni cambio
    // si ricollega lo stesso, così non resta mai appeso a qualcosa che non c'è più.
    for (const f of foto) {
      const percorso = `${radice}/${f.casa}`
      voluti.set(percorso, (nome) => {
        if (nome !== null && !FILE_DI_CASA.test(nome)) return
        ricollega(percorso)
        chiedi(false)
      })
    }
    // I file di stato della sandbox cambiano ogni secondo mentre una prova gira: si rileggono solo i file,
    // senza la CLI. La cartella si guarda solo dove la sandbox c'è.
    if (sandbox) voluti.set(`${espandi(SANDBOX, dip.casa)}/attive`, (nome) => (nome === null || nome.endsWith('.json')) && chiedi(false))
    for (const [percorso, occhio] of occhi) {
      if (voluti.has(percorso)) continue
      occhio.chiudi()
      occhi.delete(percorso)
      cambi.delete(percorso)
    }
    for (const [percorso, cambia] of voluti) {
      cambi.set(percorso, cambia)
      if (!occhi.has(percorso)) collega(percorso)
    }
  }
  /** Mette lo sguardo su una cartella. Quello che cambia va a chi è in `cambi` adesso, non a chi c'era. */
  function collega(percorso: string): void {
    try {
      const occhio = dip.osserva(percorso, (nome) => viva && occhi.get(percorso) === occhio && cambi.get(percorso)?.(nome), () => occhi.get(percorso) === occhio && occhi.delete(percorso))
      occhi.set(percorso, occhio)
    } catch {
      // La cartella non c'è (ancora): si riprova al prossimo giro.
    }
  }
  /** Chiude lo sguardo su una cartella e lo riapre subito; se non si riapre, ci riprova il prossimo giro. */
  function ricollega(percorso: string): void {
    const vecchio = occhi.get(percorso)
    occhi.delete(percorso)
    vecchio?.chiudi()
    collega(percorso)
  }

  async function giro(): Promise<Quadro> {
    const adesso = dip.adesso()
    const conCli = daFare.cli, tutto = daFare.tutto
    daFare.cli = daFare.tutto = daFare.ancora = false
    inCorsoTutto = conCli && tutto
    ultimoGiro = adesso
    const imp = await leggiImpostazioni()
    await dichiara().catch((e) => orca.log('scelte: ' + messaggio(e)))

    const server = await caricaServer()

    // La rete di sicurezza delle foto: a ogni giro, quindi almeno ogni 4 secondi, si rilegge il bot.json
    // di ogni bot (è lui che comanda) e si riguardano misura e data della sua immagine.
    try {
      foto = await leggiFoto(dip, undefined, foto)
    } catch {
      // Le case dei bot non si leggono: restano le foto di prima, o le icone disegnate.
    }

    if (conCli) {
      ultimoCli = adesso
      try {
        // La rotazione fa il giro completo nel tempo dell'impostazione: tra 10 e 300 secondi.
        const quanti = Math.ceil((comandiARotazione(memoria.grezza?.bots.length ?? 0, 1 + (memoria.grezza?.server?.filter((s) => s.letto).length ?? 0)) * GIRO_CLI_MS) / (imp.secondi * 1000))
        // La coda si legge a ogni giro: gli item del bot scelto, o di tutti quando non ne è scelto nessuno.
        const orchestratore = quadro?.coda.presente && !quadro.coda.diTutti ? quadro.bot.find((b) => b.nome === quadro?.coda.bot)?.id : undefined
        const grezza = await leggiCliAGiri(dip, imp.orca, memoria, { tutto, quanti, prioritario: orchestratore ?? imp.codaBot, tuttiGliItem: true, server: server?.via,
          onWorkspaces(raw) {
            if (!viva || imp.fileStato) return
            const parte = normaCli(raw, dip.casa)
            // Use the last complete frame for commands, choices and records.
            // A late preview cannot supersede a complete frame from the same cycle.
            const local = componi({ adesso, cli: { parte, quando: adesso, errore: null },
              motore: { parte: null, errore: null }, motoreSpento: true, api: { workspaces },
              botInArrivo: imp.botAttesi, foto, casa: dip.casa, opzioni: imp, fermo: !imp.animazioni, sandbox })
            preview = { ...local, preview: true, invioScelte: quadro?.invioScelte ?? null, scelte: quadro?.scelte ?? {} }
            orca.panels.post('regia.cambiato', { quando: adesso })
          }
        })
        itemLetti = new Set(grezza.letti)
        cli = { parte: normaCli(grezza, dip.casa), quando: adesso, errore: null }
      } catch (e) {
        cli = { ...cli, errore: messaggio(e) }
      }
    }

    // La sandbox: i file di stato delle prove in corso, in sola lettura. Una prova che c'era e non c'è più
    // è finita: resta un quarto d'ora, per poterne aprire il registro.
    try {
      const letti = await leggiSandbox(dip)
      if (letti) {
        const vive = normaSandbox(letti, dip.vivo, dip.casa)
        sandbox = { prove: [...vive, ...proveFinite(sandbox?.prove ?? [], vive, adesso)] }
      } else sandbox = null
    } catch {
      // Una lettura andata storta non fa «finire» le prove: resta quello che si sapeva.
    }

    // Le fonti in più, in sola lettura. Quello che danno va in `componi` col resto.
    const inPiu = (await EDIZIONE.leggi?.(dip)) ?? {}

    // Il file di stato è facoltativo: senza un percorso nelle impostazioni la fonte è spenta, e non si
    // cerca, non si legge e non si tiene d'occhio nessun file.
    const percorsoStato = imp.fileStato
    let motore: { parte: ReturnType<typeof normaMotore> | null; errore: string | null } = { parte: null, errore: null }
    if (percorsoStato) try {
      const stato = await leggiMotore(dip, percorsoStato)
      // Una sessione del Motore è di un bot se lavora nella sua casa: la casa viene dalla CLI o dal bot.json.
      // Il file di stato parla di questo computer: le case dei bot dei server non c'entrano.
      const bots = (cli.parte?.bot ?? []).filter((b) => !b.server).map((b) => ({ nome: b.nome, casa: b.casa ?? fotoDi(foto, b)?.casa ?? null }))
      motore = { parte: normaMotore(stato, bots, dip.casa), errore: null }
    } catch (e) {
      motore = { parte: null, errore: messaggio(e) }
    }
    guarda(percorsoStato)

    // L'API dei plugin: le schede servono per aprire con un clic e come ultimo ripiego dell'ufficio.
    // Si richiedono insieme alla CLI, non a ogni file che cambia.
    if (conCli || !workspaces) {
      try {
        workspaces = (await orca.host.call('workspace.list', { includeStatus: true })).workspaces as any[]
        schedeApi = workspaces.map(daApi)
      } catch {
        workspaces = null
      }
    }

    const automazioni = cli.parte ? null : ((await EDIZIONE.automazioni?.(orca)) ?? null)

    const nuovo = componi({ ...inPiu, adesso, cli, motore, motoreSpento: !percorsoStato, api: { workspaces, automazioni }, botInArrivo: imp.botAttesi, foto, casa: dip.casa, opzioni: imp, fermo: !imp.animazioni, sandbox })
    if (!EDIZIONE.scelteAllaCoda) nuovo.invioScelte = destinoScelte(nuovo.bot, await caricaBotScelte())
    if (server) nuovo.serverScelto = server
    nuovo.scelte = await scelteDel(nuovo, conCli && !cli.errore && !cli.parte?.parziale && codaLetta(nuovo, imp), adesso)
    preview = null
    quadro = nuovo
    if (!viva) return nuovo

    // La barra di stato si tocca solo quando cambia; il pannello viene avvisato a ogni giro, così sa
    // sempre quanto sono freschi i dati.
    const voce = voceBarra(nuovo)
    if (JSON.stringify(voce) !== barra) {
      try {
        await orca.host.call('statusBar.update', { id: VOCE, ...voce })
        barra = JSON.stringify(voce)
      } catch (e) {
        orca.log('barra di stato: ' + messaggio(e))
      }
    }
    orca.panels.post('regia.cambiato', { quando: nuovo.quando })
    return nuovo
  }

  /** I server abbinati ascoltati nell'ultimo giro sulla CLI. */
  const ascoltati = (): { ok: Set<string>; interi: Set<string> } => {
    const server = cli.parte?.server ?? []
    return { ok: new Set(server.filter((s) => s.ok).map((s) => s.via)), interi: new Set(server.filter((s) => s.intero).map((s) => s.via)) }
  }

  /** Chi riceve le scelte. */
  async function botDelleScelte(q: Quadro): Promise<BotScelte | null> {
    if (!EDIZIONE.scelteAllaCoda) return caricaBotScelte()
    const b = q.coda.presente ? q.bot.find((x) => x.nome === q.coda.bot) : undefined
    return { id: String(b?.id ?? '').toLowerCase(), nome: q.coda.bot }
  }

  async function caricaBotScelte(): Promise<BotScelte | null> {
    if (botScelte !== undefined) return botScelte
    try {
      botScelte = botScelteDa(await orca.storage.get(CHIAVE_BOT))
    } catch {
      botScelte = null
    }
    return botScelte
  }

  /**
   * Il menu «Send choices to» del pannello: `bot` è l'id di uno dei bot di Orca, o vuoto per nessuno. Si
   * salva nello storage del plugin e vale da subito; non manda niente. Un id che non è di un bot si rifiuta.
   */
  async function sceglieBot(chiesta: unknown): Promise<{ invioScelte: Quadro['invioScelte'] } | { errore: string }> {
    const id = chiesta && typeof chiesta === 'object' && typeof (chiesta as any).bot === 'string' ? String((chiesta as any).bot).toLowerCase() : null
    if (id === null) return { errore: '面板发来的机器人选择无效：没有作任何改动。' }
    const q = quadro ?? (await aggiorna())
    const b = id ? q.bot.find((x) => x.id.toLowerCase() === id && !x.soloMotore && ID_BOT.test(x.id)) : null
    if (id && !b) return { errore: '这不是 Orca 的机器人：没有作任何改动。' }
    const nuovo: BotScelte | null = b ? { id: b.id.toLowerCase(), nome: corto(b.nome, 80) } : null
    try {
      await orca.storage.set(CHIAVE_BOT, nuovo)
    } catch (e) {
      return { errore: '无法保存机器人选择：' + messaggio(e) }
    }
    botScelte = nuovo
    q.invioScelte = destinoScelte(q.bot, nuovo)
    orca.log(nuovo ? `choices now go to ${nuovo.nome}` : 'choices are no longer sent')
    orca.panels.post('regia.cambiato', { quando: q.quando })
    return { invioScelte: q.invioScelte }
  }

  /** La scelta del menu «Paired servers», letta una volta. Dove il menu non c'è, è sempre spenta. */
  async function caricaServer(): Promise<ServerScelto | null> {
    if (EDIZIONE.senzaServer) return null
    if (serverScelto !== undefined) return serverScelto
    try {
      serverScelto = serverSceltoDa(await orca.storage.get(CHIAVE_SERVER))
    } catch {
      serverScelto = null
    }
    return serverScelto
  }

  /**
   * Il menu «Paired servers» del pannello: `server` è vuoto (spento), `*` (tutti) o il nome di uno dei server che Orca
   * nomina. Si salva nello storage del plugin e vale dal giro che parte subito; non manda niente a nessun bot.
   */
  async function sceglieServer(chiesta: unknown): Promise<{ serverScelto: ServerScelto | null } | { errore: string }> {
    const via = chiesta && typeof chiesta === 'object' && typeof (chiesta as any).server === 'string' ? String((chiesta as any).server) : null
    if (via === null) return { errore: '面板发来的服务器选择无效：没有作任何改动。' }
    const q = quadro ?? (await aggiorna())
    const noto = via === '*' ? { via, nome: '' } : q.fonti.cli.server?.find((s) => s.via === via)
    if (via && !noto) return { errore: '这不是 Orca 的配对服务器：没有作任何改动。' }
    const nuovo: ServerScelto | null = via && noto ? { via: noto.via, nome: noto.nome } : null
    try {
      await orca.storage.set(CHIAVE_SERVER, nuovo)
    } catch (e) {
      return { errore: '无法保存服务器选择：' + messaggio(e) }
    }
    serverScelto = nuovo
    if (nuovo) q.serverScelto = nuovo
    else delete q.serverScelto
    orca.log(nuovo ? `paired servers read: ${nuovo.via === '*' ? 'every one' : nuovo.nome}` : 'paired servers are no longer read')
    // Un giro intero subito: i server appena accesi arrivano, quelli spenti escono.
    void tutto().catch((e) => orca.log('giro: ' + messaggio(e)))
    return { serverScelto: nuovo }
  }

  /**
   * Le scelte già mandate. Uno storage che non si legge non vale come vuoto: si rilegge la volta dopo, e intanto
   * non ci si scrive sopra, così quello che ricordava resta.
   */
  async function caricaInviate(): Promise<Record<string, SceltaInviata>> {
    if (inviate) return inviate
    let salvate: unknown
    try {
      salvate = await orca.storage.get(CHIAVE_INVIATE)
    } catch (e) {
      orca.log('scelte: ' + messaggio(e))
      return daSalvare
    }
    // Un'altra chiamata può averlo letto intanto: vale quella, con quello che ha aggiunto.
    if (inviate) return inviate
    inviate = { ...(salvate && typeof salvate === 'object' && !Array.isArray(salvate) ? (salvate as Record<string, SceltaInviata>) : {}), ...daSalvare }
    if (Object.keys(daSalvare).length) {
      daSalvare = {}
      await salvaInviate(inviate)
    }
    return inviate
  }

  async function salvaInviate(scelte: Record<string, SceltaInviata>): Promise<void> {
    try {
      await orca.storage.set(CHIAVE_INVIATE, scelte)
    } catch (e) {
      orca.log('scelte: ' + messaggio(e))
    }
  }

  /**
   * Il registro condiviso vale solo se sa anche le scelte mandate prima che ci fosse: prima ci entrano quelle dello
   * storage, poi si dice la presenza. Se non si leggono o non si scrivono la presenza non si dice (chi si fida di
   * quella non manda niente) e al giro dopo si riprova.
   */
  async function dichiara(): Promise<void> {
    if (!registro) return
    if (!migrata) {
      const salvate = ((await orca.storage.get(CHIAVE_INVIATE)) ?? {}) as Record<string, SceltaInviata>
      for (const [chiave, s] of Object.entries(salvate)) {
        if (!Number.isInteger(s?.o) || typeof s?.quando !== 'number') continue
        await registro.ricorda(chiave, s)
        apertePrima.push(chiave)
      }
      migrata = true
    }
    await registro.presenza()
  }

  /** Le scelte partite secondo il registro condiviso (da qui o da un altro processo). */
  async function condivise(): Promise<Record<string, SceltaInviata>> {
    try {
      return (await registro?.leggi()) ?? {}
    } catch (e) {
      // Se non si legge non si può nemmeno prendere una chiave: l'invio si ferma lì.
      orca.log('scelte: ' + messaggio(e))
      return {}
    }
  }

  /** I bot che `bot list` dà come di un altro computer (un server abbinato): da qui i loro item non si leggono. */
  const altrove = (): Set<string> => new Set((memoria.grezza?.bots ?? []).filter((b: any) => b?.server).map((b: any) => String(b.id)))

  /**
   * La coda di questo giro si è letta davvero: gli item di chi la tiene (di tutti i bot, quando la coda è di tutti)
   * sono arrivati adesso. Solo allora quello che non c'è più si può dimenticare: una lettura andata storta, che
   * lascia la coda vuota o vecchia, non cancella la memoria delle scelte inviate.
   */
  function codaLetta(q: Quadro, imp: Impostazioni): boolean {
    if (!q.coda.presente) return false
    // Chi tiene la coda si sceglie con la stessa regola con cui la si compone.
    const chi = orchestratoreTra(q.bot, imp.codaBot, imp)
    // Un bot di un altro computer non deve fare da ostacolo per quelli di questo: le sue scelte restano per conto loro.
    const diLa = altrove()
    const suoi = q.coda.diTutti ? q.bot.filter((b) => !b.soloMotore && (!diLa.has(b.id) || itemLetti.has(b.id))) : chi ? [chi] : []
    return suoi.length > 0 && suoi.every((b) => itemLetti.has(b.id))
  }

  /**
   * Le scelte inviate che valgono in questo quadro. Con la coda appena letta (`letta`) si dimenticano quelle di
   * voci uscite dalla coda o di domande cambiate; senza, si tengono tutte: anche quando `bot list` non ha risposto,
   * perché allora la coda può mancare di interi bot. Quelle sugli item di un bot di un altro computer restano finché
   * i suoi item non si leggono davvero, e quella di un item di un server abbinato finché quel server non è letto per
   * intero: spento nel menu, o muto, le sue voci mancano dalla coda ma la domanda può essere ancora lì.
   */
  async function scelteDel(q: Quadro, letta: boolean, inizio: number): Promise<Record<string, SceltaInviata>> {
    await caricaInviate()
    // Da qui a quando si scrive non si aspetta niente: quello che si toglie è tolto da quello che c'è adesso.
    const tutte = inviate ?? daSalvare
    const vive = scelteVive(tutte, q)
    const { interi } = ascoltati()
    for (const [chiave, s] of Object.entries(tutte)) if (!vive[chiave] && s?.server && !interi.has(s.server)) vive[chiave] = s
    // Con la coda di tutti i bot la chiave di una scelta comincia con l'id del bot dell'item.
    const nonLetti = [...altrove()].filter((id) => !itemLetti.has(id))
    for (const [chiave, s] of Object.entries(tutte)) if (!vive[chiave] && nonLetti.some((id) => chiave.startsWith(id + ':'))) vive[chiave] = s
    if (letta && inviate && Object.keys(vive).length !== Object.keys(tutte).length) {
      inviate = vive
      await salvaInviate(vive)
    }
    if (letta) await dimenticaChiuse(q, inizio)
    // Nel quadro entrano anche quelle partite altrove; nello storage restano solo le proprie.
    return { ...scelteVive(await condivise(), q), ...vive }
  }

  /**
   * Come quelle nello storage, nel registro si dimentica la scelta di una domanda che non è più aperta (l'item è
   * stato preso in carico, o chiede altro): se torna, si può mandare di nuovo. Solo con la coda letta davvero, solo
   * se qui era aperta all'ultima lettura (una coda mai vista non toglie niente), e solo quello che c'era già quando
   * il giro è cominciato (`inizio`).
   */
  async function dimenticaChiuse(q: Quadro, inizio: number): Promise<void> {
    if (!registro) return
    const aperte = q.coda.voci.filter((v) => v.stato === 'needs_you' && v.domanda?.evento).map((v) => `${v.uid}:${v.domanda?.evento}:`)
    const chiuse = apertePrima.filter((x) => !aperte.some((a) => x.startsWith(a)))
    try {
      const rimaste = chiuse.length ? await registro.dimentica((chiave, quando) => quando < inizio && chiuse.some((c) => chiave.startsWith(c))) : []
      apertePrima = [...aperte, ...rimaste]
    } catch (e) {
      // Si riprova al giro dopo, con lo stesso elenco.
      orca.log('scelte: ' + messaggio(e))
    }
  }

  /**
   * Un'opzione premuta nella coda: con un bot nel menu «Send choices to» la scelta va a quel bot, una
   * volta sola; senza, non parte niente (`spento`: il pannello copia la risposta e apre la chat). Dal
   * pannello arrivano solo uid, evento e due numeri; domanda e opzione si rileggono da Orca un attimo
   * prima di mandare, e se non sono più quelle non parte niente.
   */
  async function scegli(chiesta: unknown): Promise<EsitoScelta> {
    const r = richiestaScelta(chiesta)
    if (!r) return { stato: 'errore', motivo: '面板发来的选择无效：未发送任何内容。' }
    if (!EDIZIONE.scelteAllaCoda && !(await caricaBotScelte())) return { stato: 'spento' }
    const imp = await leggiImpostazioni()
    const q = quadro ?? (await aggiorna())
    const scelto = await botDelleScelte(q)
    if (!scelto) return { stato: 'spento' }
    const voce = q.coda.voci.find((v) => v.uid === r.item)
    const quesito = voce?.domanda?.evento === r.evento ? voce.domanda.domande[r.q] : undefined
    if (!voce || voce.stato !== 'needs_you' || !quesito?.opzioni[r.o]) return { stato: 'cambiata', motivo: '这个问题在这里已不再开放：未发送任何内容。' }
    const chiave = chiaveScelta(voce.uid, r.evento, r.q, quesito.multi ? r.o : undefined)
    const gia = (await caricaInviate())[chiave] ?? (await condivise())[chiave]
    if (gia) return { stato: 'inviata', o: gia.o, quando: gia.quando, gia: true }
    const volo = inVolo.get(chiave)
    if (volo) return volo
    const invio = invia(q, imp, scelto, voce, r.q, r.o, chiave).finally(() => inVolo.delete(chiave))
    inVolo.set(chiave, invio)
    return invio
  }

  /** Il computer di un bot per un comando: '' questo, il nome del suo server se lo si sta leggendo, null se non ci si arriva. */
  const computerDi = (server: ServerDiBot | undefined, letti: ServerScelto | null): string | null =>
    !server ? '' : server.via && serverLetto(letti?.via, server.via) ? server.via : null
  const dettoComputer = (server: ServerDiBot | undefined): string => (server ? `配对服务器“${server.nome}”` : '这台电脑')

  async function invia(q: Quadro, imp: Impostazioni, scelto: BotScelte, voce: Quadro['coda']['voci'][number], qi: number, oi: number, chiave: string): Promise<EsitoScelta> {
    // Chi riceve: il bot del menu, per id. Chi ha l'item: il bot della voce.
    const destino = q.bot.find((b) => b.id.toLowerCase() === scelto.id && !b.soloMotore)
    if (!destino || !ID_BOT.test(destino.id)) return { stato: 'errore', motivo: EDIZIONE.scelteAllaCoda ? `在 Orca 的机器人里找不到 ${scelto.nome}：未发送任何内容。` : `“${scelto.nome || '选定的机器人'}”（「把选项发给」）已经不是 Orca 的机器人：未发送任何内容。` }
    const suo = q.bot.find((b) => b.nome === voce.bot && (b.server?.via ?? '') === (voce.server?.via ?? ''))
    // La scelta va al computer dell'item, o non parte: il numero di un item vale solo sul computer che lo ha, e un
    // bot di un altro computer lo scriverebbe sul suo.
    const letti = await caricaServer()
    const delItem = computerDi(voce.server, letti), delBot = computerDi(destino.server, letti)
    if (delItem === null) return { stato: 'errore', motivo: `这个项目在${dettoComputer(voce.server)}上，Regia 没有在读取它（配对服务器）：未发送任何内容。` }
    if (delBot === null) return { stato: 'errore', motivo: `“${destino.nome}”在${dettoComputer(destino.server)}上，Regia 没有在读取它（配对服务器）：未发送任何内容。` }
    if (delItem !== delBot) return { stato: 'errore', motivo: `这个项目在${dettoComputer(voce.server)}上，而“${destino.nome}”在${dettoComputer(destino.server)}上：选项只能发给项目所在电脑上的机器人。未发送任何内容。` }
    const eseguibile = eseguibileBuono(dip, imp.orca, memoria)
    let item: any
    try {
      item = await leggiItem(dip, eseguibile, voce.numero, delItem)
    } catch (e) {
      return { stato: 'errore', motivo: '无法从 Orca 读取项目：' + messaggio(e) + '。未发送任何内容。' }
    }
    // La domanda dev'essere ancora quella che si è vista: stesso item dello stesso bot, che aspetta ancora
    // una risposta, stesso evento, e la stessa opzione allo stesso posto.
    const proprietario = String(item?.owner?.botId ?? suo?.id ?? '')
    const stessa =
      item &&
      (!suo || proprietario === suo.id) &&
      (item.uid === undefined || String(item.uid) === voce.uid || `${proprietario}:${item.uid}` === voce.uid) &&
      item.status === 'needs_you' &&
      String(item.question?.eventId ?? '') === voce.domanda?.evento &&
      normaDomanda(item.question, dip.casa)?.domande[qi]?.opzioni[oi]?.etichetta === voce.domanda?.domande[qi]?.opzioni[oi]?.etichetta
    const quando = dip.adesso()
    // L'item è del bot che riceve: il messaggio va nella chat dell'item. Di un altro bot: nella sua chat Home, col nome di chi ha l'item.
    const nellItem = proprietario === destino.id
    const m = stessa ? messaggioScelta({ numero: voce.numero, titolo: String(item.title ?? voce.titolo), quesiti: quesitiDi(item.question), q: qi, o: oi, quando, diAltro: nellItem ? undefined : voce.bot || undefined }) : null
    if (!m) {
      chiedi(true)
      return { stato: 'cambiata', motivo: 'Orca 里这个问题已变化或已关闭：未发送任何内容。' }
    }
    // La chiave si prende un attimo prima di mandare: chi l'ha già presa, anche in un altro processo, la manda lui.
    let presa: Presa | undefined
    try {
      presa = await registro?.prendi(chiave, { o: oi, quando })
    } catch (e) {
      return { stato: 'errore', motivo: '无法写入共享选择记录：' + messaggio(e) + '。未发送任何内容。' }
    }
    if (presa && !presa.libera) return presa.gia ? { stato: 'inviata', o: presa.gia.o, quando: presa.gia.quando, gia: true } : { stato: 'errore', motivo: presa.motivo ?? '未发送任何内容。' }
    const motivo = await mandaScelta(dip, eseguibile, { bot: destino.id, numero: voce.numero, nellItem, server: delBot, ...m })
    const forse = Boolean(motivo?.endsWith(FORSE))
    if (presa?.libera) await (!motivo ? presa.partita() : forse ? presa.forse() : presa.lascia()).catch((e) => orca.log('scelte: ' + messaggio(e)))
    // Col registro condiviso una scelta che forse è partita non si rimanda: lo si dice subito, senza invitare a riprovare.
    if (motivo) return { stato: 'errore', motivo: presa && forse ? motivo.replace(FORSE, FORSE_E_BASTA) : motivo }
    const fatta: SceltaInviata = { o: oi, quando, ...(delItem ? { server: delItem } : {}) }
    await caricaInviate()
    if (inviate) {
      inviate = { ...inviate, [chiave]: fatta }
      await salvaInviate(inviate)
    } else daSalvare = { ...daSalvare, [chiave]: fatta }
    orca.log(`choice sent to ${destino.nome}: item ${voce.numero}, question ${qi + 1}, option ${oi + 1}`)
    if (quadro) quadro.scelte = { ...(quadro.scelte ?? {}), [chiave]: fatta }
    // Il bot aggiornerà l'item: la coda si rilegge presto, e la carta esce quando l'ha fatto.
    chiedi(true)
    return { stato: 'inviata', o: oi, quando }
  }

  /** Un giro alla volta: chi chiede mentre uno è in corso aspetta quello. */
  function aggiorna(): Promise<Quadro> {
    if (!inCorso) {
      timer?.annulla()
      scadenza = Infinity
      inCorso = giro().finally(() => {
        preview = null
        inCorso = null
        // Qualcuno ha chiesto un giro mentre questo girava: parte appena si può. Altrimenti il prossimo
        // è quello a tempo sulla CLI.
        if (daFare.cli || daFare.ancora) programma(DOPO_EVENTO_MS)
        else programma(GIRO_CLI_MS - (dip.adesso() - ultimoCli), true)
      })
    }
    return inCorso
  }

  /** Prenota il prossimo giro tra `traMs` (mai prima del minimo tra due giri). Una prenotazione più vicina vince. */
  function programma(traMs: number, conCli = false): void {
    if (!viva) return
    const attesa = Math.max(traMs, MINIMO_TRA_GIRI_MS - (dip.adesso() - ultimoGiro), 0)
    const quando = dip.adesso() + attesa
    // Il giro a tempo porta con sé la CLI solo se è lui a scattare: lo dice chi lo prenota.
    if (timer && quando >= scadenza) return
    timer?.annulla()
    scadenza = quando
    timer = dip.dopo(attesa, () => {
      timer = null
      scadenza = Infinity
      if (conCli || dip.adesso() - ultimoCli >= GIRO_CLI_MS) daFare.cli = true
      void aggiorna().catch((e) => orca.log('giro: ' + messaggio(e)))
    })
  }

  /** Qualcosa è cambiato (un evento di Orca, un file): un giro presto, con la CLI se serve. Mai due insieme. */
  function chiedi(conCli: boolean): void {
    if (conCli) daFare.cli = true
    // Il giro in corso potrebbe aver già letto: quando finisce ne parte un altro.
    daFare.ancora = true
    if (!inCorso) programma(DOPO_EVENTO_MS)
  }

  /** «Aggiorna» dal pannello: rilegge tutto adesso, e risponde col quadro nuovo. */
  async function tutto(): Promise<Quadro> {
    // Due richieste insieme fanno un giro solo; un giro parziale in corso si lascia finire, poi parte quello intero.
    while (inCorso) {
      if (inCorsoTutto) return inCorso
      await inCorso.catch(() => {})
    }
    daFare.cli = daFare.tutto = true
    return aggiorna()
  }

  async function apri(b: Bersaglio): Promise<{ aperto: boolean; come?: 'terminale' | 'scheda'; motivo?: string }> {
    const nonTrovato = { aperto: false, motivo: '在 Orca 里找不到这个标签页。' }
    if (b?.botChat !== undefined) {
      const {bot,chat}=b.botChat ?? {}
      const owner=(preview ?? quadro)?.bot.find(x=>x.id===bot && !x.server)
      const known=owner?.chatTargets?.filter(x=>x.id===chat && !x.closed)
      if(!ID_BOT.test(bot || '') || !ID_BOT.test(chat || '') || known?.length!==1) return nonTrovato
      try {
        const exe=eseguibileBuono(dip,(await leggiImpostazioni()).orca,memoria)
        const listed=JSON.parse(await dip.lancia(exe,['bot','chats','--bot',bot,'--json']))
        const matches=listed.ok===true && Array.isArray(listed.result?.chats) ? listed.result.chats.filter((x:any)=>x.id===chat && !x.closed) : []
        if(matches.length!==1) return nonTrovato
        const opened=JSON.parse(await dip.lancia(exe,['bot','chats','open',chat,'--bot',bot,'--focus','--json']))
        return opened.ok===true && opened.result?.chatId===chat && opened.result.focused===true ? {aperto:true} : nonTrovato
      } catch { return nonTrovato }
    }
    if (b?.itemKey !== undefined) {
      const data = (preview ?? quadro)?.board
      const row = data && [...data.pending, ...data.completed, ...data.review].find(x => x.target && x.key === b.itemKey)
      if (!row || !ID_BOT.test(row.bot) || !ID_BOT.test(row.chat)) return nonTrovato
      const changed = { aperto: false, motivo: '事项已变化或无法核对，请刷新后从原事项查看。' }
      try {
        const exe = eseguibileBuono(dip, (await leggiImpostazioni()).orca, memoria)
        const i = await leggiItem(dip, exe, row.number)
        if ((row.status==='needs_you' && !pendingPrompts(i,dip.casa,dip.adesso()).length) || i?.number !== row.number || i.uid !== row.uid || i.owner?.botId !== row.bot ||
            i.chat?.id !== row.chat || i.status !== row.status || (i.question?.eventId ?? '') !== row.event ||
            (row.status === 'done' && i.closedAt !== row.time)) return changed
        // Only a user click can reveal the verified local chat. Never answer, send or fall back to Home.
        const result = JSON.parse(await dip.lancia(exe, ['bot', 'chats', 'open', row.chat, '--bot', row.bot, '--focus', '--json']))
        if (result.ok === true && result.result?.chatId === row.chat && result.result.focused === true) return { aperto: true }
        return { aperto: false, motivo: '未能切到原对话，请按事项号在 Orca 中查看。' }
      } catch { return changed }
      return nonTrovato
    }
    const terminale = typeof b?.terminale === 'string' && /^[\w:.-]{1,120}$/.test(b.terminale) ? b.terminale : null
    const percorso = typeof b?.percorso === 'string' && b.percorso.length < 1024 ? espandi(b.percorso, dip.casa) : null
    // Il server abbinato su cui sta la cosa da aprire; vuoto: questo computer.
    const server = typeof b?.server === 'string' ? b.server : ''
    if (server && !NOME_SERVER.test(server)) return nonTrovato
    if (server && !serverLetto((await caricaServer())?.via, server)) return { aperto: false, motivo: `它在配对服务器“${server}”上，Regia 没有在读取它（配对服务器）。` }
    if (b.workspace !== undefined) {
      // Never guess a parent folder, name or terminal for a matrix row.
      const visible = preview ?? quadro
      const pinned = !server && b.terminale === null && visible?.pins?.some(p =>
        p.target.workspace === b.workspace && p.target.percorso === percorso)
      if (!pinned && ![...(visible?.matrix ?? []), ...(visible?.board?.sessions ?? [])].some(t => t.target?.workspace === b.workspace && t.target?.percorso === percorso && t.target?.terminale === terminale && (t.target?.server || '') === server)) return nonTrovato
      try {
        const all = (await orca.host.call('workspace.list')).workspaces.map(daApi)
        const matches = all.filter(w => w.id === b.workspace && w.path === percorso &&
          (pinned ? !w.host || w.host === 'local' : server ? w.host === (cli.parte?.server?.find(s => s.via === server)?.host || 'runtime:' + server) : !w.host?.startsWith('runtime:')))
        if (matches.length !== 1) return nonTrovato
        if (terminale) {
          // A click on a specific thread must never open an arbitrary sibling.
          const { agents } = await orca.host.call('agents.list', { workspaceId: matches[0].id })
          const session = terminale.startsWith('orca_session_id:') ? terminale.slice('orca_session_id:'.length) : ''
          const exact = agents.filter(a => a.terminalId === terminale || (session && a.sessionId === session))
          if (exact.length > 1 || (!exact.length && visible?.board?.sessions.some(t => t.target?.workspace === b.workspace))) return nonTrovato
          const terminalId = exact[0]?.terminalId || terminale
          if (!(await orca.host.call('terminal.focus', { terminalId })).focused) return nonTrovato
          return { aperto: true, come: 'terminale' }
        }
        await orca.host.call('workspace.open', { workspaceId: matches[0].id })
        return { aperto: true, come: 'scheda' }
      } catch (e) { return { aperto: false, motivo: messaggio(e) } }
    }
    if (terminale) {
      try {
        if ((await orca.host.call('terminal.focus', { terminalId: terminale })).focused) return { aperto: true, come: 'terminale' }
      } catch {
        // An exact target must not fall back to an unrelated workspace tab.
      }
      return nonTrovato
    }
    if (percorso) {
      if (!schedeApi.length) {
        try {
          schedeApi = ((await orca.host.call('workspace.list')).workspaces as any[]).map(daApi)
        } catch {
          schedeApi = []
        }
      }
      // Lo stesso percorso può esserci qui e su un server: vale solo una scheda del computer giusto.
      const diUnServer = (s: { host: string | null }): boolean => Boolean(s.host?.startsWith('runtime:'))
      let adatte = schedeApi.filter((s) => !diUnServer(s))
      if (server) {
        const host = cli.parte?.server?.find((s) => s.via === server)?.host || `runtime:${server}`
        adatte = schedeApi.filter((s) => s.host === host)
      } else if (!schedaPer(adatte, percorso, dip.casa) && quadro?.fonti.ufficioDa === 'api') {
        // Senza la CLI le voci vengono dall'elenco di Orca, che ha anche le schede dei server: quella è l'unica adatta.
        adatte = schedeApi
      }
      const scheda = schedaPer(adatte, percorso, dip.casa)
      if (scheda) {
        try {
          await orca.host.call('workspace.open', { workspaceId: scheda.id })
          return { aperto: true, come: 'scheda' }
        } catch (e) {
          return { aperto: false, motivo: messaggio(e) }
        }
      }
    }
    return nonTrovato
  }

  orca.panels.handle('regia.quadro', async () => preview ?? quadro ?? (await aggiorna()))
  orca.panels.handle('regia.aggiorna', () => tutto())
  orca.panels.handle('regia.apri', (bersaglio) => apri(bersaglio))
  // Un'opzione premuta nella coda: la scelta va al bot dell'impostazione, se c'è. Solo da un clic nel pannello, mai da un giro.
  orca.panels.handle('regia.scelta', (chiesta) => scegli(chiesta))
  // Il menu «Send choices to» della Queue: quale bot riceve le scelte. Non manda niente.
  if (!EDIZIONE.scelteAllaCoda) orca.panels.handle('regia.botScelte', (chiesta) => sceglieBot(chiesta))
  // Il menu «Paired servers»: quali server abbinati leggere. Non manda niente.
  if (!EDIZIONE.senzaServer) orca.panels.handle('regia.server', (chiesta) => sceglieServer(chiesta))
  // L'immagine caricata di un bot. Il pannello dà solo l'id di un bot del quadro: si cerca tra le
  // foto già lette dalle case dei bot, e da qui non parte nessuna lettura di file.
  orca.panels.handle('regia.foto', async (chiesta) => {
    const id = typeof chiesta?.bot === 'string' ? chiesta.bot : ''
    const bot = id ? (preview ?? quadro)?.bot.find((b) => b.id === id) : undefined
    const sua = bot ? fotoDi(foto, bot)?.sua : null
    return sua ? { impronta: sua.impronta, url: sua.url } : null
  })

  // Il registro di una prova della sandbox. Il pannello dà solo l'id di una prova del quadro: il nome del
  // file è quello letto dal suo file di stato, e si cerca soltanto nella cartella dei registri.
  orca.panels.handle('regia.registro', async (chiesta) => {
    const id = typeof chiesta?.prova === 'string' ? chiesta.prova : ''
    const prova = id ? sandbox?.prove.find((p) => p.id === id) : undefined
    if (!prova) return { stato: 'sconosciuta' as const, nome: '', testo: '' }
    const testo = prova.registro ? await leggiRegistro(dip, prova.registro) : null
    return testo === null ? { stato: 'manca' as const, nome: prova.registro, testo: '' } : { stato: 'pronto' as const, nome: prova.registro, testo }
  })

  // Use the same package identity as the companion. Never toggle an unrelated sidebar.
  orca.panels.handle('beta.mail', mailBridge())
  orca.panels.handle('beta.orb', input => orbAction(input))
  orca.panels.handle('beta.migrate', (input: unknown) => {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const mode = raw.mode === 'status' || raw.mode === 'import' ? raw.mode : 'auto'
    return migrateLegacyStorage({
      storage: orca.storage,
      currentPluginKey: pluginKey,
      mode,
      overwrite: raw.overwrite === true,
      disableAuto: raw.disableAuto === true,
      isolatedTestMode: raw.isolatedTestMode === true || pluginKey !== FORMAL_PLUGIN_KEY,
      ...(typeof raw.legacyPath === 'string' ? { legacyPath: raw.legacyPath } : {}),
      env: process.env,
      now: dip.adesso()
    })
  })
  const reviewService = new ReviewService({
    storage: orca.storage,
    getDirs: async () => (await leggiImpostazioni()).reviewDirs,
    panelDir: fileURLToPath(new URL('../panel', import.meta.url)),
    onStateChange: (payload) => {
      if (viva) orca.panels.post('beta.review.changed', payload)
    },
    execCli: async (args) => {
      const exe = eseguibileBuono(dip, (await leggiImpostazioni()).orca, memoria)
      return dip.lancia(exe, args)
    },
    now: () => dip.adesso()
  })
  orca.panels.handle('beta.review.state', (input: unknown) => {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const completedTitles = Array.isArray(raw.completedTitles) ? raw.completedTitles.filter((x): x is string => typeof x === 'string') : undefined
    return reviewService.getState({ forceScan: raw.forceScan === true, ...(completedTitles ? { completedTitles } : {}) })
  })
  orca.panels.handle('beta.review.refresh', () => reviewService.refresh())
  orca.panels.handle('beta.review.decision', (input: unknown) => reviewService.saveDecision(input))
  orca.panels.handle('beta.review.batch', (input: unknown) => reviewService.saveBatchDecision(input))
  orca.panels.handle('beta.review.crop', (input: unknown) => reviewService.saveAnnotationCrop(input))
  orca.panels.handle('beta.review.cropDelete', (input: unknown) => reviewService.deleteAnnotationCrop(input))
  orca.panels.handle('beta.review.autopass', (input: unknown) => reviewService.updateAutoPass(input))
  orca.panels.handle('beta.review.optin', (input: unknown) => reviewService.updateOptIn(input))
  orca.panels.handle('beta.review.sendFeedback', (input: unknown) => reviewService.sendFeedbackBundle(input))
  orca.panels.handle('beta.review.exportStandards', () => reviewService.exportAcceptanceStandards())
  orca.panels.handle('beta.review.thumb', (input: unknown) => {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const id = typeof raw.id === 'string' ? raw.id : ''
    const side = raw.side === 'after' ? 'after' : 'before'
    return reviewService.getThumbnail(id, side)
  })
  orca.panels.handle('beta.review.export', () => reviewService.getExportMarkdown())
  orca.panels.handle('beta.review.openFull', (input: unknown) => {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const id = typeof raw.id === 'string' && raw.id ? raw.id : undefined
    return reviewService.openReviewTab(id)
  })
  orca.panels.handle('beta.review.moveWindow', () => reviewService.moveReviewTabToWindow())

  const visibility = sidebar(orca, dip)
  orca.panels.handle('beta.sidebar', visibility.pulse)
  const compareSemver = (a: string, b: string): number => {
    const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0)
    const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0)
    for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
      const d = (pa[i] ?? 0) - (pb[i] ?? 0)
      if (d !== 0) return d
    }
    return 0
  }
  const readCurrentVersion = async (): Promise<string> => {
    try {
      const p = fileURLToPath(new URL('../orca-plugin.json', import.meta.url))
      const raw = JSON.parse(await readFile(p, 'utf8'))
      return typeof raw?.version === 'string' ? raw.version : ''
    } catch {
      return ''
    }
  }
  const UPDATE_REPO = 'a97652216-oss/beta-for-orca'
  const updateCmd = `orca plugin update ${pluginKey}`
  let lastLatestTag = ''
  orca.panels.handle('beta.update.check', async () => {
    const current = await readCurrentVersion()
    try {
      const ac = new AbortController()
      const t = setTimeout(() => ac.abort(), 8000)
      const res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'beta-hub' },
        signal: ac.signal
      }).finally(() => clearTimeout(t))
      if (!res.ok) return { ok: false, current, latest: '', hasUpdate: false, message: `检查更新失败（HTTP ${res.status}）`, command: updateCmd, url: `https://github.com/${UPDATE_REPO}/releases` }
      const data: any = await res.json()
      const tag = typeof data?.tag_name === 'string' ? data.tag_name.trim() : ''
      const latest = tag.replace(/^v/i, '')
      lastLatestTag = tag || (latest ? `v${latest}` : '')
      const hasUpdate = Boolean(current && latest && compareSemver(latest, current) > 0)
      return {
        ok: true,
        current,
        latest,
        tag: lastLatestTag,
        hasUpdate,
        url: typeof data?.html_url === 'string' ? data.html_url : `https://github.com/${UPDATE_REPO}/releases`,
        notes: typeof data?.body === 'string' ? data.body.trim().slice(0, 800) : '',
        command: updateCmd,
        installCommand: lastLatestTag ? `orca plugin install ${UPDATE_REPO}@${lastLatestTag}` : `orca plugin install ${UPDATE_REPO}`
      }
    } catch {
      return { ok: false, current, latest: '', hasUpdate: false, message: '无法连接 GitHub，请检查网络或稍后重试。', command: updateCmd, url: `https://github.com/${UPDATE_REPO}/releases` }
    }
  })
  orca.panels.handle('beta.update.run', async () => {
    const installCommand = lastLatestTag ? `orca plugin install ${UPDATE_REPO}@${lastLatestTag}` : `orca plugin install ${UPDATE_REPO}`
    try {
      const exe = eseguibileBuono(dip, (await leggiImpostazioni()).orca, memoria)
      const out = await dip.lancia(exe, ['plugin', 'update', pluginKey, '--json'])
      let parsed: any = null
      try { parsed = JSON.parse(out) } catch {}
      if (parsed?.ok) return { status: 'updated', message: '已更新到最新版本，重新打开面板即可生效。', command: updateCmd }
      const rawText = String(out ?? '')
      if (/approval_required|approval_stale/i.test(rawText)) {
        return { status: 'approval_required', message: '新版需要重新确认权限，请复制下方命令在终端确认授权。', command: installCommand }
      }
      return { status: 'manual', message: '自动更新未成功，请复制下方命令在终端手动更新。', command: installCommand }
    } catch (e: unknown) {
      const msg = messaggio(e)
      if (/approval_required|approval_stale/i.test(msg)) {
        return { status: 'approval_required', message: '新版需要重新确认权限，请复制下方命令在终端确认授权。', command: installCommand }
      }
      return { status: 'manual', message: '自动更新未完成（可能原安装自本地目录），请复制下方命令更新。', command: installCommand }
    }
  })
  orca.commands.register(COMANDO, async () => {
    try {
      const exe = eseguibileBuono(dip, (await leggiImpostazioni()).orca, memoria)
      const result = JSON.parse(await dip.lancia(exe, ['plugin','open',pluginKey,'--panel','beta','--json']))
      if (!result.ok) throw Error()
      orca.panels.post('beta.expand', {})
      return 'Beta Hub'
    } catch {
      return '请在右侧栏选择 Beta Hub。请确认当前工作区与插件已启用。'
    }
  })

  for (const evento of ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'] as const) {
    orca.events.on(evento, () => chiedi(true))
  }
  orca.settings.onDidChange?.(() => chiedi(true))

  ferma = () => {
    viva = false
    void visibility.stop()
    void reviewService.stop()
    timer?.annulla()
    for (const occhio of occhi.values()) occhio.chiudi()
    occhi.clear()
    cambi.clear()
  }
  // Il primo giro parte poco dopo l'avvio, non dentro activate.
  programma(PRIMO_GIRO_MS)
}

export default function activate(orca: OrcaWorkerApi): void {
  avvia(orca)
}

export function deactivate(): void {
  ferma?.()
  ferma = null
}

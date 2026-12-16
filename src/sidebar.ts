import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import type { OrcaWorkerApi, PanelRequestContext } from 'orca/worker'
import type { Dipendenze } from './fonti'

const KEY = 'beta.sidebar.v1'
const TTL = 3500
const OPEN_TTL = 12000
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
type Request = { at: number; id: string; tab: number }
type Page = { visible: boolean; at: number; tab?: number; ack?: string }
type Clock = Pick<Dipendenze, 'casa' | 'posto' | 'adesso' | 'stato' | 'dopo' | 'osserva'>
const validTab = (v: unknown): v is number => Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 3
const fresh = (at: number, now: number, ttl: number) =>
  Number.isSafeInteger(at) && at > 0 && at <= now && now - at < ttl

// The descriptor pins a single version across atomic replacements. Never read
// a symlink target, wait on a pipe, or allocate according to a file's size.
export async function readOpen(file: string, now: number): Promise<Request | null> {
  try {
    const fd = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const info = await fd.stat()
      if (!info.isFile() || info.size < 1 || info.size > 1024) return null
      const buffer = Buffer.alloc(1025)
      const { bytesRead } = await fd.read(buffer, 0, buffer.length, 0)
      if (bytesRead !== info.size) return null
      const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, bytesRead)))
      if (!value || Object.keys(value).sort().join(',') !== 'at,id,tab' ||
          !fresh(value.at, now, OPEN_TTL) || !validTab(value.tab) ||
          typeof value.id !== 'string' || !UUID.test(value.id)) return null
      return { at: value.at, id: value.id, tab: value.tab }
    } finally { await fd.close() }
  } catch { return null }
}

export function sidebar(api: Pick<OrcaWorkerApi,'storage'|'panels'>, clock: Clock) {
  const mac = (clock.posto?.sistema ?? process.platform) === 'darwin'
  const dir = join(clock.casa, 'Library', 'Application Support', 'Beta Orb')
  const flag = join(dir, 'enabled')
  const file = join(dir, 'open.json')
  const pages = new Map<string, Page>()
  let active = '', claimant = '', command: Request | null = null, acknowledged = ''
  let last: Page | undefined
  let timer: ReturnType<Clock['dopo']> | undefined
  let expiry: ReturnType<Clock['dopo']> | undefined
  let watcher: ReturnType<Clock['osserva']> | undefined
  let wake: ReturnType<Clock['dopo']> | undefined
  let stopped = false
  let queue = Promise.resolve()

  function unwatch() {
    watcher?.chiudi()
    watcher = undefined
    wake?.annulla()
    wake = undefined
  }
  function watch() {
    if (watcher || stopped) return
    try {
      watcher = clock.osserva(dir, name => {
        if (wake || stopped || (name && name !== 'open.json' && name !== 'enabled')) return
        wake = clock.dopo(35, () => {
          wake = undefined
          if (!stopped) api.panels.post('beta.sidebar.wake', null)
        })
      }, unwatch)
    } catch { /* Each normal pulse also checks for an open request. */ }
  }

  // Only this worker publishes. Coalesce concurrent frames and serialize writes
  // so a slow visible write cannot land after the final hide.
  async function sync(caller: string): Promise<Request | null> {
    const enabled = await clock.stato(flag).then(s=>s.file,()=>false)
    if (!enabled) {
      last = undefined
      command = null
      expiry?.annulla()
      claimant = ''
      unwatch()
      return null
    }
    const request = caller && pages.get(caller)?.visible ? await readOpen(file,clock.adesso()) : null
    if (!last && request) {
      const saved = await api.storage.get(KEY).catch(()=>null)
      if (saved && typeof saved === 'object' && !Array.isArray(saved) && saved.ack === request.id)
        acknowledged = request.id
    }
    const now = clock.adesso()
    for (const [id,p] of pages) if (!fresh(p.at, now, TTL)) pages.delete(id)
    if (!pages.get(active)?.visible) active = [...pages].find(([,p])=>p.visible)?.[0] ?? ''
    if (!pages.get(claimant)?.visible) claimant = ''
    if (command && !fresh(command.at,now,OPEN_TTL)) command = null
    if (request && fresh(request.at,now,OPEN_TTL) && request.id !== command?.id &&
        (!command || request.at >= command.at)) {
      command = request
      claimant = ''
      expiry?.annulla()
      if (!stopped) expiry = clock.dopo(request.at + OPEN_TTL - now, () => {
        if (!stopped && command?.id === request.id) void publish('')
      })
    }
    const page = pages.get(caller)
    if (command && page?.visible && page.ack === command.id && page.tab === command.tab && claimant === caller) {
      acknowledged = command.id
      active = caller
    }
    const current = pages.get(active)
    const visible = !!current
    if (visible) watch()
    else unwatch()
    const tab = current?.tab ?? last?.tab
    const ack = command && acknowledged === command.id ? acknowledged : ''
    const signal: Page = {visible,at:now,...(tab !== undefined ? {tab}:{}),...(ack?{ack}:{})}
    if ((visible || last) && (!last || last.visible !== visible || last.tab !== tab || last.ack !== signal.ack ||
        (visible && (now-last.at >= 1050 || now < last.at)))) {
      try {
        await api.storage.set(KEY,signal)
        last = signal
      } catch { /* Retry on the next pulse. The reader independently enforces TTL. */ }
    }
    if (command && !ack && caller && active === caller && pages.get(caller)?.visible && (!claimant || claimant === caller)) {
      claimant = caller
      return command
    }
    return null
  }
  function publish(caller: string) {
    const result = queue.then(()=>sync(caller)).catch(()=>null)
    queue = result.then(()=>{})
    return result
  }
  function expire() {
    timer?.annulla()
    if (stopped) return
    const now = clock.adesso()
    let latest = 0
    for (const [id,p] of pages) {
      if (!fresh(p.at,now,TTL)) pages.delete(id)
      else if (p.visible) latest = Math.max(latest,p.at)
    }
    if (latest) timer = clock.dopo(latest + TTL - now, () => {
      expire()
      void publish('')
    })
  }
  function pulse(input: unknown, {panel}: PanelRequestContext) {
    if (!mac || stopped || panel.surface !== 'panel' || panel.contributionId !== 'beta') return 'unsupported'
    const p = input as Page
    if (!p || typeof p.visible !== 'boolean' || !fresh(p.at,clock.adesso(),TTL) ||
        (p.tab !== undefined && !validTab(p.tab)) || (p.ack !== undefined && (typeof p.ack !== 'string' || !UUID.test(p.ack)))) return null
    const previous = pages.get(panel.id)
    if (previous && p.at < previous.at) return null
    if (p.visible && !previous?.visible) active = panel.id
    pages.set(panel.id,{visible:p.visible,at:p.at,tab:p.tab,ack:p.ack})
    expire()
    return publish(panel.id)
  }
  function stop() {
    stopped = true
    expiry?.annulla()
    timer?.annulla()
    unwatch()
    pages.clear()
    if (mac && (last?.visible || active)) return publish('')
  }
  return { pulse, stop }
}

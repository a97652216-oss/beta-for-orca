// These lists share the worker frame, but never equate a finished dispatch with a closed item.
import type { Board, Bot, ItemRow } from './protocol'
import { agentStatus, safeTitle } from './matrix'
import { corto, normaDomanda, senzaPercorsi, type CliGrezza } from './norma'

type Raw = Record<string, any>
const validTime = (t: unknown): t is number => typeof t === 'number' && Number.isSafeInteger(t) && t > 0 && t < 8640000000000000
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

export function board(raw: CliGrezza, bots: Bot[], home: string): Board {
  const result: Board = { sessions: [], pending: [], review: [], completed: [], partial: false, historyPartial: false, unclear: 0 }
  const seen = new Set<string>()
  for (const b of bots) {
    const server = b.server?.via || ''
    if (b.server && !raw.server?.some(s => s.via === server && s.letto)) continue
    if (b.server?.vecchio) { result.partial = true; continue }
    const homes = raw.schede.filter(w => w.repo === 'Bots' && !w.isArchived && (w._server || '') === server &&
      (w.botId ? w.botId === b.id : w.bot === b.nome && bots.filter(x => x.nome === b.nome).length === 1))
    const chats=raw.perBot[b.id]?.chat?.chats
    const bySession=new Map<string,string>()
    if(Array.isArray(chats)) for(const chat of chats) {
      if(typeof chat?.id!=='string' || !chat.id) continue
      const name=safeTitle(chat.title)
      if(name)bySession.set(chat.id,name)
    }
    for (const w of homes) for (const a of w.agents ?? []) {
      const { state, reason } = agentStatus(a)
      if (!['working','permission','waiting','blocked','error','failed','quota'].includes(state)) continue
      const terminale = a.address || (a.orcaSessionId ? 'orca_session_id:' + a.orcaSessionId : null)
      const sessionId=a.orcaSessionId || (typeof terminale==='string' && terminale.startsWith('orca_session_id:') ? terminale.slice(16) : '')
      const fallback=safeTitle(a.conversationName)
      result.sessions.push({
        key: JSON.stringify([b.id, w.worktreeId, terminale || a.paneKey]), owner: b.id, sender: '', senderId: '',
        executor: safeTitle(a.agentType), project: '机器人对话', state, reason,
        action: safeTitle(a.taskTitle) || bySession.get(sessionId) || safeTitle(a.activity?.title) || (fallback!==safeTitle(b.nome) ? fallback : '') || '未提供任务标题',
        started: validTime(a.stateStartedAt) ? a.stateStartedAt : null, updated: a.updatedAt || 0,
        target: w.worktreeId && w.path ? { workspace: w.worktreeId, percorso: w.path, terminale, ...(server ? {server} : {}) } : null
      })
    }
    const page = raw.perBot[b.id]?.item
    if ((page?.botId && page.botId !== b.id) || !Array.isArray(page?.items) || (raw.letti && !raw.letti.includes(b.id))) {
      result.partial = true
      continue
    }
    const open: Raw[] = page.items
    if (page.nextCursor || page.counts?.needs_you > open.filter(i => i.status === 'needs_you').length) result.partial = true
    const history = page.completed
    const closed: Raw[] = Array.isArray(history?.items) && (!history.botId || history.botId === b.id) ? history.items : []
    if (!page.counts || history?.nextCursor || page.counts?.done > closed.length || (history?.botId && history.botId !== b.id)) result.historyPartial = true
    if (closed.some(i => i.status !== 'done' || open.some(o => o.number === i.number))) result.historyPartial = true
    for (const i of [...open, ...closed.filter(i => i.status === 'done')]) {
      if (!Number.isSafeInteger(i.number) || i.number <= 0 || (i.owner?.botId && i.owner.botId !== b.id)) continue
      const id = JSON.stringify([server,b.id,i.number])
      if (seen.has(id)) continue
      seen.add(id)
      const links: Raw[] = Array.isArray(i.links) ? i.links : []
      const chat = typeof i.chat?.id === 'string' ? i.chat.id : ''
      const event = i.question?.eventId ?? ''
      const key = JSON.stringify([id,i.uid,i.status,event,chat,i.closedAt])
      const row: ItemRow = {
        key, number:i.number, uid:i.uid ?? '', owner:b.nome, bot:b.id, status:i.status, title:corto(i.title,140,home),
        chat, chatTitle:corto(i.chat?.title,80,home), event, time:i.lastActivityAt || 0, note:'', links:[],
        target: !b.server && i.uid && uuid.test(b.id) && uuid.test(chat) ? { itemKey:key, percorso:null, terminale:null } : null
      }
      if (i.status === 'done') {
        if (!validTime(i.closedAt) || (validTime(i.createdAt) && i.closedAt < i.createdAt)) { result.historyPartial = true; continue }
        row.time = i.closedAt
        const report = links.find(l => l.kind === 'dispatch' && l.state === 'completed' && l.report?.subject)?.report
        row.note = corto(senzaPercorsi(i.closeNote || (report ? '交付回报 · ' + report.subject : '')), 220, home)
        row.links = links.filter(l => ['pr','file','url'].includes(l.kind) && typeof l.ref === 'string')
          .map(l => corto(l.ref, 512, home)).filter(Boolean)
        result.completed.push(row)
      } else if (i.status === 'needs_you' && !i.closedAt) {
        const prompts=pendingPrompts(i,home,raw.sourceTimes?.bots||Date.now())
        if(!prompts.length){
          if(!settled(i.question)) result.unclear++
          continue
        }
        row.note = prompts.join(' · ')
        result.pending.push(row)
      } else if (i.status === 'in_progress' && !i.closedAt) {
        const jobs = links.filter(l => l.kind === 'dispatch')
        if (jobs.length && jobs.every(l => l.state === 'completed' && validTime(l.settledAt))) result.review.push(row)
      }
    }
  }
  for (const list of [result.completed,result.pending,result.review]) list.sort((a,b) => b.time - a.time)
  return result
}

const settled=(q: Raw | undefined)=>!!q && !!(q.answeredAt || q.resolvedAt || q.dismissedAt ||
  q.answered===true || q.resolved===true || ['answered','resolved','dismissed','cancelled','expired'].includes(q.status))

export function pendingPrompts(i:Raw,home:string,now:number):string[]{
  const q=i?.question
  if(i?.status!=='needs_you' || i.closedAt || i.snoozedUntil>now || typeof q?.eventId!=='string' ||
     !q.eventId.trim() || settled(q) || (validTime(q.expiresAt) && q.expiresAt<=now)) return []
  const raw=Array.isArray(q.ask?.questions)&&q.ask.questions.length?q.ask.questions:q.decisions
  const remaining=Array.isArray(raw)?raw.filter(x=>!settled(x)):[]
  const ask=normaDomanda(q.ask?.questions?.length?{...q,ask:{...q.ask,questions:remaining},decisions:[]}:{...q,decisions:remaining},home)
  const prompts=ask?.domande.map(d=>d.chiede).filter(Boolean) || []
  if(!prompts.length && !raw?.length && typeof q.text==='string' && /[?？]$/.test(q.text.trim()))
    prompts.push(corto(senzaPercorsi(q.text),200,home))
  return prompts
}

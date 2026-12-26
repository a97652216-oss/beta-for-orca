// The roster and active sessions are authoritative. Work history only enriches a live match.
import { contentProjects } from './content-projects'
import type { Bot, MatrixTask, ProjectPin } from './protocol'
import type { CliGrezza } from './norma'

type Raw = Record<string, any>
const one = <T>(xs: T[]) => xs.length === 1 ? xs[0] : undefined
const text = (v: unknown) => typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : ''
const stamp = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 8640000000000000 ? v : 0
const live = new Set(['working', 'blocked', 'waiting', 'permission', 'error', 'failed', 'quota'])

// Only current host status is evidence. A task title or a previous reply may
// discuss limits even while the agent is working normally.
export function agentStatus(agent: Raw) {
  const state = text(agent.state)
  const code = /^(?:quota|quota_exceeded|insufficient_quota|usage_limit_reached|rate_limit(?:ed|_exceeded|_error)?|429)$/i
  const message = text(agent.programStatus?.message)
  const limit = /(?:\b(?:usage|rate|weekly|daily|spending) limit (?:reached|exceeded|hit)|\b(?:hit|reached|exceeded) (?:your |the )?(?:usage |rate )?limit\b|\bquota (?:exceeded|exhausted)|\btoo many requests\b|\bHTTP 429\b|(?:额度|配额|限额|用量)(?:已)?(?:耗尽|用完|不足|超限|达到上限)|(?:达到|超出|触及)(?:了)?(?:使用|用量|请求)?(?:限额|上限))/i
  if (code.test(state) || (live.has(state) && state !== 'permission' &&
      ([agent.error?.code, agent.errorCode, agent.programStatus?.code, agent.programStatus?.status].some(v => code.test(String(v))) ||
       limit.test(message) || (state !== 'working' && limit.test(text(agent.error?.message || agent.error)))))) {
    return { state: 'quota', reason: '请检查用量和重置时间' }
  }
  const reason = state === 'permission' ? '需要在 Orca 中确认授权' : state === 'waiting' ? '代理正在等待输入' : '宿主未提供阻塞原因'
  return { state, reason: ['permission','blocked','waiting','error','failed'].includes(state) ? safeTitle(message) || reason : '' }
}

// The CLI occasionally puts an entire dispatch brief in taskTitle.
export function safeTitle(v: unknown): string {
  if (typeof v !== 'string') return ''
  const line = v.trim().split(/[。\n\r]|(?:先读|请阅读|直接读取|只读核实|工作区路径|执行命令|以下是|You are working|TASK ===|AGENTS\.md)/i)[0].trim()
  if (/[\/\\]|(?:orca_session_id|worker-start|SKILL\.md|系统提示词|^提示词|^任务说明|^你是|^请你|^system:|^<|^\x60|^#{1,3} )/i.test(line) || line.length > 96) return ''
  return text(line)
}

// Deduplicate before both the Office counts and the graph. Paths never imply ownership.
export function uniqueWorktrees(raw: CliGrezza): Raw[] {
  const groups = new Map<string | number, Raw>()
  for (const [i,w] of (raw.schede ?? []).entries()) {
    const key = w.worktreeId ? JSON.stringify([w._server, w.hostId, w.worktreeId, w.path]) : i
    const previous = groups.get(key)
    const agents = new Map<string | number, Raw>()
    for (const a of [...(previous?.agents ?? []), ...(w.agents ?? [])]) {
      const job = a.address && w.worktreeId && raw.operai?.find(j => j.workspace === w.worktreeId &&
        (j._server || '') === (w._server || '') && j.terminal === a.address && j.outcome === 'in_progress' && j.terminalState === 'active')
      const id = job?.taskId || a.taskId || a.address || a.orcaSessionId || a.paneKey || a.agentId || agents.size
      const old = agents.get(id)
      if (!old || (stamp(a.updatedAt) || stamp(a.stateStartedAt)) > (stamp(old.updatedAt) || stamp(old.stateStartedAt))) agents.set(id,a)
    }
    groups.set(key, { ...w, agents: [...agents.values()] })
  }
  return [...groups.values()]
}

export function contentPins(raw: CliGrezza, bots: Bot[]) {
  const pins: ProjectPin[] = [], pinIssues: string[] = []
  if (raw.matrixUnavailable || raw.parziale) return { pins, pinIssues }
  for (const { repoId, botId, label } of contentProjects) {
    const bot = bots.find(b => !b.server && !b.inPausa && b.id === botId)
    const local = raw.schede.filter(w => w.repoId === repoId && !w.isArchived && !w._server &&
      (!w.hostId || w.hostId === 'local') && w.worktreeId && w.path)
    if (!bot && !local.length) continue
    const mains = local.filter(w => w.isMainWorktree === true)
    const choices = mains.length ? mains : local.filter(w => w.isMainWorktree !== false)
    const w = one([...new Map(choices.map(w => [w.worktreeId, w])).values()])
    if (!bot || !w) {
      pinIssues.push(label + (!bot ? '：负责人不在用' : '：主工作区缺失或不唯一'))
      continue
    }
    const competing = bots.some(b => !b.server && b.id !== botId &&
      raw.perBot[b.id]?.lavori?.workspaces?.some((s: Raw) => s.id === w.worktreeId))
    if (competing || (w.botId && w.botId !== botId) || (w.bot && ![botId, bot.nome].includes(w.bot)) ||
        choices.some(x => x.worktreeId === w.worktreeId && (x.path !== w.path || (x.botId && x.botId !== botId)))) {
      pinIssues.push(label + '：工作区归属冲突')
      continue
    }
    pins.push({ repoId, owner: botId, label, project: safeTitle(w.repo) || label,
      target: { workspace: w.worktreeId, percorso: w.path, terminale: null } })
  }
  return { pins, pinIssues }
}

// A unique parent label is a layout hint only. Never treat it as a dispatch.
function groupFor(raw:CliGrezza,w:Raw,members:Bot[]) {
  if (!w.parentWorktreeId) return ''
  const parent=one(raw.schede.filter(p=>p.worktreeId===w.parentWorktreeId && !p.isArchived &&
    (p._server||'')===(w._server||'') && (p.hostId||'local')===(w.hostId||'local')))
  if (!parent || parent.repo==='Bots') return ''
  const group=text(parent.repo).replace(/^\d{2}(?:-\d{2})?\s+/,'')
  if(!group)return ''
  return one(members.filter(b=>text(b.nome).split(/\s*·\s*/)[0]===group))?.id || ''
}

export function matrix(raw: CliGrezza, bots: Bot[], home: string, pins: ProjectPin[] = []): MatrixTask[] {
  const tasks = new Map<string, MatrixTask>()
  for (const w of raw.schede) {
    if (w.isArchived || w.repo === 'Bots' || (w._server && !raw.server?.some(s => s.via === w._server && s.letto && s.ok))) continue
    const server = w._server || ''
    // Only a repository name identifies a project. Work can still use the
    // display/chat name as its fallback label without creating a graph node.
    const repo = safeTitle(w.repo)
    const repoId = text(w.repoId)
    const projectId = repoId || text(w.worktreeId)
    const projectKey = repo && projectId ? JSON.stringify([server, w.hostId || 'local', repoId ? 'repo' : 'workspace', projectId]) : ''
    const members = bots.filter(b => !b.inPausa && !b.server?.vecchio && (b.server ? b.server.via : '') === server)
    const pin = !server && pins.find(p => p.repoId === w.repoId && p.target.workspace === w.worktreeId)
    const owners = members.filter(b => w.worktreeId && raw.perBot[b.id]?.lavori?.workspaces?.some((s: Raw) => s.id === w.worktreeId))
    const owner = w.botId ? members.find(b => b.id === w.botId) : owners.length ? one(owners) : undefined
    const jobs: Raw[] = (raw.operai ?? []).filter(j => (j._server || '') === server && w.worktreeId && j.workspace === w.worktreeId && j.outcome === 'in_progress' && j.terminalState === 'active')
    const agents: Raw[] = w.agents ?? []
    const rows = agents.length || pin ? agents : [{ state: w.status }]
    for (const g of rows) {
      const { state, reason } = agentStatus(g)
      const session = text(g.address) || text(g.orcaSessionId) || text(g.paneKey)
      const job = one(jobs.filter(j => session && j.terminal === session))
      const possible = members.flatMap(b => (raw.perBot[b.id]?.lavori?.items ?? []).filter((i: Raw) =>
        i.dispatchId && live.has(i.state) && (job ? job.dispatchId === i.dispatchId :
          jobs.some(j => j.dispatchId === i.dispatchId) && text(g.taskTitle) && text(i.title) === text(g.taskTitle) &&
          agents.filter(a => text(a.taskTitle) === text(g.taskTitle)).length === 1)
      ).map((i: Raw) => ({ b, i })))
      const match = one(possible)
      const dispatch = job?.dispatchId || match?.i.dispatchId
      const taskId = job?.taskId || jobs.find(j => dispatch && j.dispatchId === dispatch)?.taskId
      const member = match?.b ?? (pin ? members.find(b => b.id === pin.owner) : owner)
      const linked = member && dispatch ? one<Raw>((raw.perBot[member.id]?.item?.items ?? []).filter((i: Raw) =>
        i.links?.some((l: Raw) => l.kind === 'dispatch' && (l.latest || l.ref) === dispatch))) : undefined
      const project = repo || safeTitle(w.displayName) || safeTitle(g.conversationName) || text(g.agentType)
      const title = [match?.i.title, g.taskTitle, linked?.title, g.activity?.title, g.conversationName, state === 'working' ? g.programStatus?.message : '']
        .map(safeTitle).find(t => t && ![project, w.displayName, w.branch, String(w.branch).replace(/^refs\/heads\//, '')].includes(t))
      const workspace = text(w.worktreeId) || text(w.path)
      const key = JSON.stringify([server, home ? workspace.split(home).join('~') : workspace, taskId || g.taskId || dispatch || session || g.agentId])
      const updated = stamp(g.updatedAt) || stamp(g.stateStartedAt) || stamp(w.lastActivityAt) || stamp(match?.i.startedAt)
      const previous = tasks.get(key)
      if (previous && previous.updated >= updated) continue
      // app, chat names and item ownership do not identify a sender.
      const source = job ? match?.i.source : undefined
      const by = source?.source === 'bot' ? members.find(b => b.id === source.botId) : undefined
      const sender = source?.source === 'boss' ? 'Boss' : by?.nome
      const started = stamp(g.stateStartedAt) || (state === 'working' && job ? stamp(match?.i.startedAt) : 0)
      const terminal = text(g.address) || (g.orcaSessionId ? 'orca_session_id:' + g.orcaSessionId : null)
      const groupHint = !member && !w.botId && !owners.length && !possible.length ? groupFor(raw,w,members) : ''
      tasks.set(key, {
        ...(groupHint ? {groupHint} : {}),
        started: started || null, executor: safeTitle(g.agentType), senderId: by?.id || '',
        ...(projectKey ? { projectKey } : {}),
        key, project, owner: member?.id ?? '', sender: sender || '', state, updated,
        action: title ? (home ? title.split(home).join('~') : title).slice(0, 160) : '未提供任务标题',
        reason,
        target: w.worktreeId && w.path ? { workspace: w.worktreeId, percorso: w.path, terminale: terminal, ...(server ? { server } : {}) } : null
      })
    }
  }
  return [...tasks.values()].filter(t => live.has(t.state)).sort((a,b) => Number(b.state === 'working') - Number(a.state === 'working') || b.updated - a.updated)
}

/**
 * Full project catalog from Orca worktrees (including idle repositories without
 * an actively running agent) so the organization view reflects real Orca projects
 * and distinguishes "no linked projects" from "read failed".
 */
export function projectCatalog(raw: CliGrezza, bots: Bot[], home: string, pins: ProjectPin[] = []): MatrixTask[] {
  const entries = new Map<string, MatrixTask>()
  const stateRank = (s: string) => ['quota','error','failed','blocked'].includes(s) ? 3 : s === 'working' ? 2 : ['permission', 'waiting'].includes(s) ? 1 : 0
  for (const w of raw.schede ?? []) {
    if (w.isArchived || w.repo === 'Bots' || (w._server && !raw.server?.some(s => s.via === w._server && s.letto && s.ok))) continue
    const server = w._server || ''
    const repo = safeTitle(w.repo)
    const repoId = text(w.repoId)
    const projectId = repoId || text(w.worktreeId)
    if (!repo || !projectId) continue
    const projectKey = JSON.stringify([server, w.hostId || 'local', repoId ? 'repo' : 'workspace', projectId])
    const members = bots.filter(b => !b.inPausa && !b.server?.vecchio && (b.server ? b.server.via : '') === server)
    const pin = !server && pins.find(p => p.repoId === w.repoId && p.target.workspace === w.worktreeId)
    const workspaceOwners = members.filter(b => w.worktreeId && raw.perBot[b.id]?.lavori?.workspaces?.some((s: Raw) => s.id === w.worktreeId))
    const byBotField = w.botId
      ? members.find(b => b.id === w.botId)
      : w.bot
      ? members.find(b => b.id === w.bot || b.nome === w.bot)
      : undefined
    const member = pin ? members.find(b => b.id === pin.owner) : (byBotField ?? (workspaceOwners.length ? one(workspaceOwners) : undefined))
    const groupHint = !member && !w.botId && !w.bot && !workspaceOwners.length ? groupFor(raw, w, members) : ''
    const agents: Raw[] = w.agents ?? []
    let bestState = 'idle'
    let started: number | null = null
    let updated = stamp(w.lastActivityAt)
    for (const g of agents) {
      const st = agentStatus(g).state
      const u = stamp(g.updatedAt) || stamp(g.stateStartedAt)
      if (u > updated) updated = u
      if (live.has(st) && stateRank(st) > stateRank(bestState)) {
        bestState = st
        started = stamp(g.stateStartedAt) || null
      }
    }
    const workspace = text(w.worktreeId) || text(w.path)
    const dedupKey = projectKey + '\n' + (member?.id ?? groupHint ?? '')
    const next: MatrixTask = {
      ...(groupHint ? { groupHint } : {}),
      started,
      executor: '',
      senderId: '',
      projectKey,
      key: JSON.stringify(['catalog', server, home ? workspace.split(home).join('~') : workspace, member?.id ?? '']),
      project: repo,
      owner: member?.id ?? '',
      sender: '',
      state: bestState,
      updated,
      action: safeTitle(w.displayName) || repo,
      reason: '',
      target: w.worktreeId && w.path ? { workspace: w.worktreeId, percorso: w.path, terminale: null, ...(server ? { server } : {}) } : null
    }
    const prev = entries.get(dedupKey)
    if (!prev || stateRank(next.state) > stateRank(prev.state) || (stateRank(next.state) === stateRank(prev.state) && next.updated > prev.updated)) {
      entries.set(dedupKey, next)
    }
  }
  return [...entries.values()].sort((a, b) => stateRank(b.state) - stateRank(a.state) || b.updated - a.updated || a.project.localeCompare(b.project))
}

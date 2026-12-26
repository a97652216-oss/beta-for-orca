// Adapt the live projection for the original diagram, pips and detail tables.
const state = { working:'al lavoro', permission:'aspetta te', blocked:'aspetta te', waiting:'aspetta te', quota:'errore', error:'errore', failed:'errore' }
const pip = { 'al lavoro':'lavoro', 'aspetta te':'aspetta', errore:'errore' }
export function threads(tasks) {
  return tasks.map(t => ({
    nome: t.project, stato: state[t.state], da: t.started || null, apri: t.target,
    action: t.action === '未提供任务标题' ? '' : t.action, reason: t.reason, updated: t.updated, sender: t.sender, senderId: t.senderId,
    key: t.key, agent: t.executor, pr: t.pr || null
  }))
}

export function roster(q) {
  if (!q.fonti.cli.ok || q.fonti.cli.parziale) return []
  const bots = q.bot.filter(b => b.id && !b.inPausa && !b.soloMotore && !b.server?.vecchio)
  return bots.map(b => {
    const work = threads((q.matrix || []).filter(t => t.owner === b.id))
    const pins = (q.pins || []).filter(p => p.owner === b.id)
    const projects = pins.map(p => {
      const active = work.filter(w => !w.apri?.server && w.apri?.workspace === p.target.workspace)
      const first = active[0]
      return { pinned:true, nome:p.project, label:p.label, apri:p.target,
        stato:first?.stato || 'fermo', da:first?.da, updated:first?.updated,
        action:active.map(w => [w.action,w.reason].filter(Boolean).join(' · ')).filter(Boolean).join('\n') }
    })
    const graph = [...projects, ...work.filter(w => w.apri?.server || !pins.some(p => p.target.workspace === w.apri?.workspace))]
    const same = bots.filter(x => x.nome === b.nome).length > 1
    const figli = work.map(w => ({
      chiave: w.key, nome: [w.nome, w.action, w.reason].filter(Boolean).join(' · '),
      tipo: 'worker', stato: pip[w.stato], da: w.da, apri: w.apri, agente: w.agent
    }))
    return { ...b, nome: same ? b.nome + ' · ' + b.id.slice(-5) : b.nome, sessione: same ? null : b.sessione, work, graph,
      item: b.item.filter(i => i.stato === 'in_progress' && !/[\/\\]|先读|AGENTS\.md|^你是|^You are/i.test(i.titolo)), chat: [],
      figli: [...figli, ...(b.figli || []).filter(x => x.tipo === 'sub' && !same)]
    }
  })
}

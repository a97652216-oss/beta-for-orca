import {t as ui, english, taskTitle, taskReason} from './locale.js'
import {arrange,identity,clean} from './layout.js'
// Presentation only. The worker resolves dispatch provenance from active jobs.
const states = { working:'运行中', permission:'待授权', waiting:'待输入', blocked:'受阻', error:'出错', failed:'失败' }
export function tone(rows,decision=false) {
  if (rows.some(t=>t.state==='working')) return 'running'
  if (rows.some(t=>['error','failed','blocked'].includes(t.state))) return 'fault'
  if (decision || rows.some(t=>['waiting','permission'].includes(t.state))) return 'waiting'
  return 'idle'
}
export function organization(q, people, rows, now, view, {e,ritratto,suaDi,durata,boss}) {
  const lookup = id => people.find(p => p.id === id)
  const selected=view.node, layout=clean(view.layout)
  const {lead,owners,mode}=arrange(q,people,rows,layout)
  const direct = t => (!t.senderId && t.sender === 'Boss') || (lookup(t.senderId) && t.senderId !== t.owner)
  const source = t => lookup(t.senderId)?.nome || (!t.senderId && t.sender === 'Boss' ? 'Boss' : ui('来源未知'))
  const elapsed = t => t.started > 0 && t.started <= now ? durata((now-t.started)/1000) : ui('时长未知')
  const facts = new Map()
  const idOf = b => 'person-' + b.id
  function node(id, cls, label, content, related, extra='') {
    facts.set(id,{label,related})
    return `<button type="button" class="unit ${cls}" data-node="${e(id)}" data-k="${e(id)}" aria-controls="node-detail" ${extra}>${content}</button>`
  }
  const top = node('boss','boss',ui('Boss · 直派'),`<img alt="" src="${e(view.portrait||boss)}"><strong>Boss</strong>`, rows.filter(t => !t.senderId && t.sender === 'Boss'))
  function person(b) {
    const related = rows.filter(t => t.owner === b.id || t.senderId === b.id)
    const live = related.filter(t => t.state === 'working')
    const role = ui(b === lead ? '统筹' : '负责人')
    const decision=view.data?.pending.some(r=>r.bot===b.id)
    const state=tone(related,decision)
    const status = live.length ? (live.length===1?ui('运行中'):ui('运行')+' '+live.length) : state==='fault'?ui('出错'):state==='waiting'?ui(decision?'需确认':'待处理') : q.matrixPartial || q.board?.partial ? ui('未读全') : ui('待命')
    const short=b===lead ? b.nome : b.nome.split(/\s*·\s*/)[0] || b.nome
    const sub=(b===lead?ui('统筹')+' · ':'')+status
    const image = ritratto({nome:b.nome,bot:true,foto:b.foto,sua:suaDi(b),emoji:b.emoji})
    return node(idOf(b),(b === lead ? 'lead' : 'owner')+(live.length ? ' live' : ''),b.nome+' · '+role,
      image+`<span><strong>${e(short)}</strong><small>${sub}</small></span>`,related,`data-tone="${state}" aria-label="${e(b.nome+' · '+role+' · '+status)}" data-full="${e(b.nome)}" data-person="${e(identity(b))}"`)
  }
  const bridge = lead ? person(lead) : node('lead','lead',ui('统筹')+' · '+mode,`<strong>${ui('统筹')}</strong><small>${mode} ›</small>`,[])
  const visible=owners.length>7?owners.slice(0,6):owners
  const extra=owners.slice(visible.length)
  const cards=visible.map(person)
  const overflow=extra.length?node('others','group',extra.map(b=>b.nome).join('、'),
    `<strong>+${extra.length}</strong><small>${ui('负责人')}</small>`,rows.filter(t=>extra.some(b=>b.id===t.owner || b.id===t.senderId))):''
  const rank=cards.join('')+overflow
  const reserve=extra.map(b=>`<span hidden data-reserve data-node="${e(idOf(b))}" data-person="${e(identity(b))}" data-full="${e(b.nome)}"></span>`).join('')
  const position=id=>owners.findIndex(b=>b.id===id)
  // Keep separate jobs while they fit. For large lists aggregate by actual
  // owner. The expanded list still contains every individual source and task.
  const groupOf=b=>!b?'unknown':extra.includes(b)?'others':idOf(b)
  const groups=new Map()
  for (const t of [...rows].sort((a,b)=>position(a.owner)-position(b.owner))) {
    const key=rows.length>7?'group-'+groupOf(lookup(t.owner)):'task-'+t.key
    if (!groups.has(key)) groups.set(key,[])
    groups.get(key).push(t)
  }
  const projectName=t=>t.project==='机器人对话'?ui(t.project):t.project||taskTitle(t.action)||ui('进程')
  const clock=t=>!(t.started>0&&t.started<=now)?'—':elapsed(t).replace('分钟','分').replace('小时','时').replace(/\s/g,'')
  const indexRows=[]
  const jobs=[...groups].map(([key,list],i)=>{
    const t=list[0], owner=lookup(t.owner), id=groupOf(owner)
    const senders=new Map()
    for (const row of list.filter(direct)) {
      const sender=row.senderId?groupOf(lookup(row.senderId)):'boss'
      if(sender!==id) senders.set(sender,senders.get(sender)||row.state==='working')
    }
    const from=senders.keys().next().value || ''
    const name=list.length>1?(id==='others'?ui('其他负责人'):owner?.nome||ui('归属未知'))+' · '+list.length+(english()?' tasks':' 项'):t.action && t.action!=='未提供任务标题'?taskTitle(t.action):t.project
    const project=list.length>1?name:projectName(t)
    const short=Array.from(project.replace(/^\d+[-. ]+\d*\s*/,'')||project).slice(0,2).join('')
    for(const job of list) indexRows.push(`<div data-tone="${tone([job])}"><span>#${i+1}</span><b>${e(projectName(job))}</b><span>${e(ui(states[job.state]))} · ${clock(job)}</span></div>`)
    const active=list.some(row=>row.state==='working')
    const run=list.some(row=>row.state==='working'&&!direct(row))
    const description=list.length>1?list.length+(english()?' tasks · ':' 项 · ')+list.filter(r=>r.state==='working').length+(english()?' running':' 运行'):
      active?(from?(english()?'Dir ':'直派'):'<span class="running">'+(english()?'Run ':'运行')+'</span>')+elapsed(t).replace('分钟','分').replace('小时','时').replace(/\s/g,''):e(ui(states[t.state])||ui('未知'))
    return node(key,'process'+(active?' live':'')+(from?' direct':''),'#'+(i+1)+' · '+(list.length>1?name:t.project||ui('进程')),
      `<strong>${e(project)}</strong><small>${description}</small>`,list,
      `data-tone="${tone(list)}" data-project="${e(project)}" data-short="${e(short)}" data-age="${list.length>1?"×"+list.length:clock(t)}" title="${e(name)}" aria-label="${e([name,owner?.nome,list.length===1?ui(states[t.state]):'',list.length===1?elapsed(t):''].filter(Boolean).join(' · '))}" data-phase="${active?(from?(english()?'Dir':'直派'):ui('运行')):e(({waiting:ui('等待'),permission:ui('授权')})[t.state]||ui(states[t.state])||ui('未知'))}" data-number="${i+1}" data-size="${list.length}" data-owner="${id==='unknown'?'':e(id)}" data-from="${e(from)}" data-senders="${e(JSON.stringify([...senders]))}" data-run="${run}"`)
  }).join('')
  const current = facts.has(selected) ? selected : lead ? idOf(lead) : groups.keys().next().value || 'lead'
  const {label,related} = facts.get(current)
  const detail = related.map(t => {
    const who = lookup(t.owner)?.nome || ui('归属未知')
    const target = [who,t.executor,projectName(t)].filter(Boolean).join(' · ')
    return `<div class="trace" data-tone="${tone([t])}"><small>${e(source(t))} → ${e(target)}</small><strong>${e(taskTitle(t.action))}</strong><span>${e(ui(states[t.state]))} · ${elapsed(t)}${t.reason?' · '+e(taskReason(t.reason)):''}</span></div>`
  }).join('') || (current==='lead' ? ui('点击选择统筹，或拖动一位负责人到这里。') : ui('暂无关联的在做进程'))
  return `<div class="chart-title"><strong>${ui('组织与进程')}</strong><button id="layout-open">${lead?ui('调整布局'):ui('选择统筹')} ›</button></div>
    <small class="mode-label">${mode} · ${owners.length} ${english()?'owners':'位负责人'} · ${rows.length} ${english()?'jobs':'个进程'}</small>
    <div class="map-scroll" role="region" aria-label="${ui('组织图')}">
    <div class="org" data-style="${layout.effect}" data-current="${e(current)}">${reserve}
      <div class="radar" aria-hidden="true"></div><svg class="wires" aria-hidden="true"></svg>${top}${bridge}
      ${rank?'<div class="rank">'+rank+'</div>':''}
      ${jobs?'<div class="rank jobs">'+jobs+'</div>':'<small>'+ui('暂无已读取的进程')+'</small>'}
    </div></div>
    <div class="wire-key"><span>${ui('直派')}</span><span>${ui('执行')}</span><span>${ui('归属')}</span></div>
    <div class="project-index">${indexRows.join('')}</div>
    <section id="node-detail"><b>${e(label)}</b>${detail}</section>`
}

let observer
export function wireGraph(root) {
  observer?.disconnect()
  const chart = root.querySelector('.org')
  if (!chart) return
  const pan=chart.parentElement
  let drawn=''
  const nodes = [...chart.querySelectorAll('.unit')]
  for (const node of nodes) node.setAttribute('aria-pressed',String(node.dataset.node===chart.dataset.current))
  const svg = chart.querySelector('.wires')
  if(!svg) return
  const draw = () => {
    if (!chart.isConnected || !chart.clientWidth) return
    const available=chart.clientWidth-2*parseFloat(getComputedStyle(chart).paddingLeft)
    for (const rank of chart.querySelectorAll('.rank')) {
      const count=rank.children.length
      const dims=tier(available,count,window.innerWidth)
      const signature=dims.join(',')
      if(rank.dataset.tier!==signature){
        rank.dataset.tier=signature
        rank.classList.toggle('compact',dims[0]<50)
        rank.classList.toggle('tiny',dims[0]<30)
        rank.classList.toggle('micro',dims[0]<25)
        rank.classList.toggle('short',dims[0]<60)
        ;['cw','ch','ph','face','type','minor','space','between'].forEach((key,index)=>rank.style.setProperty('--'+key,dims[index]+'px'))
      }
    }
    const jobs=nodes.filter(n=>n.classList.contains('process'))
    for (const el of jobs) {
      const name=el.querySelector('strong')
      const clipped=name.scrollWidth>name.clientWidth+0.5
      const repeated=jobs.some(other=>other!==el && (other.title===el.title || other.dataset.project===el.dataset.project))
      el.classList.toggle('numbered',clipped||repeated)
    }
    const base=svg.getBoundingClientRect(), z=base.width/chart.clientWidth
    const box = n => {
      const rect=n.getBoundingClientRect(),x=(rect.x-base.x)/z,y=(rect.y-base.y)/z,w=rect.width/z,h=rect.height/z
      return {x:x+w/2,top:y,left:x,right:x+w,bottom:y+h,mid:y+h/2}
    }
    const points = new Map(nodes.map(n=>[n.dataset.node,box(n)]))
    const lead = points.get(chart.querySelector('.lead').dataset.node)
    const paths = new Set()
    function link(a,b,kind,side=false) {
      if (!a || !b) return
      // Use the clear lanes above/below every row. No segment crosses a card.
      const lane = kind==='direct'?5:chart.clientWidth-5
      const last = b.top-(kind==='direct'?9:16)
      const d = side && a.left > 22 && a.mid < lead.bottom
        ? `M${a.left} ${a.mid} H${lane} V${last} H${b.x} V${b.top}`
        : b.top-a.bottom>52 || side
        ? `M${a.x} ${a.bottom} V${a.bottom+9} H${lane} V${last} H${b.x} V${b.top}`
        : `M${a.x} ${a.bottom} V${last} H${b.x} V${b.top}`
      if (!d) return
      paths.add(`<path d="${d}" class="${kind}"/>`+(!['run','direct'].includes(kind)?'':`<path d="${d}" pathLength="100" class="${kind} beam"/>`))
    }
    const quiet=n=>['fault','waiting'].includes(n.dataset.tone)?n.dataset.tone:'static'
    const live = nodes.some(n=>n.dataset.run==='true' && points.has(n.dataset.owner))
    link(points.get('boss'),lead,live?'run':'static')
    for (const n of nodes.filter(n=>n.matches('.owner,.group'))) {
      const working=nodes.some(t=>t.dataset.owner===n.dataset.node && t.dataset.run==='true')
      link(lead,points.get(n.dataset.node),working?'run':quiet(n))
    }
    for (const n of nodes.filter(n=>n.matches('.process'))) {
      const {owner,senders,run}=n.dataset
      link(points.get(owner),box(n),run==='true'?'run':quiet(n))
      for (const [source,active] of JSON.parse(senders)) link(points.get(source),box(n),active?'direct':quiet(n),true)
    }
    const markup=[...paths].join('')
    if (drawn!==markup) { svg.innerHTML=markup; drawn=markup }
  }
  draw()
  observer = new ResizeObserver(()=>requestAnimationFrame(draw))
  observer.observe(chart)
  observer.observe(pan)
  for (const n of nodes) observer.observe(n)
}

// Fixed size steps. Each rank has its own count and measured space after zoom.
const tiers=[
  [154,132,96,54,17,14,24,8],[126,108,78,44,15,13,16,6],
  [104,92,72,36,14,12,10,5],[96,84,66,32,13,11,9,3],
  [84,78,62,30,13,11,7,3],[76,76,62,28,12,11,6,3],
  [66,72,60,26,12,11,5,3],[60,68,56,24,12,11,4,2],
  [50,66,56,22,11,10.5,4,2],[42,56,42,22,11,11,4,2],
  [36,52,38,21,11,11,4,2],[31,50,36,20,11,11,4,2],
  [27,40,32,18,11,11,3,2],[23,36,30,16,11,11,3,1]
]
export function tier(space,count,width) {
  const cap=width>=755?154:width>=570?126:width>=455?104:width>=365?96:width>=294?84:66
  return tiers.find(([w,,,,,,gap])=>w<=cap && count*w+(count-1)*gap<=space) ||
    [Math.max(1,Math.floor((space-(count-1)*2)/count)),30,28,14,11,11,2,1]
}
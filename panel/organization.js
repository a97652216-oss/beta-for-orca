import {t as ui, english, taskTitle, taskReason} from './locale.js'
import {arrange,identity,clean} from './layout.js'
// Presentation only. The worker resolves dispatch provenance from active jobs.
const states = { stale:'待同步', working:'运行中', permission:'待授权', waiting:'待输入', blocked:'受阻', error:'出错', failed:'失败' }
export function tone(rows,decision=false) {
  if (rows.some(t=>t.state==='working')) return 'running'
  if (rows.some(t=>['error','failed','blocked'].includes(t.state))) return 'fault'
  if (decision || rows.some(t=>['waiting','permission'].includes(t.state))) return 'waiting'
  return 'idle'
}
export function shortProject(name) {
  return name.trim().replace(/^\d{2}[-–—]\d{2}(?:\s*[·:：、_-]\s*|\s+|(?=\p{L}))/u,'').trim() || name.trim()
}

// Chat sessions have no project key. Equal labels do not imply equal identity.
export function projectGroups(rows) {
  const groups=new Map()
  for(const row of rows) {
    if(!row.projectKey || !row.project?.trim()) continue
    if(!groups.has(row.projectKey)) groups.set(row.projectKey,[])
    groups.get(row.projectKey).push(row)
  }
  return groups
}

export function organization(q, people, rows, now, view, {e,ritratto,suaDi,durata,boss}) {
  const lookup = id => people.find(p => p.id === id)
  const selected=view.node, layout=clean(view.layout)
  const sessions=new Set((q.board?.sessions||[]).map(t=>t.key))
  const fresh=!q.matrixPartial
  const unlinked=rows.filter(t=>t.projectKey && !lookup(t.owner) && !lookup(t.groupHint) && !lookup(t.senderId) && t.sender!=='Boss')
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
    const linked=rows.filter(t=>t.projectKey && !t.owner && t.groupHint===b.id)
    const live = related.filter(t => t.state === 'working')
    const role = ui(b === lead ? '统筹' : '负责人')
    const decision=view.data?.pending.some(r=>r.bot===b.id)
    const branch=linked.some(t=>t.state==='working')
    const state=tone([...related,...linked],decision)
    const status = branch && !live.length ? (english()?'Project live':'项目运行') : live.length ? (live.length===1?ui('运行中'):ui('运行')+' '+live.length) : state==='fault'?ui('出错'):state==='waiting'?ui(decision?'需确认':'待处理') : q.matrixPartial || q.board?.partial ? ui('未读全') : ui('待命')
    const short=b===lead ? b.nome : b.nome.split(/\s*·\s*/)[0] || b.nome
    const sub=(b===lead?ui('统筹')+' · ':'')+status
    const image = ritratto({nome:b.nome,bot:true,foto:b.foto,sua:suaDi(b),emoji:b.emoji})
    return node(idOf(b),(b === lead ? 'lead' : 'owner')+(state==='running' ? ' live' : ''),b.nome+' · '+role,
      image+`<span><strong>${e(short)}</strong><small>${sub}</small></span>`,[...new Set([...related,...linked,...(b===lead?unlinked:[])])],`data-review="${Boolean(decision)}" data-tone="${state}" aria-label="${e(b.nome+' · '+role+' · '+status+(decision && state==='running'?' · '+ui('需确认'):''))}" data-full="${e(b.nome)}" data-person="${e(identity(b))}"`)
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
  const groupOf=b=>!b?'':extra.includes(b)?'others':idOf(b)
  const groups=projectGroups([...(q.matrix || []),...(q.staleProjects || [])].sort((a,b)=>position(a.owner)-position(b.owner)))
  const clock=t=>!(t.started>0&&t.started<=now)?'—':elapsed(t).replace('分钟','分').replace('小时','时').replace(/\s/g,'')
  const indexRows=[]
  const jobs=[...groups].map(([projectKey,list])=>{
    const key='project-'+projectKey
    const project=shortProject(list[0].project)
    const ownersById=new Map(),senders=new Map()
    for (const row of list) {
      const owner=groupOf(lookup(row.owner))
      const working=fresh && row.state==='working'
      const group=groupOf(lookup(row.groupHint))
      if(!owner && group) ownersById.set(group,Boolean(ownersById.get(group)) || working)
      if(owner) ownersById.set(owner,Boolean(ownersById.get(owner)) || working)
      if(direct(row)) {
        const sender=row.senderId?groupOf(lookup(row.senderId)):'boss'
        if(sender!==owner) senders.set(sender,senders.get(sender)||working)
      }
      indexRows.push(`<button type="button" data-node="${e(key)}" data-tone="${tone([row])}" title="${e(row.action)}"><b>${e(project)}</b><span>${e(ui(states[row.state]))} · ${clock(row)}</span></button>`)
    }
    const main=list.find(t=>t.state==='working')||list.find(t=>tone([t])==='fault')||list[0]
    const active=main.state==='working'
    const status=ui(states[main.state])||ui('未知')
    const age=list.length>1?list.filter(row=>row.state===main.state).length+'/'+list.length:clock(main)
    const description=active?(english()?'Run':'运行'):status
    const label=[project,...list.map(t=>[lookup(t.owner)?.nome,t.action,ui(states[t.state]),elapsed(t)].filter(Boolean).join(' · '))].join(' — ')
    return node(key,'process'+(active?' live':'')+(senders.size?' direct':''),project,
      `<strong>${e(project)}</strong><small><span class="running">${e(description)} </span>${age}</small>`,list,
      `data-tone="${tone(list)}" data-project="${e(project)}" data-short="${e(Array.from(project).slice(0,2).join(''))}" data-age="${age}" title="${e(label)}" aria-label="${e(label)}" data-size="${list.length}" data-owners="${e(JSON.stringify([...ownersById]))}" data-senders="${e(JSON.stringify([...senders]))}"`)
  }).join('')
  const current = facts.has(selected) ? selected : lead ? idOf(lead) : groups.size ? 'project-'+groups.keys().next().value : 'lead'
  const {label,related} = facts.get(current)
  const detail = [...related].sort((a,b)=>Number(sessions.has(b.key))-Number(sessions.has(a.key)) || b.started-a.started).map(t => {
    if(sessions.has(t.key)) {
      const chat=t.action==='Home'?(english()?'Home':'主聊天'):taskTitle(t.action)
      return `<div class="trace chat-trace" data-tone="${tone([t])}"><small>${english()?'Chat':'会话'} · ${e(ui(states[t.state]))} · ${e(elapsed(t))}</small><strong>${e(chat)}</strong></div>`
    }
    const group=lookup(t.groupHint)
    const who = lookup(t.owner)?.nome || (group ? (english()?'Group: ':'项目分组 · ')+group.nome : ui('归属未知'))
    const target = [who,t.executor,shortProject(t.project)].filter(Boolean).join(' · ')
    return `<div class="trace" data-tone="${tone([t])}"><small>${e(t.owner || direct(t) ? source(t)+' → '+target : target+' · '+(english()?'Assignment pending':'派工待同步'))}</small><strong>${e(taskTitle(t.action))}</strong><span>${e(ui(states[t.state]))} · ${elapsed(t)}${t.reason?' · '+e(taskReason(t.reason)):''}</span></div>`
  }).join('') || (current==='lead' ? ui('点击选择统筹，或拖动一位负责人到这里。') : (english()?'No linked projects':'暂无关联项目'))
  return `<div class="chart-title"><strong>${ui('组织与进程')}</strong><button id="layout-open">${lead?ui('调整布局'):ui('选择统筹')} ›</button></div>
    ${q.matrixPartial ? `<small class="sync-note">${english()?'Partial data · waiting for refresh':'同步未完成 · 连线暂时静止'}</small>`:''}
    <small class="mode-label">${mode} · ${owners.length} ${english()?'owners':'位负责人'} · ${groups.size} ${english()?(groups.size===1?'project':'projects'):'个项目'}</small>
    ${sessions.size?`<small class="session-count">${english()?'Running chats':'运行会话'} · ${rows.filter(t=>sessions.has(t.key)&&t.state==='working').length}</small>`:''}
    <div class="map-scroll" role="region" aria-label="${ui('组织图')}">
    <div class="org" data-fresh="${fresh}" data-style="${layout.effect}" data-current="${e(current)}">${reserve}
      <div class="radar" aria-hidden="true"></div><svg class="wires" aria-hidden="true"></svg>${top}${bridge}
      ${rank?'<div class="rank">'+rank+'</div>':''}
      ${jobs?'<div class="rank jobs">'+jobs+'</div>':'<small class="empty-projects">'+(english()?'No projects to show':'暂无项目')+'</small>'}
    </div></div>
    <div class="wire-key"><span>${ui('直派')}</span><span>${ui('执行')}</span><span>${ui('归属')}</span></div>
    <div class="project-index">${indexRows.join('')}</div>
    ${unlinked.length?`<small class="sync-note">${english()?'Dotted line: assignment pending':'灰色点线 · 派工待同步'}</small>`:''}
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
      el.classList.toggle('show-index',clipped||repeated||Number(el.dataset.size)>1)
    }
    const base=svg.getBoundingClientRect(), z=base.width/chart.clientWidth
    const box = n => {
      const rect=n.getBoundingClientRect(),x=(rect.x-base.x)/z,y=(rect.y-base.y)/z,w=rect.width/z,h=rect.height/z
      return {x:x+w/2,top:y,left:x,right:x+w,bottom:y+h,mid:y+h/2}
    }
    const points = new Map(nodes.map(n=>[n.dataset.node,box(n)]))
    const lead = points.get(chart.querySelector('.lead').dataset.node)
    const paths = new Map()
    function link(a,b,kind,side=false) {
      if (!a || !b) return
      // Use the clear lanes above/below every row. No segment crosses a card.
      const lane = kind==='direct'?5:chart.clientWidth-5
      const last = b.top-(kind==='direct'?9:16)
      const d = side && a.left > 22 && a.mid < lead.bottom
        ? `M${lane<a.left?a.left:a.right} ${a.mid} H${lane} V${last} H${b.x} V${b.top}`
        : b.top-a.bottom>52 || side
        ? `M${a.x} ${a.bottom} V${a.bottom+9} H${lane} V${last} H${b.x} V${b.top}`
        : `M${a.x} ${a.bottom} V${last} H${b.x} V${b.top}`
      if (!d) return
      const powered=kind==='run' || kind==='direct'
      const rail=`<path d="${d}" class="${kind}"/>`
      if(paths.has(rail))return
      // A permanent rail plus a moving pulse. Pixel spacings stay constant even on short branches.
      const offset=Math.round(a.mid*3+a.x*0.4)
      const points=[]
      let x=0,y=0
      for(const [,op,v,w] of d.matchAll(/([MVH])([\d.-]+)(?: ([\d.-]+))?/g)){
        if(op==='M'){x=Number(v);y=Number(w)}else if(op==='V')y=Number(v);else x=Number(v)
        points.push(x+','+y)
      }
      const light=powered ? `<path d="${d}" class="${kind} beam" data-phase="${offset}"/><polyline class="pulse" points="${points.join(' ')}" data-phase="${offset}"/>` : ''
      paths.set(rail,light)
    }
    const quiet=n=>['fault','waiting'].includes(n.dataset.tone)?n.dataset.tone:'static'
    const links=jobs.map(n=>({n,owners:JSON.parse(n.dataset.owners),senders:JSON.parse(n.dataset.senders)}))
    const running=new Set(links.flatMap(l=>l.owners.filter(([,active])=>active).map(([id])=>id)))
    if(chart.dataset.fresh==='true') {
      for(const n of nodes.filter(n=>n.matches('.lead.live,.owner.live')))running.add(n.dataset.node)
    }
    link(points.get('boss'),lead,running.size?'run':'static')
    for (const n of nodes.filter(n=>n.matches('.owner,.group'))) {
      link(lead,points.get(n.dataset.node),running.has(n.dataset.node)?'run':quiet(n))
    }
    for (const {n,owners,senders} of links) {
      const target=box(n)
      // Every project has a structural line, even with no known assignment.
      if(![...owners,...senders].some(([id])=>points.has(id))) link(lead,target,'unassigned',true)
      for (const [id,active] of owners) link(points.get(id),target,active?'run':quiet(n))
      for (const [id,active] of senders) link(points.get(id),target,active?'direct':quiet(n),true)
    }
    // Render structural paths first so an idle branch cannot paint over the live trunk.
    const markup=[...paths.keys()].sort((a,b)=>Number(/class="(run|direct)/.test(a))-Number(/class="(run|direct)/.test(b))).join('')+[...paths.values()].join('')
    if (drawn!==markup) {
      svg.innerHTML=markup; drawn=markup
      const time=performance.now()
      for(const el of svg.querySelectorAll('[data-phase]'))el.style.animationDelay=-(time+Number(el.dataset.phase))+'ms'
    }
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
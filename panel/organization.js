import {radialRoute} from './route.js'
import {arrange,identity,clean} from './layout.js'
// Presentation only. The worker resolves dispatch provenance from active jobs.
const states = { working:'运行中', permission:'待授权', waiting:'待输入', blocked:'受阻', error:'出错', failed:'失败' }
export function organization(q, people, rows, now, view, {e,ritratto,suaDi,durata,boss}) {
  const lookup = id => people.find(p => p.id === id)
  const selected=view.node, layout=clean(view.layout)
  const {lead,owners,mode}=arrange(q,people,rows,layout)
  const direct = t => (!t.senderId && t.sender === 'Boss') || (lookup(t.senderId) && t.senderId !== t.owner)
  const source = t => lookup(t.senderId)?.nome || (!t.senderId && t.sender === 'Boss' ? 'Boss' : '来源未知')
  const elapsed = t => t.started > 0 && t.started <= now ? durata((now-t.started)/1000) : '时长未知'
  const facts = new Map()
  const idOf = b => 'person-' + b.id
  function node(id, cls, label, content, related, extra='') {
    facts.set(id,{label,related})
    return `<button type="button" class="unit ${cls}" data-node="${e(id)}" data-k="${e(id)}" aria-controls="node-detail" ${extra}>${content}</button>`
  }
  const top = node('boss','boss','Boss · 直派',`<img alt="" src="${e(boss)}"><strong>Boss</strong>`, rows.filter(t => !t.senderId && t.sender === 'Boss'))
  function person(b) {
    const related = rows.filter(t => t.owner === b.id || t.senderId === b.id)
    const live = related.filter(t => t.state === 'working')
    const role = b === lead ? '统筹' : '负责人'
    const status = live.length ? (live.length===1?'运行中':'运行 '+live.length) : related.length ? '待处理' : q.matrixPartial || q.board?.partial ? '未读全' : '待命'
    const short=b===lead && !layout.radial ? b.nome : b.nome.split(/\s*·\s*/)[0] || b.nome
    const sub=layout.radial && b===lead ? '统筹'+(live.length?' · '+live.length:'') : (b===lead?'统筹 · ':'')+status
    const image = ritratto({nome:b.nome,bot:true,foto:b.foto,sua:suaDi(b),emoji:b.emoji})
    return node(idOf(b),(b === lead ? 'lead' : 'owner')+(live.length ? ' live' : ''),b.nome+' · '+role,
      image+`<span><strong>${e(short)}</strong><small>${sub}</small></span>`,related,`aria-label="${e(b.nome+' · '+role+' · '+status)}" data-person="${e(identity(b))}"`)
  }
  const bridge = lead ? person(lead) : node('lead','lead','统筹 · '+mode,`<strong>统筹</strong><small>${mode} ›</small>`,[])
  const cards=owners.map(person),rank=cards.join('')
  const menu=[['','统筹'],['boss','Boss'],...owners.map(b=>[identity(b),b.nome])]
  const index=menu.findIndex(([key])=>key===layout.center)
  const orbit=[bridge,top,...cards]
  if(index>0) [orbit[0],orbit[index]]=[orbit[index],orbit[0]]
  const options=menu.map(([key,label],i)=>`<option value="${e(key)}"${i===index?' selected':''}>${e(label)}</option>`).join('')
  const total=Math.min(5,orbit.length-1)
  const circle=orbit.slice(0,6).map((html,i)=>{
    const angle=2*Math.PI*(i-1)/total
    return html.replace('<button ',`<button style="left:${i?50+36*Math.sin(angle):50}%;top:${i?50-36*Math.cos(angle):50}%" `)
  }).join('')
  const position=id=>owners.findIndex(b=>b.id===id)
  const jobs = [...rows].sort((a,b)=>position(a.owner)-position(b.owner)).map(t => {
    const owner = lookup(t.owner)
    const from = direct(t) ? (t.senderId ? idOf(lookup(t.senderId)) : 'boss') : ''
    const name = t.action && t.action !== '未提供任务标题' ? t.action : t.project
    const active = t.state === 'working'
    return node('task-'+t.key,'process'+(active?' live':'')+(from?' direct':''),t.project || '进程',
      `<strong>${e(name)}</strong><small>${active ? (from?'直派':'<span class="running">运行</span>')+elapsed(t).replace('分钟','分').replace('小时','时').replace(/\s/g,'') : e(states[t.state]||'未知')}</small>`,[t],
      `data-owner="${e(owner ? idOf(owner) : '')}" data-from="${e(from)}"`)
  }).join('')
  const current = facts.has(selected) ? selected : lead ? idOf(lead) : rows.length ? 'task-'+rows[0].key : 'lead'
  const {label,related} = facts.get(current)
  const detail = related.map(t => {
    const who = lookup(t.owner)?.nome || '归属未知'
    const target = [who,t.executor,t.project].filter(Boolean).join(' · ')
    return `<div class="trace"><small>${e(source(t))} → ${e(target)}</small><strong>${e(t.action)}</strong><span>${e(states[t.state])} · ${elapsed(t)}${t.reason?' · '+e(t.reason):''}</span></div>`
  }).join('') || (current==='lead' ? '点击选择统筹，或拖动一位负责人到这里。' : '暂无关联的在做进程')
  return `<div class="chart-title"><strong>组织与进程</strong><button id="layout-open">${lead?'调整布局':'选择统筹'} ›</button></div>
    <div class="angles"><button data-angle="tree" aria-pressed="${!layout.radial}">层级</button><button data-angle="radial" aria-pressed="${layout.radial}">放射</button>
    ${layout.radial?`<label>中心<select id="center">${options}</select></label>`:`<small>${mode} · ${owners.length} 位负责人</small>`}</div>
    <div class="pan-tools" hidden><button type="button" data-pan="-1" aria-label="向左平移">←</button><span>左右平移查看全图</span><button type="button" data-pan="1" aria-label="向右平移">→</button></div>
    <div class="map-scroll" tabindex="0" role="region" aria-label="组织图，可左右滚动">
    <div class="org ${owners.length===4?'four':''}" data-current="${e(current)}">
      <svg class="wires" aria-hidden="true"></svg>${layout.radial?`<div class="orbit">${circle}</div>${orbit.length>6?'<div class="rank">'+orbit.slice(6).join('')+'</div>':''}`:`${top}${bridge}
      ${rank?'<div class="rank">'+rank+'</div>':''}`}
      ${jobs?'<div class="rank jobs">'+jobs+'</div>':'<small>暂无已读取的进程</small>'}
    </div></div>
    <div class="wire-key"><span>直派</span><span>执行</span><span>归属</span></div>
    <section id="node-detail"><b>${e(label)}</b>${detail}</section>`
}

let observer, lastOffset=0
export function wireGraph(root) {
  observer?.disconnect()
  const chart = root.querySelector('.org')
  if (!chart) return
  const pan=chart.parentElement, controls=root.querySelector('.pan-tools')
  let priorWidth=-1
  const updatePan=()=>{
    const range=Math.max(0,pan.scrollWidth-pan.clientWidth)
    controls.hidden=range<2
    if (priorWidth!==range) pan.scrollLeft=Math.max(0,Math.min(range,range/2+(priorWidth<0?lastOffset:0)))
    priorWidth=range
    lastOffset=range?pan.scrollLeft-range/2:0
    controls.firstElementChild.disabled=pan.scrollLeft<1
    controls.lastElementChild.disabled=pan.scrollLeft>=range-1
  }
  pan.onscroll=updatePan
  controls.onclick=ev=>{
    const step=Number(ev.target.dataset.pan)
    if (step) pan.scrollLeft+=step*pan.clientWidth*.72
  }
  const nodes = [...chart.querySelectorAll('.unit')]
  for (const node of nodes) node.setAttribute('aria-pressed',String(node.dataset.node===chart.dataset.current))
  const svg = chart.querySelector('.wires')
  const draw = () => {
    if (!chart.isConnected || !chart.clientWidth) return
    updatePan()
    const base=svg.getBoundingClientRect(), z=base.width/chart.clientWidth
    const box = n => {
      const rect=n.getBoundingClientRect(),x=(rect.x-base.x)/z,y=(rect.y-base.y)/z,w=rect.width/z,h=rect.height/z
      return {orbit:n.parentElement.classList.contains("orbit"),x:x+w/2,top:y,left:x,right:x+w,bottom:y+h,mid:y+h/2}
    }
    const points = new Map(nodes.map(n=>[n.dataset.node,box(n)]))
    const radial=!!chart.querySelector('.orbit')
    const ring=[...points.values()].filter(n=>n.orbit)
    const lead = points.get(chart.querySelector('.lead').dataset.node)
    const paths = new Set()
    function link(a,b,kind,side=false) {
      if (!a || !b) return
      // Use the clear lanes above/below every row. No segment crosses a card.
      const lane = kind==='direct'?5:chart.clientWidth-5
      const last = b.top-(kind==='direct'?9:16)
      const d = radial && a.orbit ? radialRoute(a,b,ring,chart.clientWidth,side)
        : side && a.left > 22 && a.mid < lead.bottom
        ? `M${a.left} ${a.mid} H${lane} V${last} H${b.x} V${b.top}`
        : b.top-a.bottom>52 || side
        ? `M${a.x} ${a.bottom} V${a.bottom+9} H${lane} V${last} H${b.x} V${b.top}`
        : `M${a.x} ${a.bottom} V${last} H${b.x} V${b.top}`
      if (!d) return
      paths.add(`<path d="${d}" class="${kind}"/>`+(kind==='static'?'':`<path d="${d}" pathLength="100" class="${kind} beam"/>`))
    }
    const live = nodes.some(n=>n.matches('.process.live:not(.direct)') && points.has(n.dataset.owner))
    link(points.get('boss'),lead,live?'run':'static')
    for (const n of nodes.filter(n=>n.matches('.owner'))) {
      const working=nodes.some(t=>t.dataset.owner===n.dataset.node && t.matches('.live:not(.direct)'))
      link(lead,points.get(n.dataset.node),working?'run':'static')
    }
    for (const n of nodes.filter(n=>n.matches('.process'))) {
      const {owner,from}=n.dataset, active=n.matches('.live')
      link(points.get(owner),box(n),active&&!from?'run':'static')
      if (from) link(points.get(from),box(n),active?'direct':'static',true)
    }
    svg.innerHTML=[...paths].join('')
  }
  observer = new ResizeObserver(draw)
  observer.observe(chart)
  observer.observe(pan)
  for (const n of nodes) observer.observe(n)
}

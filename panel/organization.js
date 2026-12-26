import {t as ui, english, taskTitle, taskReason} from './locale.js'
import {arrange,identity,clean} from './layout.js'
// Presentation only. The worker resolves dispatch provenance from active jobs.
const states = { stale:'待同步', idle:'空闲', quota:'已限额', working:'运行中', permission:'待授权', waiting:'待输入', blocked:'受阻', error:'出错', failed:'失败' }
export function tone(rows,decision=false) {
  if (rows.some(t=>['quota','error','failed','blocked'].includes(t.state))) return 'fault'
  if (rows.some(t=>t.state==='working')) return 'running'
  if (decision || rows.some(t=>['waiting','permission'].includes(t.state))) return 'waiting'
  return 'idle'
}
// An old activity timestamp alone never establishes a failure.
export function attention(rows, now) {
  return rows.find(t=>t.state==='quota') || rows.find(t=>tone([t])==='fault') ||
    rows.find(t=>t.state==='working' && t.updated>0 && now-t.updated>=15*60_000 && !(t.started>t.updated))
}
export function warning(t) {
  return t.state==='working' ? ui('长时间未更新') : ui(states[t.state] || '未知')
}
export function elapsedLabel(start, now) {
  if (!(start > 0 && start <= now)) return ui('时长未知')
  const seconds=Math.floor((now-start)/1000)
  const pad=n=>String(n).padStart(2,'0')
  return [Math.floor(seconds/3600),pad(Math.floor(seconds/60)%60),pad(seconds%60)].join(':')
}
export function ageTag(start, now) {
  const age = elapsedLabel(start, now)
  return start>0 && start<=now ? `<time class="age" data-age="${Number(start)}">${age}</time>` : age
}
export function shortProject(name) {
  return name.trim().replace(/^\d{2}[-–—]\d{2}(?:\s*[·:：、_-]\s*|\s+|(?=\p{L}))/u,'').trim() || name.trim()
}

const PRODUCT_LINES = [
  { id: '知核', name: '知核', desc: '知识沉淀、星链工作台与个人大脑', match: /知核|zhihe|meda|xunzi/i },
  { id: '造物', name: '造物', desc: 'AI 视频模板、配音与自动出片工作台', match: /造物|zaowu|koda/i },
  { id: '探求', name: '探求', desc: '极简专注、任务与日常记录 App', match: /探求|探球|tanqiu/i },
  { id: '映照', name: '映照', desc: '录屏、手写白板批注与剪辑', match: /映照|yingzhao|openscreen|录屏/i },
  { id: 'Beta Hub', name: 'Beta Hub / 插件', desc: '团队总览、桌面悬浮球与全能审稿台', match: /beta[\s_-]?hub|regia|orca.*插件|插件/i }
]

export function classifyProductLine(text) {
  const s = String(text || '')
  for (const p of PRODUCT_LINES) {
    if (p.match.test(s)) return p
  }
  return { id: '其他', name: '其他与历史工作区', desc: '工具、品牌、开源与待整理工作区' }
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

export function ownerRowMetrics(available, count) {
  const n = Math.max(1, Number(count) || 1)
  const space = Math.max(140, Number(available) || 224)
  const gap = space < 260 ? 2 : space < 350 ? 4 : space < 480 ? 6 : 8
  const cardWidth = Math.max(24, Math.floor((space - gap * (n - 1)) / n))
  const face = Math.max(18, Math.min(40, Math.round(cardWidth * 0.62)))
  const nameSize = cardWidth < 34 ? 9 : cardWidth < 44 ? 10 : cardWidth < 60 ? 11.5 : 12.5
  const subSize = cardWidth < 44 ? 8.5 : cardWidth < 60 ? 9.5 : 10.5
  const padX = cardWidth < 36 ? 1 : cardWidth < 48 ? 2 : 5
  const padY = cardWidth < 36 ? 5 : cardWidth < 48 ? 6 : 8
  const compactSub = cardWidth < 42
  return { cols: n, rows: 1, gap, cardWidth, face, nameSize, subSize, padX, padY, compactSub }
}

export const ownerGrid = ownerRowMetrics

export function mergedProjectRows(q) {
  const live = [...(q.matrix || []), ...(q.staleProjects || [])]
  const seen = new Set(live.map(t => t.projectKey).filter(Boolean))
  const extra = []
  for (const item of (q.catalog || [])) {
    if (!item.projectKey || seen.has(item.projectKey)) continue
    seen.add(item.projectKey)
    extra.push(item)
  }
  return [...live, ...extra]
}

export function isProjectReadFailed(q) {
  if (!q) return true
  if (q.fonti?.cli && q.fonti.cli.ok === false) return true
  return !Array.isArray(q.matrix) && !Array.isArray(q.catalog) && !Array.isArray(q.schede)
}

export function organization(q, people, rows, now, view, {e,ritratto,suaDi,durata,boss}) {
  const lookup = id => people.find(p => p.id === id)
  const selected=view.node, layout=clean(view.layout)
  const sessions=new Set((q.board?.sessions||[]).map(t=>t.key))
  const fresh=!q.matrixPartial
  const readFailed=isProjectReadFailed(q)
  const projectRows=mergedProjectRows(q)
  const allRows=[...rows, ...projectRows.filter(p => !rows.some(r => r.key === p.key))]
  const unlinked=projectRows.filter(t=>t.projectKey && !lookup(t.owner) && !lookup(t.groupHint) && !lookup(t.senderId) && t.sender!=='Boss')
  const {lead,owners,mode}=arrange(q,people,rows,layout)
  const facts = new Map()
  const idOf = b => 'person-' + b.id
  function node(id, cls, label, content, related, extra='') {
    facts.set(id,{label,related})
    return `<button type="button" class="unit ${cls}" data-node="${e(id)}" data-k="${e(id)}" aria-controls="node-detail" ${extra}>${content}</button>`
  }
  const bossSrc = view.portrait || boss
  const top = node(
    'boss',
    'boss',
    ui('Boss · 直派'),
    `<span class="boss-avatar" data-boss-avatar><img alt="" src="${e(bossSrc)}" onerror="this.parentElement.classList.add('is-broken')"><span class="boss-badge" aria-hidden="true">B</span></span><strong>Boss</strong>`,
    rows.filter(t => !t.senderId && t.sender === 'Boss')
  )
  const highlights = []
  function person(b) {
    const related = allRows.filter(t => t.owner === b.id || t.senderId === b.id)
    const linked=projectRows.filter(t=>t.projectKey && !t.owner && t.groupHint===b.id)
    // Dispatching a worker owned by another Bot does not transfer its limit.
    const assigned = [...related.filter(t=>!t.owner || t.owner===b.id),...linked]
    const live = assigned.filter(t => t.state === 'working')
    const role = ui(b === lead ? '统筹' : '负责人')
    const decision=view.data?.pending.some(r=>r.bot===b.id)
    const alert=attention(assigned,now)
    const state=tone(assigned,decision)
    const main=live.find(t=>!sessions.has(t.key)) || live[0] || alert || assigned.find(t=>tone([t])==='waiting')
    const status=state==='fault' ? warning(alert)+(live.length ? ' · '+ui('运行')+' '+live.length : '') : live.length ? (live.length===1?ui('运行中'):ui('运行')+' '+live.length) :
      state==='waiting' ? ui(decision?'需确认':'待处理') : q.matrixPartial || q.board?.partial ? ui('未读全') : ui('空闲')
    const short=b===lead ? b.nome : b.nome.split(/\s*·\s*/)[0] || b.nome
    const title=t=>t.action && t.action!=='未提供任务标题' ? taskTitle(t.action) : t.project || ui('未提供任务标题')
    const sub=(b===lead?ui('统筹')+' · ':'')+status
    const hint=[b.nome,role,status,main && title(main),main && elapsedLabel(main.started,now),decision && ui('需确认')].filter(Boolean).join(' · ')
    const activity=main ? `<span class="unit-task">${e(title(main))}</span>${ageTag(main.started,now)}` : ''
    if(alert) highlights.push(`<button class="unit-alert" data-node="${e(idOf(b))}" data-tone="${state==='fault'?'fault':'waiting'}"><b>${e(short)} · ${e(warning(alert))}</b><span>${e(title(alert))}</span>${ageTag(alert.started,now)}</button>`)
    if (b!==lead && live.length && main!==alert) highlights.push(`<button class="unit-alert narrow-task" data-node="${e(idOf(b))}" data-tone="running"><b>${e(short)}</b><span>${e(title(main))}</span>${ageTag(main.started,now)}</button>`)
    const image = ritratto({nome:b.nome,bot:true,foto:b.foto,sua:suaDi(b),emoji:b.emoji})
    return node(idOf(b),(b === lead ? 'lead' : 'owner')+(live.length ? ' live' : ''),b.nome+' · '+role,
      image+`<span><strong>${e(short)}</strong><small>${e(sub)}</small>${activity}</span>`,[...new Set([...related,...linked,...(b===lead?unlinked:[])])],`data-review="${Boolean(decision)}" data-tone="${state}" title="${e(hint)}" aria-label="${e(hint)}" data-full="${e(b.nome)}" data-person="${e(identity(b))}"`)
  }
  const bridge = lead ? person(lead) : node('lead','lead',ui('统筹')+' · '+mode,`<strong>${ui('统筹')}</strong><small>${mode} ›</small>`,[])
  const visible=owners.length>16?owners.slice(0,15):owners
  const extra=owners.slice(visible.length)
  const cards=visible.map(person)
  const overflow=extra.length?node('others','group',extra.map(b=>b.nome).join('、'),
    `<strong>+${extra.length}</strong><small>${ui('负责人')}</small>`,allRows.filter(t=>extra.some(b=>b.id===t.owner || b.id===t.senderId))):''
  const rank=cards.join('')+overflow
  const rowCount=visible.length+(extra.length?1:0)
  const reserve=extra.map(b=>`<span hidden data-reserve data-node="${e(idOf(b))}" data-person="${e(identity(b))}" data-full="${e(b.nome)}"></span>`).join('')
  const position=id=>owners.findIndex(b=>b.id===id)
  const groups=projectGroups([...projectRows].sort((a,b)=>position(a.owner)-position(b.owner)))
  const clock=t=>!(t.started>0&&t.started<=now)?'—':durata((now-t.started)/1000).replace('分钟','分').replace('小时','时').replace(/\s/g,'')

  // Unreviewed counts per product line (passed in from regia.js reviewState)
  const reviewCounts = view.reviewByGroup || {}

  // Build product-line buckets + keep collapsible #project-summary for 1.0.7 compatibility
  let activeProjects=0, alertProjects=0, idleProjects=0
  const groupedByOwner = new Map()
  const productBuckets = new Map()
  for (const pl of PRODUCT_LINES) {
    productBuckets.set(pl.id, { ...pl, workspaces: [], liveTasks: [], owners: new Set(), reviewCount: Number(reviewCounts[pl.id] || 0) })
  }
  productBuckets.set('其他', { id: '其他', name: '其他与历史工作区', desc: '工具、品牌、开源与待整理工作区', workspaces: [], liveTasks: [], owners: new Set(), reviewCount: Number(reviewCounts['其他'] || 0) })

  for (const [projectKey, list] of groups) {
    const key='project-'+projectKey
    const project=shortProject(list[0].project)
    facts.set(key,{label:project,related:list})
    const main=attention(list,now)||list.find(t=>t.state==='working')||list[0]
    const projectTone=tone(list)
    if (projectTone==='running') activeProjects++
    else if (projectTone==='fault' || projectTone==='waiting') alertProjects++
    else idleProjects++
    const ownerObj = lookup(main.owner) || lookup(main.groupHint)
    const ownerLabel = ownerObj ? (ownerObj.nome.split(/\s*·\s*/)[0] || ownerObj.nome) : ui('团队')
    const bucketKey = ownerObj?.id || '__unassigned__'
    if (!groupedByOwner.has(bucketKey)) groupedByOwner.set(bucketKey, { label: ownerLabel, items: [], live: 0 })
    const bucket = groupedByOwner.get(bucketKey)
    if (projectTone==='running') bucket.live++
    const statusText = attention([main],now) ? warning(main) : ui(states[main.state]||'未知')
    const timeText = main.state==='idle' ? '' : ' · '+clock(main)
    const itemBtn = `<button type="button" class="ps-item" data-node="${e(key)}" data-tone="${projectTone}" title="${e(project+' · '+statusText)}"><b>${e(project)}</b><span>${e(statusText)}${e(timeText)}</span></button>`
    bucket.items.push(itemBtn)

    const pl = classifyProductLine(project + ' ' + projectKey)
    const pb = productBuckets.get(pl.id) || productBuckets.get('其他')
    pb.workspaces.push({ key, project, tone: projectTone, statusText, timeText, btn: itemBtn })
    if (ownerObj) pb.owners.add(ownerLabel)
    for (const row of list) {
      if (row.state === 'working') pb.liveTasks.push(taskTitle(row.action) || project)
    }
  }

  const summaryPills = readFailed
    ? `<span class="ps-pill is-error">${ui('读取失败')}</span>`
    : groups.size === 0
    ? `<span class="ps-pill is-idle">${ui('暂无关联项目')}</span>`
    : [
        activeProjects ? `<span class="ps-pill is-live">${english()?`${activeProjects} live`:`运行 ${activeProjects}`}</span>` : '',
        alertProjects ? `<span class="ps-pill is-warn">${english()?`${alertProjects} wait`:`关注 ${alertProjects}`}</span>` : '',
        idleProjects ? `<span class="ps-pill is-idle">${english()?`${idleProjects} idle`:`待命 ${idleProjects}`}</span>` : ''
      ].filter(Boolean).join('')

  const drawerGroups = [...groupedByOwner.values()]
    .sort((a,b) => b.live - a.live || b.items.length - a.items.length)
    .map(g => `<div class="ps-group"><div class="ps-group-head"><span>${e(g.label)}</span><small>${g.items.length}</small></div><div class="ps-group-list">${g.items.join('')}</div></div>`)
    .join('')

  const drawerBody = readFailed
    ? `<small class="empty-projects is-error">${ui('项目读取失败，请检查 Orca CLI 后刷新')}</small>`
    : groups.size === 0
    ? `<small class="empty-projects">${ui('暂无关联项目')}</small>`
    : `<div class="ps-groups">${drawerGroups}</div>`

  const projectDrawer = `<details class="project-summary" id="project-summary">
    <summary class="project-summary-bar">
      <span class="ps-title"><strong>${english()?'Projects':'项目摘要'}</strong><small>${readFailed ? ui('项目读取失败') : `${groups.size} ${english()?(groups.size===1?'project':'projects'):'个项目'}`}</small></span>
      <span class="ps-pills">${summaryPills}</span>
    </summary>
    <div class="project-summary-body">${drawerBody}</div>
  </details>`

  // Render beginner-friendly Product Line cards (3 clean lines per card, zero machine jargon)
  const renderProductCard = (pb) => {
    const isLive = pb.liveTasks.length > 0
    const hasReview = pb.reviewCount > 0
    const issue = pb.workspaces.find(w => w.tone === 'fault')
    const statusCls = issue ? 'is-review' : isLive ? 'is-live' : hasReview ? 'is-review' : ''
    const statusLbl = issue ? issue.statusText : isLive ? `运行中 · ${pb.liveTasks.length}` : hasReview ? `待审 ${pb.reviewCount}` : '空闲'
    const ownerText = pb.owners.size ? [...pb.owners].slice(0, 2).join(' / ') : (lead ? lead.nome.split(/\s*·\s*/)[0] : '团队')
    const nowText = isLive ? `正在做：<b>${e(pb.liveTasks[0])}</b>` : issue ? e(issue.project) : (hasReview ? `有 <b>${pb.reviewCount}</b> 项成果等你审` : '暂无进行中')
    const reviewBtn = hasReview ? `<button type="button" class="pl-btn is-accent" data-open-review-group="${e(pb.id)}">去审图 (${pb.reviewCount})</button>` : ''
    const subDrawer = pb.workspaces.length
      ? `<details class="pl-sub"><summary>子工作区 (${pb.workspaces.length}) ▸</summary><div class="pl-sub-list">${pb.workspaces.map(w => w.btn).join('')}</div></details>`
      : ''
    return `<article class="pl-card ${statusCls}">
      <div class="pl-row-top">
        <span class="pl-name">${e(pb.name)}</span>
        <span class="pl-status ${statusCls}">${e(statusLbl)}</span>
        <span class="pl-owner">${e(ownerText)}</span>
      </div>
      <p class="pl-desc">${e(pb.desc)}</p>
      <div class="pl-foot">
        <span class="pl-now">${nowText}</span>
        <span class="pl-actions">${reviewBtn}</span>
      </div>
      ${subDrawer}
    </article>`
  }

  const coreBuckets = PRODUCT_LINES.map(p => productBuckets.get(p.id)).filter(pb => pb && (pb.workspaces.length || pb.reviewCount))
  const otherBucket = productBuckets.get('其他')
  const activeProductCards = [...coreBuckets,otherBucket].filter(pb => pb.liveTasks.length || pb.reviewCount || pb.workspaces.some(w=>w.tone==='fault'))
  const idleProductCards = [...coreBuckets,otherBucket].filter(pb => !activeProductCards.includes(pb) && pb.workspaces.length)
  const idleCount = idleProductCards.reduce((n, pb) => n + pb.workspaces.length, 0)

  const productOverview = !readFailed && (activeProductCards.length || idleCount)
    ? `<section class="pl-section" aria-label="产品线总览">
        <div class="pl-header"><strong>产品线一览</strong><small>${activeProductCards.length ? `${activeProductCards.length} 条活跃或待处理` : '暂无运行任务'}</small></div>
        <div class="pl-cards">${activeProductCards.map(renderProductCard).join('')}</div>
        ${idleCount ? `<details class="pl-fold">
          <summary><span>查看全部空闲与历史工作区 (${idleCount})</span><span>▸</span></summary>
          <div class="pl-fold-body">
            ${idleProductCards.map(renderProductCard).join('')}
          </div>
        </details>` : ''}
      </section>`
    : ''

  // Clean node-detail only when user explicitly clicks a node/bot/workspace (no raw 35-item jargon wall)
  const current = facts.has(selected) ? selected : ''
  let detailSection = ''
  if (current) {
    const {label,related} = facts.get(current)
    const cleanRows = [...related]
      .filter(t => sessions.has(t.key) || t.state !== 'idle' || current.startsWith('project-'))
      .sort((a,b)=>Number(!!attention([b],now))-Number(!!attention([a],now)) || Number(b.state==='working')-Number(a.state==='working') || (b.started||b.updated||0)-(a.started||a.updated||0))
    const details = cleanRows.map(t => {
      const chat=sessions.has(t.key)
      const who = lookup(t.owner)?.nome || lookup(t.groupHint)?.nome
      const source = chat ? (english()?'Chat':'会话') : shortProject(t.project || '') || (english()?'Workspace':'工作区')
      const name = t.action==='Home' ? (english()?'Home':'主聊天') : taskTitle(t.action)
      const time=t.state==='idle' ? '' : ' · '+ui(t.state==='working'?'已运行':'持续')+' '+ageTag(t.started,now)
      const note=attention([t],now) && t.state==='working' ? warning(t) : taskReason(t.reason)
      return `<div class="trace${chat?' chat-trace':''}" data-tone="${tone([t])}"><small>${e([who, source, t.executor].filter(Boolean).join(' · '))}</small><strong>${e(t.state==='idle'?source:name || source)}</strong><span>${e(ui(states[t.state]||'未知'))}${time}</span>${note?`<small class="trace-note">${e(note)}</small>`:''}</div>`
    })
    const detail=details.slice(0,10).join('') || (readFailed ? `<span class="empty-error">${ui('项目读取失败，请检查 Orca CLI 后刷新')}</span>` : ui('暂无运行中的任务'))
    const more=details.length>10 ? `<details data-owner-detail="${e(current)}"><summary>${ui('其余任务')} (${details.length-10})</summary>${details.slice(10).join('')}</details>` : ''
    detailSection = `<section id="node-detail"><b>${e(label)}</b>${detail}${more}</section>`
  }

  return `<div class="chart-title"><strong>${ui('组织与进程')}</strong><button id="layout-open">${lead?ui('调整布局'):ui('选择统筹')} ›</button></div>
    ${q.matrixPartial ? `<small class="sync-note">${english()?'Partial data · waiting for refresh':'同步未完成 · 连线暂时静止'}</small>`:''}
    <small class="mode-label">${mode} · ${owners.length} ${english()?'owners':'位负责人'} · ${readFailed?(english()?'Project read failed':'项目读取失败'):`${groups.size} ${english()?(groups.size===1?'project':'projects'):'个项目'}`}</small>
    ${sessions.size?`<small class="session-count">${english()?'Running chats':'运行会话'} · ${rows.filter(t=>sessions.has(t.key)&&t.state==='working').length}</small>`:''}
    <div class="map-scroll" role="region" aria-label="${ui('组织图')}">
    <div class="org" data-fresh="${fresh}" data-style="${layout.effect}" data-current="${e(current || (lead ? idOf(lead) : 'lead'))}">${reserve}
      <div class="radar" aria-hidden="true"></div><svg class="wires" aria-hidden="true"></svg>${top}${bridge}
      ${rank?`<div class="rank owners" style="--owner-cols:${rowCount}">${rank}</div>`:''}
    </div></div>
    ${highlights.join('')}
    ${detailSection}
    ${projectDrawer}
    ${productOverview}`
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
      if (rank.classList.contains('owners')) {
        const m=ownerRowMetrics(available,count)
        const sig=`owners:${m.cols},${m.gap},${m.cardWidth},${m.face},${m.compactSub}`
        if (rank.dataset.tier!==sig) {
          rank.dataset.tier=sig
          rank.classList.remove('compact','tiny','micro','short')
          rank.classList.toggle('is-compact-sub',m.compactSub)
          rank.classList.toggle('is-narrow',m.cardWidth<76)
          rank.style.setProperty('--owner-cols',String(m.cols))
          rank.style.setProperty('--space',m.gap+'px')
          rank.style.setProperty('--owner-face',m.face+'px')
          rank.style.setProperty('--owner-name',m.nameSize+'px')
          rank.style.setProperty('--owner-sub',m.subSize+'px')
          rank.style.setProperty('--owner-px',m.padX+'px')
          rank.style.setProperty('--owner-py',m.padY+'px')
        }
        continue
      }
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
    const base=svg.getBoundingClientRect(), z=base.width/chart.clientWidth || 1
    const box = n => {
      const rect=n.getBoundingClientRect(),x=(rect.x-base.x)/z,y=(rect.y-base.y)/z,w=rect.width/z,h=rect.height/z
      return {x:x+w/2,top:y,left:x,right:x+w,bottom:y+h,mid:y+h/2}
    }
    const points = new Map(nodes.map(n=>[n.dataset.node,box(n)]))
    const leadEl = chart.querySelector('.lead')
    const lead = leadEl ? points.get(leadEl.dataset.node) : null
    const paths = new Map()
    function link(a,b,kind) {
      if (!a || !b) return
      const midY = Math.round((a.bottom + b.top) / 2)
      const d = Math.abs(a.x - b.x) < 1
        ? `M${a.x} ${a.bottom} V${b.top}`
        : `M${a.x} ${a.bottom} V${midY} H${b.x} V${b.top}`
      const powered=kind==='run' || kind==='direct'
      const rail=`<path d="${d}" class="${kind}"/>`
      if(paths.has(rail))return
      const offset=Math.round(a.mid*3+a.x*0.4)
      const pts=[]
      let x=0,y=0
      for(const [,op,v,w] of d.matchAll(/([MVH])([\d.-]+)(?: ([\d.-]+))?/g)){
        if(op==='M'){x=Number(v);y=Number(w)}else if(op==='V')y=Number(v);else x=Number(v)
        pts.push(x+','+y)
      }
      const light=powered ? `<path d="${d}" class="${kind} beam" data-phase="${offset}"/><polyline class="pulse" points="${pts.join(' ')}" data-phase="${offset}"/>` : ''
      paths.set(rail,light)
    }
    const quiet=n=>['fault','waiting'].includes(n.dataset.tone)?n.dataset.tone:'static'
    const running=new Set()
    if(chart.dataset.fresh==='true') {
      for(const n of nodes.filter(n=>n.matches('.lead.live,.owner.live')))running.add(n.dataset.node)
    }
    link(points.get('boss'),lead,running.size?'run':'static')
    for (const n of nodes.filter(n=>n.matches('.owner,.group'))) {
      const target=points.get(n.dataset.node)
      link(lead,target,running.has(n.dataset.node)?'run':quiet(n))
    }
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

const tiers=[
  [154,132,96,54,17,14,24,8],[126,108,78,44,15,13,16,6],
  [104,92,72,36,14,12,10,5],[96,84,66,32,13,11,9,3],
  [84,78,62,30,13,11,7,3],[76,76,62,28,12,11,6,3],
  [66,72,60,26,12,11,5,3],[60,68,56,24,12,11,4,2],
  [50,66,56,22,11,10.5,4,2],[42,56,42,22,11,11,4,2],
  [36,52,38,21,11,11,4,2],[31,50,36,20,11,11,4,2],
  [27,40,32,18,11,11,3,2],[23,36,30,16,11,11,3,2]
]
export function tier(space,count,width) {
  const cap=width>=755?154:width>=570?126:width>=455?104:width>=365?96:width>=294?84:66
  return tiers.find(([w,,,,,,gap])=>w<=cap && count*w+(count-1)*gap<=space) ||
    [Math.max(1,Math.floor((space-(count-1)*2)/count)),30,28,14,11,11,2,1]
}

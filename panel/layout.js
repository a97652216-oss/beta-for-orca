import {t as ui, bindLabels} from './locale.js'
import {portraitControls, loadPortrait} from './portrait.js'
// This is presentation state only. Neither the queue nor any host task is a write target.
export const key='beta.layout.v1'
export const identity=b=>JSON.stringify([b.server?.via||'',b.id])
export function clean(value) {
  return {effect:['dash','electric'].includes(value?.effect)?value.effect:'flow',lead:typeof value?.lead==='string'?value.lead:'',
    order:Array.isArray(value?.order)?[...new Set(value.order.filter(x=>typeof x==='string'))]:[]}
}
/**
 * Arrange Boss -> Lead -> Owners.
 * Rule (1.0.6): when no coordinator is manually pinned (`!saved`), default
 * deterministically to the first Bot in Orca's Bot list (`people[0]`), never
 * by alphabetical order or dispatch inference.
 */
export function arrange(q,people,rows,value) {
  const {lead:saved,order}=clean(value)
  const list=Array.isArray(people)?people:[]
  const match=saved?list.filter(p=>identity(p)===saved):(list.length?[list[0]]:[])
  const lead=match.length===1?match[0]:null
  const rank=b=>order.indexOf(identity(b))<0?Infinity:order.indexOf(identity(b))
  const owners=list.filter(b=>b!==lead).sort((a,b)=>rank(a)-rank(b))
  const mode=saved?(lead?'已固定':'已离线'):lead?'默认首项':'选择统筹'
  return {lead,owners,mode:ui(mode)}
}
export function move(order,from,to) {
  const result=[...order], a=order.indexOf(from), b=order.indexOf(to)
  if (a>=0 && b>=0 && a!==b) result.splice(b,0,...result.splice(a,1))
  return result
}
export function installLayout(api,state,render) {
  const dialog=document.createElement('dialog')
  dialog.id='layout'
  dialog.setAttribute('aria-label','调整看板')
  dialog.innerHTML=`<header><b>调整看板</b><button id="layout-close">关闭</button></header>
    <p>仅改变显示，不调整派工或队列。可拖到统筹位，或用下方按钮选择和排序。</p>
    <div class="portrait-actions"><button id="portrait-choose">选择 Boss 头像</button><button id="portrait-reset">重置头像</button>
    <input hidden id="portrait-file" type="file" accept="image/png,image/jpeg,image/webp"><small id="portrait-status" role="status">PNG、JPEG、WebP · 居中方形裁切</small></div>
    <div id="migrate-box" hidden><button id="migrate-legacy" type="button">从旧版导入配置</button><small id="migrate-status" role="status"></small></div>
    <div id="arrange"></div><button id="auto">恢复自动与默认顺序</button>`
  document.body.append(dialog)
  bindLabels(dialog)
  portraitControls(dialog,api,state,render)
  const migrateBox=dialog.querySelector('#migrate-box')
  const migrateBtn=dialog.querySelector('#migrate-legacy')
  const migrateStatus=dialog.querySelector('#migrate-status')
  async function checkLegacy() {
    try {
      const res=await api.plugin?.request('beta.migrate',{mode:'status'})
      migrateBox.hidden=!res?.available
    } catch {
      migrateBox.hidden=true
    }
  }
  void checkLegacy()
  migrateBtn.onclick=async()=>{
    migrateBtn.disabled=true
    migrateStatus.textContent=''
    try {
      const res=await api.plugin?.request('beta.migrate',{mode:'import',overwrite:true})
      if (res?.status==='migrated' && res.copiedKeys?.length) {
        try {state.layout=clean(await api.storage.get(key))} catch {}
        state.portrait=await loadPortrait(api.storage)
        linePreference()
        render()
        if (dialog.open) list()
        migrateStatus.textContent=ui('已从旧版导入配置。')
      } else if (res?.status==='no_legacy') {
        migrateStatus.textContent=ui('未发现可迁移的旧版配置。')
      } else {
        migrateStatus.textContent=ui('旧版配置导入失败，请稍后重试。')
      }
    } catch {
      migrateStatus.textContent=ui('旧版配置导入失败，请稍后重试。')
    } finally {
      migrateBtn.disabled=false
    }
  }
  const current=()=>document.querySelector('.org')
  const members=()=>[...document.querySelectorAll('.org .owner'),...document.querySelectorAll('.org [data-reserve]')]
  const getId=n=>n.dataset.person
  function linePreference(){
    for(const button of document.querySelectorAll('[data-effect]'))button.setAttribute('aria-pressed',String(button.dataset.effect===state.layout.effect))
  }
  linePreference()
  let writes=Promise.resolve(), revision=0
  const status=document.createElement('div')
  status.id='layout-status'
  status.setAttribute('role','status')
  document.querySelector('.testa').after(status)
  function change(layout,id) {
    state.layout=clean(layout)
    linePreference()
    state.node=id||''
    render()
    const value=state.layout, n=++revision
    status.textContent=''
    writes=writes.then(async()=>{
      try {await api.storage.set(key,value)}
      catch {if (n===revision) status.textContent=ui('布局仅在当前面板生效，本机保存失败。')}
    })
    if (dialog.open) list(id)
  }
  function apply(person,target) {
    const row=members(), node=row.find(n=>getId(n)===person)
    if(!node || !target?.isConnected || !current()?.contains(target)) return
    const original=row.map(getId)
    const prev=clean(state.layout)
    const order=[...original,...prev.order.filter(id=>!original.includes(id))]
    if (target.matches('.lead')) {
      const old=getId(target)
      const next=order.filter(id=>id!==old)
      if(old)next.splice(next.indexOf(person),0,old)
      change({...prev,lead:person,order:next},node.dataset.node)
    } else if (row.includes(target) && node!==target) {
      change({...prev,lead:prev.lead,order:move(order,person,getId(target))},node.dataset.node)
    }
  }
  function list(focus) {
    const root=dialog.querySelector('#arrange')
    const lead=current()?.querySelector('.lead')
    if(!lead) {dialog.close();return}
    const title=document.createElement('b')
    title.textContent=ui('统筹')+' · '+(getId(lead)?lead.querySelector('strong').textContent:lead.querySelector('small').textContent)
    root.replaceChildren(title)
    const entries=members()
    let nextFocus
    entries.forEach((n,i)=>{
      const row=document.createElement('div')
      const name=document.createElement('span')
      name.textContent=n.dataset.full||n.querySelector('strong').textContent
      row.append(name)
      for (const [text,position] of [['设为统筹',lead],['左移',entries[i-1]],['右移',entries[i+1]]]){
        const button=document.createElement('button')
        button.textContent=ui(text)
        button.disabled=!position
        button.setAttribute('aria-label',name.textContent+' '+ui(text))
        button.onclick=()=>apply(getId(n),position)
        row.append(button)
        if (focus===n.dataset.node && position && !nextFocus) nextFocus=button
      }
      root.append(row)
    })
    if (focus) (nextFocus||dialog.querySelector('#layout-close')).focus()
  }
  dialog.querySelector('#layout-close').onclick=()=>dialog.close()
  dialog.querySelector('#auto').onclick=()=>change({effect:state.layout.effect},'')
  document.addEventListener('click',ev=>{
    const effect=ev.target.closest('[data-effect]')
    if(effect){
      change({...state.layout,effect:effect.dataset.effect},state.node)
      document.querySelector('[data-effect="'+effect.dataset.effect+'"]')?.focus({preventScroll:true})
      return
    }
  })
  let gesture
  const end=()=>{
    gesture?.node.classList.remove('dragging')
    gesture?.target?.classList.remove('drop-target')
    gesture=null
  }
  document.addEventListener('pointerdown',ev=>{
    const node=ev.target.closest('.org .owner')
    if (!node || ev.button!==0 || !ev.isPrimary) return
    gesture={node,id:ev.pointerId,x:ev.clientX,y:ev.clientY}
  })
  document.addEventListener('dragstart',ev=>{if(ev.target.closest('.unit'))ev.preventDefault()})
  document.addEventListener('pointermove',ev=>{
    const g=gesture
    if (!g || g.id!==ev.pointerId) return
    if (!g.node.isConnected || !ev.buttons) return end()
    if (!g.moving && Math.hypot(ev.clientX-g.x,ev.clientY-g.y)<5) return
    if (!g.moving) {
      g.node.setPointerCapture(ev.pointerId)
      g.node.classList.add('dragging')
      g.moving=true
    }
    g.target?.classList.remove('drop-target')
    g.target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.org .owner,.org .lead')
    if (g.target && g.target!==g.node) g.target.classList.add('drop-target')
  })
  let ignoreClick=false
  document.addEventListener('pointerup',ev=>{
    const g=gesture
    if (!g || g.id!==ev.pointerId) return
    end()
    if (!g.moving) return
    ignoreClick=true
    setTimeout(()=>{ignoreClick=false},0)
    const target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.org .owner,.org .lead')
    if (g.node.isConnected) apply(getId(g.node),target)
  })
  document.addEventListener('pointercancel',end)
  window.addEventListener('blur',end)
  document.addEventListener('click',ev=>{
    if (ignoreClick) {ev.stopImmediatePropagation();ev.preventDefault();return}
    if (!ev.target.closest('#layout-open,.org .lead:not([data-person])')) return
    ev.stopImmediatePropagation()
    void checkLegacy()
    list()
    dialog.showModal()
  },true)
  return ()=>{if(dialog.open)list()}
}

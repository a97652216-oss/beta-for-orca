// This is presentation state only. Neither the queue nor any host task is a write target.
export const key='beta.layout.v1'
export const identity=b=>JSON.stringify([b.server?.via||'',b.id])
export function clean(value) {
  return {radial:value?.radial===true, center:typeof value?.center==="string"?value.center:"",lead:typeof value?.lead==='string'?value.lead:'',
    order:Array.isArray(value?.order)?[...new Set(value.order.filter(x=>typeof x==='string'))]:[]}
}
export function arrange(q,people,rows,value) {
  const {lead:saved,order}=clean(value)
  const inherited=people.filter(p=>q.coda?.presente && !q.coda.diTutti && p.nome===q.coda.bot)
  const sources=people.filter(p=>rows.some(t=>t.senderId===p.id && t.owner && t.owner!==p.id))
  const match=saved?people.filter(p=>identity(p)===saved):inherited.length===1?inherited:sources
  const lead=match.length===1?match[0]:null
  const rank=b=>order.indexOf(identity(b))<0?Infinity:order.indexOf(identity(b))
  const owners=people.filter(b=>b!==lead).sort((a,b)=>rank(a)-rank(b))
  const mode=saved?(lead?'已固定':'已离线'):lead?(match===inherited?'沿用设置':'派工推定'):'选择统筹'
  return {lead,owners,mode}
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
    <div id="arrange"></div><button id="auto">恢复自动与默认顺序</button>`
  document.body.append(dialog)
  const current=()=>document.querySelector('.org')
  const members=()=>[...document.querySelectorAll('.org .owner')]
  const getId=n=>n.dataset.person
  let writes=Promise.resolve(), revision=0
  const status=document.createElement('div')
  status.id='layout-status'
  status.setAttribute('role','status')
  document.querySelector('.testa').after(status)
  function change(layout,id) {
    state.layout=clean(layout)
    state.node=id||''
    render()
    const value=state.layout, n=++revision
    status.textContent=''
    writes=writes.then(async()=>{
      try {await api.storage.set(key,value)}
      catch {if (n===revision) status.textContent='布局仅在当前面板生效，本机保存失败。'}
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
    title.textContent='统筹 · '+(getId(lead)?lead.querySelector('strong').textContent:lead.querySelector('small').textContent)
    root.replaceChildren(title)
    const entries=members()
    let nextFocus
    entries.forEach((n,i)=>{
      const row=document.createElement('div')
      const name=document.createElement('span')
      name.textContent=n.querySelector('strong').textContent
      row.append(name)
      for (const [text,position] of [['设为统筹',lead],['左移',entries[i-1]],['右移',entries[i+1]]]){
        const button=document.createElement('button')
        button.textContent=text
        button.disabled=!position
        button.setAttribute('aria-label',name.textContent+' '+text)
        button.onclick=()=>apply(getId(n),position)
        row.append(button)
        if (focus===n.dataset.node && position && !nextFocus) nextFocus=button
      }
      root.append(row)
    })
    if (focus) (nextFocus||dialog.querySelector('#layout-close')).focus()
  }
  dialog.querySelector('#layout-close').onclick=()=>dialog.close()
  dialog.querySelector('#auto').onclick=()=>change({radial:state.layout.radial},'')
  document.addEventListener('click',ev=>{
    const option=ev.target.closest('[data-angle]')
    if (!option) return
    change({...state.layout,radial:option.dataset.angle==='radial'},state.node)
    document.querySelector('[data-angle="'+option.dataset.angle+'"]')?.focus({preventScroll:true})
  })
  document.addEventListener('change',ev=>{
    if(ev.target.id!=='center') return
    change({...state.layout,center:ev.target.value},state.node)
    document.getElementById('center')?.focus({preventScroll:true})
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
    list()
    dialog.showModal()
  },true)
  return ()=>{if(dialog.open)list()}
}

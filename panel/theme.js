import {t as ui, bindLabels} from './locale.js'
const storageKey='beta.theme.v1'
const themes={
  orca:'Orca 原生黑曜（推荐）',
  titanium:'曜石黑 · 钛银冷白',
  graphite:'石墨灰简约',
  light:'极简白',
  electric:'深黑电蓝',
  space:'深空蓝科技',
  purple:'原紫色'
}
const chooser=document.createElement('dialog')
chooser.id='themes'
chooser.setAttribute('aria-label','选择主题')
chooser.innerHTML='<header><strong>主题</strong><button id="themes-close">关闭</button></header>'+
  Object.entries(themes).map(([id,label])=>`<button data-palette="${id}"><span aria-hidden="true"></span>${label}</button>`).join('')+'<small role="status"></small>'
document.body.append(chooser)
bindLabels(chooser)
const trigger=document.getElementById('theme-open')
trigger.onclick=()=>chooser.showModal()
document.getElementById('themes-close').onclick=()=>chooser.close()
function paint(id) {
  if (!Object.hasOwn(themes,id)) id='orca'
  document.documentElement.dataset.theme=id
  trigger.title=ui('主题')+' · '+ui(themes[id])
  for (const b of chooser.querySelectorAll('[data-palette]')) b.setAttribute('aria-pressed',String(b.dataset.palette===id))
}
document.addEventListener('beta-language',()=>paint(document.documentElement.dataset.theme))
let queue=Promise.resolve()
chooser.onclick=ev=>{
  const id=ev.target.closest('[data-palette]')?.dataset.palette
  if(!id)return
  paint(id)
  chooser.close()
  queue=queue.then(()=>globalThis.orca.storage.set(storageKey,id)).catch(()=>{trigger.title=ui('主题仅在本次生效，未保存')})
}
try {
  const saved = await globalThis.orca.storage.get(storageKey)
  paint(saved || 'orca')
} catch {
  paint('orca')
}

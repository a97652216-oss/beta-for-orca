import {installOrbGuide} from './orb.js'
import { connectSidebar } from './sidebar.js'
import {t as ui, bindLabels} from './locale.js'
import {address,compose,formats,mime} from './draft.js'

const $ = id => document.getElementById(id)
const modal = document.createElement('dialog')
modal.id='report'
modal.setAttribute('aria-labelledby','report-title')
modal.innerHTML=`
  <header><b id="report-title">反馈给阿良Beta</b><button id="dismiss">关闭</button></header>
  <small><span>收件人 ·</span> ${address}</small>
  <section id="edit">
    <label>类型<select id="category"><option>问题</option><option>建议</option><option>功能请求</option></select></label>
    <label>标题<input id="subject" maxlength="60" placeholder="选填"></label>
    <label>描述<textarea id="body" maxlength="3000" rows="4" placeholder="写下情况或添加截图"></textarea></label>
    <label id="context" hidden><input type="checkbox" id="include">附上任务标题 · <span></span></label>
    <button id="drop">选择、拖放或粘贴截图<small>PNG / JPG / WebP · 最多 4 张，共 8 MB</small></button>
    <input type="file" id="files" multiple accept="image/png,image/jpeg,image/webp" hidden>
  </section>
  <section id="review" hidden><b></b><p></p></section>
  <div id="images"></div>
  <div id="notice" role="status"></div>
  <div id="actions"><button id="back">返回修改</button><button id="compose">打开邮件撰写</button><button id="save">另存 .eml 草稿</button></div>
  <button id="check">核对反馈</button>
  <small>请先遮盖隐私。仅在你确认后交给邮件客户端或另存草稿，仍需手动发送。没有收件回执。</small>`
document.body.append(modal)
bindLabels(modal)
const api=globalThis.orca
let timer, pinned=true, zoom=false, files=[], draft, reading=false
document.addEventListener('beta-language',()=>{
  $('zoom').setAttribute('aria-label',ui(zoom?'还原':'放大'))
  $('pin').setAttribute('aria-label',ui(pinned?'固定':'自动'))
})
function show(open) {
  clearTimeout(timer)
  document.body.classList.toggle('folded',!open)
  $('toggle').setAttribute('aria-expanded',String(open))
}
function enlarge() {
  show(true)
  document.body.classList.toggle('zoomed',zoom=!zoom)
  $('zoom').setAttribute('aria-label',ui(zoom?'还原':'放大'))
  $('zoom').setAttribute('aria-pressed',String(zoom))
}
const editing = el => el?.isContentEditable || el?.closest('input,textarea,select,[role=textbox],[role=combobox],[contenteditable]:not([contenteditable=false])')
$('pin').onclick=()=>{
  pinned=!pinned
  $('pin').setAttribute('aria-pressed',String(pinned))
  $('pin').setAttribute('aria-label',ui(pinned?'固定':'自动'))
  show(true)
}
$('toggle').onclick=()=>show(document.body.classList.contains('folded'))
$('zoom').onclick=enlarge
api.plugin.on('beta.expand',()=>show(true))
connectSidebar(api,()=>show(true))
installOrbGuide(api,()=>show(true))
document.documentElement.addEventListener('pointerleave',()=>{
  clearTimeout(timer)
  if (!pinned) timer=setTimeout(()=>{
    if (!pinned && !document.querySelector("dialog[open]") && !editing(document.activeElement)) show(false)
  },800)
})
document.documentElement.addEventListener('pointerenter',()=>clearTimeout(timer))
document.addEventListener('keydown',ev=>{
  if (ev.defaultPrevented || ev.repeat || ev.isComposing || ev.keyCode===229 || ev.altKey || ev.metaKey || ev.ctrlKey || ev.shiftKey ||
      document.querySelector("dialog[open]") || editing(ev.target) || editing(document.activeElement)) return
  const k=ev.key.toLowerCase()
  if (k==='b') $('toggle').click()
  else if (k==='f') enlarge()
  else if (/^[1-4]$/.test(k)) {
    show(true)
    $('schede').children[Number(k)-1]?.click()
  } else return
  ev.preventDefault()
})
function report(title='') {
  show(true)
  $('context').hidden=!title
  $('include').checked=false
  $('context').querySelector('span').textContent=title
  mode(null)
  modal.showModal()
}
$('feedback').onclick=()=>report()
document.addEventListener('contextmenu',ev=>{
  const row=ev.target.closest('.unit,.record,.trace,.bot.box,[data-scelta],.voce,[data-apri]')
  if (!row || document.querySelector("dialog[open]") || editing(ev.target)) return
  ev.preventDefault()
  const card=row.closest('.record,.unit,.trace') || row
  report((card.querySelector('h3,strong')||card).textContent.trim().slice(0,120))
})
$('dismiss').onclick=()=>modal.close()
const note = text => { $('notice').textContent=ui(text) }
function preview() {
  $('images').replaceChildren(...files.map((f,i)=>{
    const figure=document.createElement('figure'),img=new Image()
    img.src=f.url
    img.alt=ui('截图')+' '+(i+1)
    figure.append(img)
    if (!draft) {
      const remove=document.createElement('button')
      remove.textContent=ui('移除')+' '+(i+1)
      remove.onclick=()=>{ files.splice(i,1);preview() }
      figure.append(remove)
    }
    return figure
  }))
}
function mode(value) {
  draft=value
  $('edit').hidden=$('check').hidden=!!draft
  $('review').hidden=$('actions').hidden=!draft
  $('review').querySelector('b').textContent=draft?.subject||''
  $('review').querySelector('p').textContent=draft?.body||''
  note('')
  preview()
  modal.scrollTop=0
}
async function add(list) {
  if (draft || reading || !list.length) return
  reading=$('check').disabled=true
  note('')
  try {
    for (const file of list) {
      if (!Object.hasOwn(formats,file.type) || files.length>=4 || file.size+files.reduce((a,f)=>a+f.size,0)>8*1024*1024) {
        note('已跳过不支持或超出限制的图片。'); continue
      }
      const url=await new Promise((resolve,reject)=>{
        const r=new FileReader()
        r.onload=()=>resolve(r.result)
        r.onerror=reject
        r.readAsDataURL(file)
      })
      const data=url.split(',')[1]
      const img=new Image()
      img.src=url
      await img.decode()
      if (!data.startsWith({'image/png':'iVBORw0KGgo','image/jpeg':'/9j/','image/webp':'UklGR'}[file.type])) throw Error()
      files.push({type:file.type,size:file.size,url,data})
      preview()
    }
  } catch {note('无法读取截图，请选择有效图片。')}
  finally {reading=$('check').disabled=false}
}
$('files').onchange=ev=>{void add([...ev.target.files]);ev.target.value=''}
$('drop').onclick=()=>$('files').click()
for (const name of ['dragover','drop']) document.addEventListener(name,ev=>{
  ev.preventDefault()
  if (modal.open && name==='drop') void add([...ev.dataTransfer.files])
})
modal.addEventListener('paste',ev=>{
  if (ev.clipboardData?.files.length) { ev.preventDefault(); void add([...ev.clipboardData.files]) }
})
$('check').onclick=()=>{
  const title=$('subject').value.trim(),body=$('body').value.trim()
  if (!title && !body && !files.length) return note('请填写文字或添加截图。')
  const subject='[Beta Hub · '+$('category').value+'] '+title
  const source=$('include').checked?'\n\n'+ui('任务标题')+' · '+$('context').querySelector('span').textContent:''
  mode({subject,body:(body||title||ui('请查看截图。'))+source,files:[...files]})
}
$('back').onclick=()=>mode(null)
let busy=false
modal.oncancel=ev=>{if(busy)ev.preventDefault()}
async function deliver(ev,save) {
  if (!ev.isTrusted || !modal.open || !draft || busy) return
  busy=true
  const controls=modal.querySelectorAll('#actions button,#dismiss')
  controls.forEach(b=>b.disabled=true)
  note(save?'正在请求保存…':'正在请求系统撰写…')
  try {
    if (save) {
      const result=await api.files?.saveAs({suggestedName:'Beta-Hub-feedback.eml',mimeType:'message/rfc822',data:mime(draft)})
      note(result?.status==='saved'?'已保存草稿，尚未发送。':result?.status==='cancelled'?'已取消保存。':'宿主没有提供保存接口。')
    } else note(await compose(draft,api))
  } catch {note(save?'保存未确认，请重试。':'撰写未确认，请检查邮件客户端或另存草稿。')}
  finally {busy=false;controls.forEach(b=>b.disabled=false)}
}
$('save').onclick=ev=>deliver(ev,true)
$('compose').onclick=ev=>deliver(ev,false)

// ---------- 手动检查更新与一键更新（零后台轮询、零静默强更） ----------
const updateModal=document.createElement('dialog')
updateModal.id='update-dialog'
updateModal.setAttribute('aria-labelledby','update-title')
updateModal.innerHTML=`
  <header><b id="update-title">检查更新</b><button id="update-close" type="button">关闭</button></header>
  <p id="update-status" role="status">正在查询 GitHub 最新版本…</p>
  <pre id="update-notes" hidden style="white-space:pre-wrap;font-size:12px;opacity:.85;max-height:140px;overflow:auto;margin:6px 0"></pre>
  <code id="update-cmd" hidden style="display:block;font-size:11px;padding:6px 8px;border-radius:6px;background:rgba(128,128,128,.14);word-break:break-all;margin:6px 0"></code>
  <div id="update-actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
    <button id="update-run" type="button" hidden>一键更新</button>
    <button id="update-copy" type="button" hidden>复制命令</button>
    <button id="update-open" type="button" hidden>查看 Release</button>
  </div>`
document.body.append(updateModal)
let updateInfo=null
const setUpdateCmd=cmd=>{
  const el=$('update-cmd')
  el.textContent=cmd||''
  el.hidden=!cmd
  $('update-copy').hidden=!cmd
}
async function openCheckUpdate() {
  const more=$('more')
  if (more?.open) more.close()
  show(true)
  updateInfo=null
  $('update-status').textContent='正在查询 GitHub 最新版本…'
  $('update-notes').hidden=true
  $('update-run').hidden=true
  $('update-run').disabled=false
  $('update-open').hidden=true
  setUpdateCmd('')
  updateModal.showModal()
  try {
    const r=await api.plugin.request('beta.update.check')
    updateInfo=r
    if (r?.url) $('update-open').hidden=false
    if (!r?.ok) {
      $('update-status').textContent=r?.message||'检查更新失败，请稍后重试。'
      setUpdateCmd(r?.command||'')
      return
    }
    if (r.hasUpdate) {
      $('update-status').textContent=`发现新版本 v${r.latest}（当前 v${r.current}）`
      if (r.notes) { $('update-notes').textContent=r.notes; $('update-notes').hidden=false }
      $('update-run').hidden=false
      setUpdateCmd(r.command)
    } else {
      $('update-status').textContent=`已是最新版本（v${r.current||r.latest}）`
    }
  } catch {
    $('update-status').textContent='检查更新失败，请稍后重试。'
  }
}
$('check-update')?.addEventListener('click',()=>{ void openCheckUpdate() })
$('update-close').onclick=()=>updateModal.close()
$('update-copy').onclick=async()=>{
  const cmd=$('update-cmd').textContent
  if (!cmd) return
  try {
    await navigator.clipboard.writeText(cmd)
    $('update-status').textContent='已复制更新命令，粘贴到终端回车即可。'
  } catch {
    $('update-status').textContent='复制失败，请手动选中上方命令复制。'
  }
}
$('update-open').onclick=()=>{
  const url=updateInfo?.url||'https://github.com/a97652216-oss/beta-for-orca/releases'
  if (api.shell?.openExternal) void api.shell.openExternal(url)
  else window.open(url,'_blank','noopener')
}
$('update-run').onclick=async()=>{
  const btn=$('update-run')
  btn.disabled=true
  $('update-status').textContent='正在通过 Orca 官方命令更新，请稍候…'
  try {
    const r=await api.plugin.request('beta.update.run')
    $('update-status').textContent=r?.message||'更新完成。'
    if (r?.status==='updated') {
      btn.hidden=true
    } else {
      btn.disabled=false
      if (r?.command) setUpdateCmd(r.command)
    }
  } catch {
    btn.disabled=false
    $('update-status').textContent='自动更新未完成，请复制上方命令手动更新。'
  }
}

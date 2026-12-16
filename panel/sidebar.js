// The frame never writes storage directly. The worker joins leases from all
// panel instances, including the short overlap while Orca replaces a frame.
export function connectSidebar(api, expand) {
  const app = document.querySelector('.app')
  const tabs = document.getElementById('schede')
  const main = document.getElementById('vista')
  if (!app || !tabs || !main || !api?.plugin?.request) return
  let suspended = false, intersects = false, unsupported = false
  let visible = false, tab = -1, interval = 0, pending = null, applied = '', ack = ''
  let latest = 0

  function hasArea(element) {
    const rect = element.getBoundingClientRect()
    if (Math.min(rect.right, innerWidth) <= Math.max(0, rect.left) ||
        Math.min(rect.bottom, innerHeight) <= Math.max(0, rect.top)) return false
    if (element.checkVisibility) return element.checkVisibility({opacityProperty:true,visibilityProperty:true})
    const style = getComputedStyle(element)
    return style.visibility === 'visible' && Number(style.opacity) > 0
  }
  const shown = () => !suspended && intersects && document.visibilityState === 'visible' && hasArea(app)
  const getTab = () => [...tabs.children].findIndex(n=>n.getAttribute('aria-selected')==='true')
  const valid = cmd => cmd && Date.now() - cmd.at < 12000
  function apply() {
    const cmd = pending
    if (!valid(cmd) || !shown() || document.querySelector('dialog[open]')) return
    const target = tabs.children[cmd.tab]
    if (!target || ack === cmd.id) return
    if (cmd.id !== applied) {
      applied = cmd.id
      expand()
      target.click()
    }
    requestAnimationFrame(()=>{
      if (ack === cmd.id || pending !== cmd || !valid(cmd) || !shown() || !hasArea(main) || !hasArea(tabs) ||
          document.querySelector('dialog[open]') || getTab() !== cmd.tab ||
          main.dataset.renderedView !== target.dataset.vista) return
      ack = cmd.id
      sample(true)
    })
  }

  async function send(signal) {
    try {
      const cmd = await api.plugin.request('beta.sidebar',signal,{timeoutMs:2000})
      if (cmd === 'unsupported') {
        unsupported = true
        clearInterval(interval)
        return
      }
      if (!signal.visible || !valid(cmd) || !shown() || !Number.isInteger(cmd.tab) ||
          cmd.tab<0 || cmd.tab>3 || typeof cmd.id!=='string' || cmd.at<latest) return
      if (cmd.id !== pending?.id) {
        latest = cmd.at
        pending = cmd
        ack = ''
      }
      apply()
    } catch { /* An unavailable worker must not block the dashboard. */ }
  }
  function sample(force=false) {
    if (unsupported) return
    const next = shown()
    const current = getTab()
    if (next && !interval) interval = setInterval(()=>sample(true),1200)
    if (!next && interval) { clearInterval(interval); interval=0 }
    if (next===visible && (!next || (!force && current===tab))) return
    visible = next
    tab = current
    if (!valid(pending)) { pending=null; ack=''; latest=0 }
    const signal = {visible,at:Date.now()}
    if (visible && tab>=0 && tab<=3) signal.tab=tab
    if (visible && ack && pending?.tab===tab) signal.ack=ack
    void send(signal)
    if (visible) apply()
  }
  const changed = ()=>sample()
  function suspend(){ suspended=true; sample() }
  function resume(){ suspended=false; sample(true) }
  document.addEventListener('visibilitychange',changed)
  document.addEventListener('freeze',suspend)
  document.addEventListener('resume',resume)
  window.addEventListener('pagehide',suspend)
  window.addEventListener('pageshow',resume)
  window.addEventListener('resize',changed)
  document.addEventListener('close',apply,true)
  api.plugin.on('beta.sidebar.wake',()=>sample(true))
  new MutationObserver(changed).observe(main,{attributes:true,attributeFilter:['data-rendered-view']})
  new ResizeObserver(changed).observe(app)
  // Chromium marks an entire target as occluded even if only a corner is
  // covered. Check independent panel regions before giving up the lease.
  const exposed = new Set()
  const observe = entries=>{
    for (const entry of entries) {
      const hit = entry.isIntersecting && entry.intersectionRect.width>0 && entry.intersectionRect.height>0
      if (hit && (!observer.trackVisibility || entry.isVisible)) exposed.add(entry.target)
      else exposed.delete(entry.target)
    }
    intersects = exposed.size>0
    sample()
  }
  let observer
  try {
    observer = new IntersectionObserver(observe,{threshold:[0,0.000001],trackVisibility:true,delay:100})
  } catch {
    observer = new IntersectionObserver(observe,{threshold:[0,0.000001]})
  }
  observer.observe(app)
  if (observer.trackVisibility) {
    for (const region of app.querySelectorAll('.testa, #vista, .piede')) observer.observe(region)
  }
}

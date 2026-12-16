import { english } from './locale.js'

const seenKey = 'beta.orb.intro.v1'
const states = new Set(['unsupported','missing','installed','running','tools','error'])
const text = (zh, en) => english() ? en : zh

// The companion is optional. Only the explicit action button can request a
// build or a launch. A successful build returns to an independent open prompt.
export function installOrbGuide(api, expand) {
  const card = document.getElementById('orb-guide')
  const open = document.getElementById('orb-open')
  const heading = document.getElementById('orb-heading')
  const message = document.getElementById('orb-message')
  const note = document.getElementById('orb-note')
  const primary = document.getElementById('orb-action')
  const later = document.getElementById('orb-later')
  let state = 'checking', busy = false, manual = false, reason = '', failedSave = false
  function render() {
    const support = text('仅适用于 Apple 芯片 Mac，需 macOS 14 或更高版本。','Requires a Mac with Apple silicon and macOS 14 or later.')
    const tools = text('在本机编译，需要 Apple 开发工具。','Built locally with Apple developer tools.')
    const errors = {
      source:text('未能验证随附源码，请检查插件安装。','Could not verify the bundled source. Check the plugin installation.'),
      exists:text('应用位置已被占用，没有覆盖现有文件。','An app already exists at this location. No files were replaced.'),
      launch:text('未确认启动。请检查 Mac 上的 Beta Orb。','Launch not confirmed. Check Beta Orb on your Mac.'),
      local:text('本机操作未完成，请检查开发工具和应用目录。','Check local developer tools and your Applications folder.')
    }
    const copy = {
      checking: [text('正在检查本机状态…','Checking this Mac…')],
      missing: [text('安装桌面悬浮球？','Install the desktop orb?'),
        text('收起侧栏后，用悬浮球查看任务。','Check tasks with the sidebar closed.')+' '+tools, text('安装悬浮球','Install orb')],
      installed: [text('悬浮球已安装，是否打开？','Orb installed. Open it now?'),
        text('打开后，关闭 Beta Hub 侧栏即可看到悬浮球。','After opening, close the Beta Hub sidebar to see the orb.'),text('打开悬浮球','Open orb')],
      running: [text('悬浮球正在运行','The orb is running'),
        text('关闭 Beta Hub 侧栏后即可看到悬浮球。','Close the Beta Hub sidebar to show the orb.')],
      unsupported: [text('此设备不支持悬浮球','Orb unavailable on this device'),support],
      tools: [text('需要 Apple 开发工具','Apple developer tools required'),
        text('安装开发工具后，可从「更多」重新检查。','Once the tools are installed, check again from More.'),text('重新检查','Check again')],
      error: [text('未能确认悬浮球状态','Orb status not confirmed'),
        errors[reason] || text('请稍后重新检查。','Check again in a moment.'),text('重新检查','Check again')],
      installing: [text('正在本机编译并安装…','Building and installing locally…'),
        text('可以继续用看板。完成后由你决定是否打开。','Keep using the panel. You choose when to open the orb.')],
      opening: [text('正在请求打开悬浮球…','Requesting launch…')]
    }
    const [title,body,action] = copy[state]
    card.dataset.state = state
    card.setAttribute('aria-busy',String(busy))
    heading.textContent = title
    message.textContent = body || ''
    message.hidden = !body
    document.getElementById('orb-name').textContent = text('桌面悬浮球','Desktop orb')
    document.getElementById('orb-optional').textContent = text('可选','Optional')
    note.hidden = !failedSave
    note.textContent = failedSave ? text('本次偏好未保存。','Preference could not be saved.') : ''
    primary.textContent = action || ''
    primary.hidden = !action
    primary.disabled = busy || !action
    later.textContent = busy ? text('隐藏','Hide') : state==='running'||state==='unsupported' ? text('知道了','Got it') : text('稍后','Not now')
  }
  async function remember() {
    try { await api.storage.set(seenKey, true); failedSave = false }
    catch { failedSave = true }
  }
  async function request(action) {
    if (busy) return
    busy = true
    state = action==='install'?'installing':action==='open'?'opening':'checking'
    reason = ''
    render()
    try {
      const response = await api.plugin.request('beta.orb',action,{timeoutMs:120000})
      state = states.has(response?.state) ? response.state : 'error'
      if (state==='error' && typeof response?.reason==='string') reason = response.reason.slice(0,240)
    } catch {
      state = 'error'
    } finally {
      busy = false
      render()
    }
  }
  function reveal() {
    manual = true
    observer.disconnect()
    expand()
    window.scrollTo(0,0)
    card.hidden = false
    if (!busy) void request('status')
  }
  open.addEventListener('click',reveal)
  primary.addEventListener('click',ev=>{
    if (!ev.isTrusted || ev.detail>1 || busy || card.hidden || primary.hidden) return
    const action = state==='missing'?'install':state==='installed'?'open':'status'
    void request(action)
  })
  later.addEventListener('click',()=>{
    card.hidden = true
    if (failedSave) void remember()
  })
  document.addEventListener('beta-language',render)
  // Do not consume the first visit while Orca preloads a hidden frame.
  let first = true
  const observer = new IntersectionObserver(async entries=>{
    const entry = entries.at(-1)
    if (!entry?.isIntersecting || !entry.intersectionRect.width || !entry.intersectionRect.height ||
        document.visibilityState!=='visible' || manual || !first) return
    first = false
    observer.disconnect()
    let seen
    try { seen = await api.storage.get(seenKey) } catch { return }
    if (seen===true || manual) return
    // No flash, modal or focus change when the companion is already present.
    await request('status')
    if (!manual && state!=='running' && state!=='installed') card.hidden = false
    await remember()
    render()
  })
  function observe() {
    if (manual || !first || document.visibilityState!=='visible') return
    observer.disconnect()
    observer.observe(document.querySelector('.app'))
  }
  document.addEventListener('visibilitychange',observe)
  observe()
}

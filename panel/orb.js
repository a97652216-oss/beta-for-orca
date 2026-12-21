import { english } from './locale.js'

const seenKey = 'beta.orb.intro.v1'
const states = new Set(['unsupported','missing','installed','running','tools','error'])
const text = (zh, en) => english() ? en : zh

export function describeOrbDetail(detail) {
  if (!detail || typeof detail !== 'string') return ''
  if (detail === 'missing_dir') return text('诊断：未找到插件随附的 companion 目录。', 'Detail: bundled companion directory not found.')
  if (detail.startsWith('missing_file:')) return text(`诊断：缺少随附文件 ${detail.slice(13)}。`, `Detail: missing bundled file ${detail.slice(13)}.`)
  if (detail.startsWith('hash_mismatch:')) return text(`诊断：随附文件 ${detail.slice(14)} 校验摘要不匹配。`, `Detail: SHA-256 mismatch for ${detail.slice(14)}.`)
  if (detail.startsWith('oversize:')) return text(`诊断：随附文件 ${detail.slice(9)} 超出安全大小上限。`, `Detail: ${detail.slice(9)} exceeds size limit.`)
  if (detail.startsWith('not_file:')) return text(`诊断：随附项 ${detail.slice(9)} 不是普通文件。`, `Detail: ${detail.slice(9)} is not a regular file.`)
  if (detail.startsWith('other_plugin_key:')) return text(`诊断：~/Applications/Beta Orb.app 属于旧版插件（${detail.slice(17)}），请先移除旧版再安装。`, `Detail: ~/Applications/Beta Orb.app belongs to another plugin (${detail.slice(17)}). Remove it first.`)
  if (detail === 'already_present') return text('诊断：~/Applications/Beta Orb.app 已存在。', 'Detail: ~/Applications/Beta Orb.app already exists.')
  return text(`诊断：${detail}`, `Detail: ${detail}`)
}

export function orbPillCopy(state) {
  switch (state) {
    case 'running': return { label: text('悬浮球', 'Orb'), title: text('桌面悬浮球运行中（点击查看）', 'Desktop orb is running (click for details)'), hidden: false }
    case 'installed': return { label: text('启悬浮球', 'Open orb'), title: text('悬浮球已安装，点击打开', 'Desktop orb installed, click to open'), hidden: false }
    case 'missing': return { label: text('装悬浮球', 'Get orb'), title: text('点击安装桌面悬浮球', 'Click to install desktop orb'), hidden: false }
    case 'tools': return { label: text('装悬浮球', 'Get orb'), title: text('需要 Apple 开发工具，点击查看', 'Apple developer tools required'), hidden: false }
    case 'error': return { label: text('悬浮球异常', 'Orb issue'), title: text('悬浮球状态异常，点击查看诊断', 'Orb status error, click for diagnostics'), hidden: false }
    case 'installing': return { label: text('安装中…', 'Installing…'), title: text('正在本机编译并安装悬浮球…', 'Building and installing desktop orb…'), hidden: false }
    case 'opening': return { label: text('启动中…', 'Opening…'), title: text('正在启动桌面悬浮球…', 'Opening desktop orb…'), hidden: false }
    case 'unsupported': return { label: text('悬浮球', 'Orb'), title: text('此设备不支持悬浮球', 'Orb unavailable on this device'), hidden: true }
    default: return { label: text('悬浮球', 'Orb'), title: text('检查桌面悬浮球状态…', 'Checking desktop orb status…'), hidden: false }
  }
}

// The companion is optional. Only the explicit action button can request a
// build or a launch. A successful build returns to an independent open prompt.
export function installOrbGuide(api, expand) {
  const card = document.getElementById('orb-guide')
  const open = document.getElementById('orb-open')
  const pill = document.getElementById('orb-pill')
  const heading = document.getElementById('orb-heading')
  const message = document.getElementById('orb-message')
  const note = document.getElementById('orb-note')
  const primary = document.getElementById('orb-action')
  const later = document.getElementById('orb-later')
  let state = 'checking', busy = false, manual = false, reason = '', detail = '', failedSave = false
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
        text('收起侧栏后，用悬浮球查看任务，点击任一 Bot 可直达对应聊天。','Check tasks with the sidebar closed and click any Bot to jump to its chat.')+' '+tools, text('安装悬浮球','Install orb')],
      installed: [text('悬浮球已安装，是否打开？','Orb installed. Open it now?'),
        text('打开后，关闭 Beta Hub 侧栏即可看到悬浮球。','After opening, close the Beta Hub sidebar to see the orb.'),text('打开悬浮球','Open orb')],
      running: [text('悬浮球正在运行','The orb is running'),
        text('关闭 Beta Hub 侧栏后即可看到悬浮球，点击 Bot 可精准跳转聊天。','Close the Beta Hub sidebar to show the orb; click any Bot to open its chat.')],
      unsupported: [text('此设备不支持悬浮球','Orb unavailable on this device'),support],
      tools: [text('需要 Apple 开发工具','Apple developer tools required'),
        text('安装开发工具后，可从顶栏或「更多」重新检查。','Once the tools are installed, check again from the top bar or More.'),text('重新检查','Check again')],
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
    const detailText = state === 'error' ? describeOrbDetail(detail) : ''
    const noteText = [detailText, failedSave ? text('本次偏好未保存。','Preference could not be saved.') : ''].filter(Boolean).join(' ')
    note.hidden = !noteText
    note.textContent = noteText
    primary.textContent = action || ''
    primary.hidden = !action
    primary.disabled = busy || !action
    later.textContent = busy ? text('隐藏','Hide') : state==='running'||state==='unsupported' ? text('知道了','Got it') : text('稍后','Not now')
    if (pill) {
      const p = orbPillCopy(state)
      // Avoid duplicate entry: hide top-bar orb pill while the full #orb-guide card is visible.
      pill.hidden = p.hidden || !card.hidden
      pill.dataset.state = state
      pill.title = p.title
      pill.setAttribute('aria-label', p.title)
      const span = pill.querySelector('span')
      if (span) span.textContent = p.label
    }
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
    detail = ''
    render()
    try {
      const response = await api.plugin.request('beta.orb',action,{timeoutMs:120000})
      state = states.has(response?.state) ? response.state : 'error'
      if (state==='error' && typeof response?.reason==='string') reason = response.reason.slice(0,240)
      if (state==='error' && typeof response?.detail==='string') detail = response.detail.slice(0,240)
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
    render()
    if (!busy) void request('status')
  }
  open?.addEventListener('click',reveal)
  pill?.addEventListener('click',reveal)
  primary.addEventListener('click',ev=>{
    if (!ev.isTrusted || ev.detail>1 || busy || card.hidden || primary.hidden) return
    const action = state==='missing'?'install':state==='installed'?'open':'status'
    void request(action)
  })
  later.addEventListener('click',()=>{
    card.hidden = true
    render()
    if (failedSave) void remember()
  })
  document.addEventListener('beta-language',render)
  // Always probe status once the panel becomes visible so the top-bar orb pill
  // reflects live state even after the initial intro card was dismissed.
  let first = true
  const observer = new IntersectionObserver(async entries=>{
    const entry = entries.at(-1)
    if (!entry?.isIntersecting || !entry.intersectionRect.width || !entry.intersectionRect.height ||
        document.visibilityState!=='visible' || manual || !first) return
    first = false
    observer.disconnect()
    let seen = false
    try { seen = (await api.storage.get(seenKey)) === true } catch {}
    await request('status')
    if (!manual && !seen && state!=='running' && state!=='installed') {
      card.hidden = false
      await remember()
    }
    render()
  })
  function observe() {
    if (manual || !first || document.visibilityState!=='visible') return
    observer.disconnect()
    observer.observe(document.querySelector('.app'))
  }
  document.addEventListener('visibilitychange',observe)
  render()
  observe()
}

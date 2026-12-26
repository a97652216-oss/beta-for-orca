// Beta Hub 1.1.0 · Full Dynamic Review Studio
// Supports: collapsible project groups, batch approve/reject + batch undo,
// pinpoint PNG crop annotations, HTTP Range 206 video/audio playback + A/B sync + frame capture,
// auto-pass rules, unified feedback bundle dispatch, and dual-screen dedupe.

const STATUS_META = {
  pending: { label: '待审', cls: 'is-pending' },
  stale: { label: '新版本待复审', cls: 'is-stale' },
  take: { label: '已通过', cls: 'is-take' },
  needs_work: { label: '打回', cls: 'is-needs_work' },
  skip: { label: '跳过', cls: 'is-skip' },
  auto_pass: { label: '已免审', cls: 'is-auto_pass' },
  auto_archived: { label: '已自动归档', cls: 'is-auto_archived' },
  library: { label: '素材库', cls: 'is-library' }
}

const STATUS_FILTERS = [
  ['unreviewed', '仅待审'],
  ['all', '全部'],
  ['needs_work', '打回'],
  ['take', '已通过'],
  ['skip', '跳过'],
  ['archived', '已归档/免审']
]

const RECIPIENTS = [
  ['copy_only', '仅保存到本机（默认）'],
  ['bot:白老板 ·  总调度', '白老板 · 总调度'],
  ['bot:包公 · 质量验收', '包公 · 质量验收'],
  ['bot:老乔 ·  产品开发', '老乔 · 产品开发'],
  ['bot:老宫 · 视觉总监', '老宫 · 视觉总监']
]

const COLLAPSE_STORAGE_KEY = 'beta.review.collapsed.v1'

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const fmtTime = (ms) => {
  if (!ms) return ''
  try {
    const d = new Date(ms)
    return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  } catch {
    return ''
  }
}

const fmtBytes = (n) => {
  const v = Number(n) || 0
  if (v < 1024) return `${v}B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)}KB`
  return `${(v / (1024 * 1024)).toFixed(1)}MB`
}

const fmtTimecode = (sec) => {
  const s = Math.max(0, Number(sec) || 0)
  const mm = Math.floor(s / 60)
  const ss = Math.floor(s % 60)
  const ms = Math.round((s - Math.floor(s)) * 1000)
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(ms).padStart(3, '0')}`
}

function loadCollapsedSet() {
  try {
    const raw = localStorage.getItem(COLLAPSE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : null
  } catch {
    return null
  }
}

function saveCollapsedSet(set) {
  try {
    localStorage.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify([...set]))
  } catch {
    // ignore storage errors
  }
}

/**
 * Compute rendered image content rect inside an <img> box (respecting object-fit: contain).
 */
function getRenderedImageBox(img) {
  const rect = img.getBoundingClientRect()
  const nw = img.naturalWidth || rect.width
  const nh = img.naturalHeight || rect.height
  if (!nw || !nh || !rect.width || !rect.height) {
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, nw, nh }
  }
  const fit = getComputedStyle(img).objectFit || 'fill'
  if (fit !== 'contain') {
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, nw, nh }
  }
  const scale = Math.min(rect.width / nw, rect.height / nh)
  const w = nw * scale
  const h = nh * scale
  return {
    left: rect.left + (rect.width - w) / 2,
    top: rect.top + (rect.height - h) / 2,
    width: w,
    height: h,
    nw,
    nh
  }
}

export function createReviewController(transport, opts = {}) {
  const savedCollapsed = loadCollapsedSet()
  const state = {
    data: opts.initialData || null,
    viewMode: 'queue', // 'queue' (opt-in 待批) | 'library' (静默素材库)
    filter: 'unreviewed',
    mediaFilter: 'all', // all | ui | video | other
    groupFilter: '', // '' or specific product group
    search: '',
    selectedId: '',
    compareMode: 'sbs', // sbs | slider | flip
    splitLayout: 'auto', // auto | stack | side
    mediaDims: new Map(), // key: `${id}:${side}` -> { w, h }
    flipShow: 'after',
    sliderPct: 50,
    splitRatio: 0.5,
    splitCache: new Map(), // key: `${id}:${versionKey}:${ratio}` -> { before, after }
    zoom: 1,
    autoNext: true,
    cropMode: false,
    highlightCropId: '',
    videoRate: 1,
    videoMuted: false,
    checkedIds: new Set(),
    collapsedGroups: savedCollapsed || new Set(),
    collapsedInitialized: savedCollapsed !== null,
    undoStack: [],
    thumbs: new Map(), // key: `${id}:${versionKey}:${side}` -> dataUrl
    freshIds: new Set(),
    notice: '',
    stageOpen: Boolean(opts.standalone),
    flipTimer: null
  }

  let root = null
  let lastRenderSig = ''
  let destroyed = false
  let noticeTimer = null
  let stageKey = ''
  let stageObserver
  let originals = new Map()
  let splitRequest = ''
  let thumbObserver
  let thumbGeneration = 0
  const pendingThumbs = new Map()
  const visibleThumbs = new Map()
  const drafts = new Map()
  let savingNote = Promise.resolve()
  let submitting = false

  async function copyMarkdown(text, btn) {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      const result = btn.closest('.rv-modal')?.querySelector('[data-fb-result]')
      if (result) result.textContent = '已复制所选返修单，可粘贴给 Agent。'
      else setNotice('已复制，可粘贴给 Agent。')
    } catch {
      // Sandboxed panels can deny clipboard access. Never report a false copy.
      const bg = document.createElement('div')
      bg.className = 'rv-modal-bg'
      bg.innerHTML = `<div class="rv-modal" role="dialog" aria-label="手动复制">
        <header>当前窗口限制复制，请按 ⌘C 或 Ctrl+C<button class="rv-btn">关闭</button></header>
        <textarea class="rv-copy-fallback" readonly rows="12"></textarea></div>`
      const area = bg.querySelector('textarea')
      area.value = text
      bg.onclick = e => { if (e.target === bg || e.target.closest('button')) bg.remove() }
      document.body.append(bg)
      area.select()
    }
  }

  function setNotice(msg, ttl = 4500, copyMd = '') {
    state.notice = msg || ''
    clearTimeout(noticeTimer)
    const el = root?.querySelector('.rv-notice')
    if (el) {
      el.textContent = ''
      if (state.notice) {
        const span = document.createElement('span')
        span.textContent = state.notice
        el.append(span)
        if (copyMd) {
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'rv-mini-btn'
          btn.style.marginLeft = '8px'
          btn.textContent = '复制 MD'
          btn.onclick = () => {
            void copyMarkdown(copyMd, btn)
          }
          el.append(btn)
        }
      }
    }
    if (msg) {
      noticeTimer = setTimeout(() => {
        state.notice = ''
        const n = root?.querySelector('.rv-notice')
        if (n) n.textContent = ''
      }, ttl)
    }
  }

  function itemsList() {
    return state.data?.items || []
  }

  function filteredItems() {
    const q = state.search.trim().toLowerCase()
    return itemsList().filter((it) => {
      if (state.mediaFilter !== 'all' && it.mediaType !== state.mediaFilter) return false
      if (state.groupFilter && it.group !== state.groupFilter) return false
      if (state.viewMode === 'queue') {
        if (!it.inQueue) return false
        if (state.filter === 'unreviewed') {
          if (it.status !== 'pending' && it.status !== 'stale') return false
        } else if (state.filter === 'archived') {
          if (it.status !== 'auto_pass' && it.status !== 'auto_archived') return false
        } else if (state.filter !== 'all' && it.status !== state.filter) {
          return false
        }
      } else {
        // library mode: show all quiet/archived/reviewed assets without flooding queue
        if (state.filter === 'needs_work' && it.status !== 'needs_work') return false
        else if (state.filter === 'take' && it.status !== 'take') return false
        else if (state.filter === 'skip' && it.status !== 'skip') return false
        else if (state.filter === 'archived' && it.status !== 'auto_pass' && it.status !== 'auto_archived') return false
      }
      if (!q) return true
      return [it.id, it.title, it.group, it.sourceFolder, it.desc, it.priority, it.before?.name, it.after?.name]
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
  }

  function renderSig() {
    const d = state.data
    const itemsSig = (d?.items || [])
      .map(i => [i.id, i.versionKey, i.title, i.group, i.status, i.inQueue, i.note, i.aiReview, (i.crops || []).map(c => c.id)])
    return JSON.stringify([
      d?.scanHash || '',
      itemsSig,
      state.viewMode,
      state.filter,
      state.mediaFilter,
      state.groupFilter,
      state.search,
      state.selectedId,
      state.compareMode,
      state.splitLayout,
      state.flipShow,
      state.stageOpen,
      state.cropMode,
      state.highlightCropId,
      state.videoRate,
      state.videoMuted,
      [...state.checkedIds].sort().join(','),
      [...state.collapsedGroups].sort().join(','),
      state.undoStack.length
    ])
  }

  function initDefaultCollapse() {
    if (state.collapsedInitialized) return
    const items = itemsList()
    if (!items.length) return
    const groupOrder = []
    const unreviewedGroups = new Set()
    for (const it of items) {
      const g = it.group || '其他'
      if (!groupOrder.includes(g)) groupOrder.push(g)
      if (it.status === 'pending' || it.status === 'stale') unreviewedGroups.add(g)
    }
    const openGroup = groupOrder.find((g) => unreviewedGroups.has(g)) || groupOrder[0]
    state.collapsedGroups = new Set(groupOrder.filter((g) => g !== openGroup))
    state.collapsedInitialized = true
  }

  function ensureSelection() {
    const items = itemsList()
    if (!items.length) {
      state.selectedId = ''
      return
    }
    const hashId = opts.standalone ? decodeURIComponent(String(location.hash || '').replace(/^#/, '')) : ''
    if (!state.selectedId && hashId && items.some((x) => x.id === hashId)) {
      state.selectedId = hashId
      return
    }
    if (!state.selectedId || !items.some((x) => x.id === state.selectedId)) {
      const pool = filteredItems()
      const first = pool[0] || items.find((x) => x.status === 'pending' || x.status === 'stale') || items[0]
      state.selectedId = first ? first.id : ''
    }
  }

  function updateData(nextData, { force = false } = {}) {
    if (!Array.isArray(nextData?.items)) return false
    if (opts.standalone && typeof nextData.theme === 'string' && nextData.theme) {
      document.documentElement.dataset.theme = nextData.theme
    }
    const prevIds = new Set(itemsList().map((i) => `${i.id}:${i.versionKey}`))
    const arrived = new Set()
    if (state.data) {
      for (const it of nextData.items || []) {
        if (!prevIds.has(`${it.id}:${it.versionKey}`) && it.status !== 'auto_pass') arrived.add(it.id)
      }
    }
    state.data = nextData
    state.freshIds = arrived
    const validIds = new Set(nextData.items.filter(i => prevIds.has(`${i.id}:${i.versionKey}`)).map(i => i.id))
    for (const id of [...state.checkedIds]) {
      if (!validIds.has(id)) state.checkedIds.delete(id)
    }
    const versions = new Set(nextData.items.map(i=>`${i.id}:${i.versionKey}`))
    for (const k of drafts.keys()) if (!versions.has(k)) drafts.delete(k)
    for (const k of state.thumbs.keys()) if (!versions.has(k.slice(0,k.lastIndexOf(':')))) state.thumbs.delete(k)
    for (const k of state.mediaDims.keys()) if (!validIds.has(k.slice(0,k.lastIndexOf(':')))) state.mediaDims.delete(k)
    initDefaultCollapse()
    ensureSelection()
    const sig = renderSig()
    if (!force && sig === lastRenderSig) return false
    if (root) render()
    return true
  }

  function imgSrc(item, side = 'before') {
    if (!item || item.mediaType !== 'ui') return ''
    if (transport.imageUrl) return transport.imageUrl(item.id, side)
    return originals.get(side) || ''
  }

  function releaseImages() {
    stageObserver?.disconnect()
    for (const url of originals.values()) if (url) URL.revokeObjectURL(url)
    originals = new Map()
    resetSplit()
  }

  // Only the visible stage needs full resolution. Changing items invalidates
  // the map, so even a late answer cannot be attached to the next image.
  async function loadOriginal(item, side) {
    const cache = originals
    if (cache.has(side)) return
    cache.set(side, '')
    const chunks = []
    let offset = 0
    try {
      while (cache === originals) {
        const {data, size, mime} = await transport.imageChunk({id:item.id, versionKey:item.versionKey, side, offset})
        if (cache !== originals) return
        const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0))
        if (!bytes.length) throw new Error('图片读取中断')
        chunks.push(bytes)
        offset += bytes.length
        if (offset < size) continue
        const url = URL.createObjectURL(new Blob(chunks, {type:mime}))
        cache.set(side, url)
        for (const img of root.querySelectorAll('[data-rv-stage]')) {
          if (img.dataset.rvStage === `${item.id}:${side}`) img.src = url
        }
        if (side === 'before') ensureSplitPair(item)
        break
      }
    } catch {
      cache.delete(side)
      if (cache === originals) setNotice('原图读取失败，请刷新素材或打开大屏审图。')
    }
  }

  function mediaSrc(item, side = 'before') {
    if (!item) return ''
    if (transport.mediaUrl) return transport.mediaUrl(item.id, side)
    const base = state.data?.serverUrl || ''
    if (!base) return ''
    try {
      const u = new URL(base)
      const tok = u.searchParams.get('t') || ''
      return `${u.origin}/media/${encodeURIComponent(item.id)}/${encodeURIComponent(side)}?t=${encodeURIComponent(tok)}`
    } catch {
      return ''
    }
  }

  function cropSrc(crop) {
    if (!crop) return ''
    if (transport.cropUrl) return transport.cropUrl(crop.id)
    const base = state.data?.serverUrl || ''
    if (!base) return ''
    try {
      const u = new URL(base)
      const tok = u.searchParams.get('t') || ''
      return `${u.origin}/crop/${encodeURIComponent(crop.id)}?t=${encodeURIComponent(tok)}`
    } catch {
      return ''
    }
  }

  // IPC thumbnails are loaded on demand. A result can only populate the
  // exact item version that requested it, even after a filter or tab switch.
  function observeThumbs() {
    thumbObserver?.disconnect()
    visibleThumbs.clear()
    if (!transport.getThumbnail) return
    const generation = ++thumbGeneration
    const queue = []
    const pump = () => {
      if (generation !== thumbGeneration || destroyed || !root?.isConnected) return
      while (pendingThumbs.size < 3 && queue.length) {
        const key = queue.shift()
        if (!visibleThumbs.has(key) || pendingThumbs.has(key) || state.thumbs.has(key)) continue
        const [side,version,...parts] = key.split(':').reverse()
        const id = parts.reverse().join(':')
        const request = transport.getThumbnail(id, side).then(res => {
          if (!root?.isConnected || !res?.ok || !res.url || !itemsList().some(i=>i.id===id && i.versionKey===version)) return
          if (state.thumbs.size >= 48) state.thumbs.delete(state.thumbs.keys().next().value)
          state.thumbs.set(key,res.url)
          const target = visibleThumbs.get(key)
          if (target) target.src = res.url
        }).catch(()=>{}).finally(()=>{
          pendingThumbs.delete(key)
          resumeThumbs?.()
        })
        pendingThumbs.set(key,request)
      }
    }
    resumeThumbs=pump
    thumbObserver = new IntersectionObserver(entries => {
      if (generation !== thumbGeneration) return
      for (const {target, isIntersecting} of entries) {
        const key = target.dataset.rvThumb
        if (!isIntersecting) {
          visibleThumbs.delete(key)
          target.removeAttribute('src')
        } else {
          visibleThumbs.set(key,target)
          const cached = state.thumbs.get(key)
          if (cached) target.src = cached
          else queue.push(key)
        }
      }
      pump()
    }, {rootMargin:'180px'})
    for (const img of root.querySelectorAll('[data-rv-thumb]')) thumbObserver.observe(img)
  }
  let resumeThumbs

  function resetSplit() {
    splitRequest = ''
    for (const pair of state.splitCache.values()) {
      URL.revokeObjectURL(pair.before)
      URL.revokeObjectURL(pair.after)
    }
    state.splitCache.clear()
  }

  function render() {
    if (!root) return
    ensureSelection()
    lastRenderSig = renderSig()

    const d = state.data
    const stats = d?.stats || {
      total: 0,
      inQueue: 0,
      pending: 0,
      stale: 0,
      take: 0,
      needs_work: 0,
      skip: 0,
      auto_pass: 0,
      archived: 0,
      library: 0,
      unreviewed: 0,
      reviewed: 0
    }
    const queueCount = Number(stats.unreviewed ?? 0)
    const libCount = Math.max(0, Number(stats.total ?? 0))
    const filtered = filteredItems()
    const cur = itemsList().find((x) => x.id === state.selectedId) || null
    const key = cur ? `${cur.id}:${cur.versionKey}` : ''
    const sameStage = key === stageKey
    const focused = sameStage && root.querySelector('[data-rv-note]')
    const caret = focused && focused === document.activeElement ? [focused.selectionStart,focused.selectionEnd] : null
    const listTop = root.querySelector('.rv-list')?.scrollTop || 0
    const scroll = sameStage ? [...root.querySelectorAll('.rv-viewport')].map(v=>[v.scrollLeft,v.scrollTop]) : []
    if (!sameStage) {
      stageKey = key
      state.zoom = 1
      state.highlightCropId = ''
      state.cropMode = false
      stopPulse()
      releaseImages()
    }
    const ruleCount = (d?.optIn?.rules?.length || 0) + (d?.autoPass?.rules?.length || 0)

    const groups = new Map()
    for (const it of filtered) {
      const g = it.group || '其他'
      if (!groups.has(g)) groups.set(g, [])
      groups.get(g).push(it)
    }

    const listHtml = filtered.length
      ? [...groups.entries()]
          .map(([g, arr]) => {
            const collapsed = state.viewMode === 'library' && state.collapsedGroups.has(g) && !state.search.trim() && !state.groupFilter
            const unrevCount = arr.filter((x) => x.inQueue && (x.status === 'pending' || x.status === 'stale')).length
            const cards = collapsed
              ? ''
              : arr
                  .map((it) => {
                    const meta = STATUS_META[it.status] || STATUS_META.library
                    const thumbKey = `${it.id}:${it.versionKey}:before`
                    const freshCls = state.freshIds.has(it.id) ? 'is-fresh' : ''
                    const selCls = it.id === state.selectedId ? 'is-selected' : ''
                    const checked = state.checkedIds.has(it.id)
                    const cropCount = (it.crops || []).length
                    const thumbHtml =
                      it.mediaType === 'video'
                        ? `<span class="rv-media-icon">🎬</span>`
                        : it.kind === 'audio_single'
                        ? `<span class="rv-media-icon">🎵</span>`
                        : `<img loading="lazy" decoding="async" data-rv-thumb="${esc(thumbKey)}" alt="${esc(it.title)}" />`
                    const subParts = [
                      it.sourceFolder || it.priority,
                      it.mediaType === 'video' ? `视频 ${fmtBytes(it.before?.size)}` : it.kind === 'audio_single' ? `音频 ${fmtBytes(it.before?.size)}` : fmtTime(it.latestMtimeMs)
                    ].filter(Boolean)
                    return `<div class="rv-card ${selCls} ${freshCls}" data-rv-select="${esc(it.id)}" role="button" tabindex="0">
                      <label class="rv-check-wrap" title="选中用于批量操作">
                        <input type="checkbox" data-rv-check="${esc(it.id)}" ${checked ? 'checked' : ''} />
                      </label>
                      <div class="rv-thumb">${thumbHtml}</div>
                      <div class="rv-card-meta">
                        <div class="rv-card-top">
                          <span class="rv-card-title" title="${esc(it.title)}">${esc(it.title)}</span>
                          <span class="rv-pill ${meta.cls}">${meta.label}</span>
                        </div>
                        <div class="rv-card-sub" title="${esc(subParts.join(' · '))}">
                          <span>${esc(subParts.join(' · '))}</span>
                          ${cropCount ? `<span class="rv-crop-tag">✎${cropCount}</span>` : ''}
                          ${it.aiReview ? `<span class="rv-ai-mini" title="${esc(it.aiReview.summary)}">AI:${esc(it.aiReview.verdict)}</span>` : ''}
                        </div>
                        ${
                          opts.standalone
                            ? ''
                            : `<div class="rv-card-actions">
                                <button type="button" class="rv-link-btn" data-rv-open="${esc(it.id)}">${it.mediaType === 'video' ? '大屏播放' : '预览'}</button>
                                ${
                                  it.inQueue
                                    ? `<button type="button" class="rv-link-btn is-muted" data-rv-exclude-optin="${esc(it.id)}">移出待批</button>`
                                    : `<button type="button" class="rv-link-btn" data-rv-include-optin="${esc(it.id)}">加入待批</button>`
                                }
                              </div>`
                        }
                      </div>
                    </div>`
                  })
                  .join('')

            return `<div class="rv-group">
              <div class="rv-grp-head">
                <button type="button" class="rv-grp-toggle" data-rv-toggle-group="${esc(g)}" aria-expanded="${!collapsed}">
                  <span class="rv-grp-arrow">${collapsed ? '▸' : '▾'}</span>
                  <strong>${esc(g)}</strong>
                  <span class="rv-grp-count">${arr.length}</span>
                  ${unrevCount ? `<span class="rv-grp-unrev">待审 ${unrevCount}</span>` : ''}
                </button>
                <span class="rv-grp-acts">
                  <button type="button" class="rv-mini-btn is-take" data-rv-grp-batch="take" data-rv-grp="${esc(g)}" title="整组一键通过">组过</button>
                  <button type="button" class="rv-mini-btn is-reject" data-rv-grp-batch="needs_work" data-rv-grp="${esc(g)}" title="整组一键打回">组打回</button>
                </span>
              </div>
              ${cards}
            </div>`
          })
          .join('')
      : state.viewMode === 'queue'
      ? `<div class="rv-calm-empty">
          <div class="rv-calm-icon">✓</div>
          <strong>当前没有需要你拍板的事项</strong>
          <p>默认不打扰：${libCount} 个交付素材静默收在「素材库」，<br/>已完成任务会自动清空待审标记。</p>
          <div class="rv-calm-acts">
            <button type="button" class="rv-btn" data-rv-mode-tab="library">浏览素材库 (${libCount})</button>
            <button type="button" class="rv-btn" data-rv-action="autopass-rules">审核规则${ruleCount ? ` (${ruleCount})` : ''}</button>
            <button type="button" class="rv-btn" data-rv-action="review-guide">使用引导</button>
          </div>
        </div>`
      : `<div class="rv-empty">${stats.total ? '当前筛选下无匹配素材。' : '未扫描到文件。可在设置中配置 reviewDirs。'}</div>`

    const batchBarHtml = state.checkedIds.size
      ? `<div class="rv-batch-bar">
          <span>已选 <b>${state.checkedIds.size}</b> 项</span>
          <button type="button" class="rv-mini-btn is-take" data-rv-sel-batch="take">✓ 通过</button>
          <button type="button" class="rv-mini-btn is-reject" data-rv-sel-batch="needs_work">✎ 打回</button>
          <button type="button" class="rv-mini-btn" data-rv-sel-batch="skip">× 跳过</button>
          <button type="button" class="rv-mini-btn" data-rv-sel-batch="auto_pass">免审</button>
          <button type="button" class="rv-mini-btn" data-rv-sel-batch="clear">取消</button>
        </div>`
      : ''

    const stageHtml = cur ? renderStageHtml(cur) : `<div class="rv-empty">从左侧选择一条素材即可预览或批注</div>`
    const feedbackCount = itemsList().filter((i) => i.status === 'needs_work' || (i.crops || []).length > 0).length
    const showControls = state.viewMode === 'library' || filtered.length > 0 || Boolean(state.search.trim())

    root.className = `rv-root ${opts.standalone ? 'rv-standalone' : ''} ${state.stageOpen ? 'is-stage-open' : ''}`
    root.innerHTML = `
      <div class="rv-head">
        <div class="rv-mode-tabs" role="tablist" aria-label="审稿模式">
          <button type="button" class="${state.viewMode === 'queue' ? 'is-active' : ''}" data-rv-mode-tab="queue">待批 ${queueCount}</button>
          <button type="button" class="${state.viewMode === 'library' ? 'is-active' : ''}" data-rv-mode-tab="library">素材库 ${libCount}</button>
        </div>
        <button type="button" class="rv-btn" data-rv-action="refresh">刷新</button>
        ${state.undoStack.length ? `<button type="button" class="rv-btn" data-rv-action="undo">↶ 撤销</button>` : ''}
        <button type="button" class="rv-btn" data-rv-action="autopass-rules">规则${ruleCount ? ` (${ruleCount})` : ''}</button>
        <button type="button" class="rv-btn" data-rv-action="review-guide" title="查看 3 步快速审核引导">?</button>
        ${opts.standalone ? `<button type="button" class="rv-btn" data-rv-action="suggest-mail" title="有好的改进建议？直接发邮件到 a97652216@gmail.com">建议</button>` : ''}
        ${opts.standalone ? `<button type="button" class="rv-btn" data-rv-action="move-window">独立窗口</button>` : `<button type="button" class="rv-btn is-primary" data-rv-action="open-full">大屏</button>`}
        ${feedbackCount ? `<button type="button" class="rv-btn is-accent" data-rv-action="export">返修包 (${feedbackCount})</button>` : `<button type="button" class="rv-btn" data-rv-action="export">返修包</button>`}
      </div>
      <div class="rv-notice" role="status">${esc(state.notice)}</div>
      <div class="rv-body">
        <section class="rv-list-pane">
          ${
            showControls
              ? `<div class="rv-controls">
                  <div class="rv-search-row">
                    <input class="rv-search" type="search" data-rv-search placeholder="搜索项目、目录或文件名…" value="${esc(state.search)}" />
                    <select class="rv-status-select" data-rv-filter-select aria-label="状态筛选">
                      ${STATUS_FILTERS.map(([f, lbl]) => `<option value="${f}"${state.filter === f ? ' selected' : ''}>${lbl}</option>`).join('')}
                    </select>
                  </div>
                  ${
                    state.groupFilter
                      ? `<div class="rv-active-filter">当前产品线：<b>${esc(state.groupFilter)}</b> <button type="button" class="rv-link-btn" data-rv-clear-group>全部</button></div>`
                      : ''
                  }
                </div>`
              : ''
          }
          <div class="rv-list">${listHtml}</div>
          ${batchBarHtml}
        </section>
        <section class="rv-stage-pane">${stageHtml}</section>
      </div>
    `

    root.querySelector('.rv-list').scrollTop = listTop
    bindEvents(cur,scroll)
    observeThumbs()
    stageObserver?.disconnect()
    if (cur?.mediaType === 'ui' && transport.imageChunk) {
      stageObserver = new ResizeObserver(([entry]) => {
        if (!entry.target.isConnected || !entry.contentRect.width || !entry.contentRect.height) return
        stageObserver.disconnect()
        void loadOriginal(cur,'before')
        if (cur.after) void loadOriginal(cur,'after')
      })
      stageObserver.observe(root.querySelector('.rv-stage-pane'))
    }
    if (caret) {
      const input = root.querySelector('[data-rv-note]')
      input?.focus({preventScroll:true})
      input?.setSelectionRange(...caret)
    }
  }

  function renderCropOverlays(it, side) {
    const list = (it.crops || []).filter((c) => c.side === side || (side === 'before' && !it.after && c.side === 'single'))
    if (!list.length) return ''
    return `<div class="rv-crop-layer">
      ${list
        .map((c) => {
          const r = c.normRect || { x: 0, y: 0, w: 0, h: 0 }
          const hi = c.id === state.highlightCropId ? 'is-hi' : ''
          return `<div class="rv-crop-box ${hi}" data-rv-hi-crop="${esc(c.id)}" style="left:${(r.x * 100).toFixed(2)}%;top:${(r.y * 100).toFixed(2)}%;width:${(r.w * 100).toFixed(2)}%;height:${(r.h * 100).toFixed(2)}%" title="${esc(c.note || `#${c.idx}`)}">
            <span class="rv-crop-num">#${c.idx}</span>
          </div>`
        })
        .join('')}
    </div>`
  }

  function renderCropsStrip(it) {
    const crops = it.crops || []
    if (!crops.length) return ''
    return `<div class="rv-crops-bar">
      ${crops
        .map((c) => {
          const url = cropSrc(c)
          const hi = c.id === state.highlightCropId ? 'is-hi' : ''
          return `<div class="rv-crop-chip ${hi}" data-rv-hi-crop="${esc(c.id)}">
            ${url ? `<img src="${esc(url)}" alt="#${c.idx}" />` : `<span class="rv-crop-ph">#${c.idx}</span>`}
            <div class="rv-crop-chip-txt">
              <b>#${c.idx}${c.timecode ? ` @ ${esc(c.timecode)}` : ''}</b>
              <small>${esc(c.note || `${c.pxRect?.w || 0}×${c.pxRect?.h || 0}`)}</small>
            </div>
            <button type="button" class="rv-mini-btn" data-rv-copy="${esc(c.id)}" title="只复制这条批注给 Agent">复制</button>
            <button type="button" class="rv-mini-btn" data-rv-export="${esc(c.id)}" title="仅在本机保存这条批注为 Markdown">导出</button>
            <button type="button" class="rv-crop-del" data-rv-del-crop="${esc(c.id)}" title="删除此条批注">×</button>
          </div>`
        })
        .join('')}
    </div>`
  }

  function isLandscapePair(it, splitPair = null) {
    if (state.splitLayout === 'stack') return true
    if (state.splitLayout === 'side') return false
    if (splitPair && splitPair.w > 0 && splitPair.h > 0) return splitPair.w > splitPair.h
    // Auto: landscape (w > h) stacks top/bottom to maximize width; portrait stays side-by-side
    const dAfter = state.mediaDims.get(`${it.id}:after`)
    const dBefore = state.mediaDims.get(`${it.id}:before`)
    const d = dAfter || dBefore
    if (d && d.w > 0 && d.h > 0) return d.w > d.h
    return false
  }

  function recordMediaDim(it, side, w, h) {
    if (!it || !w || !h) return
    const key = `${it.id}:${side}`
    const prev = state.mediaDims.get(key)
    if (prev && prev.w === w && prev.h === h) return
    state.mediaDims.set(key, { w, h })
    if (state.splitLayout === 'auto' && state.selectedId === it.id) {
      const grid = root?.querySelector('.rv-sbs, .rv-video-grid')
      if (grid && it.after) {
        grid.classList.toggle('is-stack', w > h)
      }
    }
  }

  function renderVideoStage(it) {
    const hasPair = Boolean(it.after)
    const bUrl = mediaSrc(it, 'before')
    const aUrl = hasPair ? mediaSrc(it, 'after') : ''
    const stackCls = hasPair && isLandscapePair(it) ? 'is-stack' : ''
    return `
      <div class="rv-video-toolbar">
        <button type="button" class="rv-btn is-primary" data-rv-vid="play-toggle">▶ 同步播放 / 暂停</button>
        <button type="button" class="rv-btn" data-rv-vid="mute-toggle">${state.videoMuted ? '🔇 已静音' : '🔊 有声'}</button>
        <button type="button" class="rv-btn" data-rv-vid="step-back" title="微步后退 1/30 秒（非容器精确帧率）">← -1/30s</button>
        <button type="button" class="rv-btn" data-rv-vid="step-fwd" title="微步前进 1/30 秒（非容器精确帧率）">+1/30s →</button>
        <div class="rv-seg">
          ${[0.5, 1, 1.5, 2]
            .map((r) => `<button type="button" class="${state.videoRate === r ? 'is-active' : ''}" data-rv-vid-rate="${r}">${r}x</button>`)
            .join('')}
        </div>
        ${
          hasPair
            ? `<div class="rv-seg" title="分屏方向：横屏自动上下铺满，竖屏左右并排">
                <button type="button" class="${state.splitLayout === 'auto' ? 'is-active' : ''}" data-rv-layout="auto">自动</button>
                <button type="button" class="${state.splitLayout === 'stack' ? 'is-active' : ''}" data-rv-layout="stack">上下</button>
                <button type="button" class="${state.splitLayout === 'side' ? 'is-active' : ''}" data-rv-layout="side">左右</button>
              </div>`
            : ''
        }
        <button type="button" class="rv-btn is-accent" data-rv-vid="capture-frame">✂ 截取当前帧并框选 [C]</button>
      </div>
      <div class="rv-video-grid ${hasPair ? stackCls : 'is-single'}">
        <div class="rv-frame">
          <div class="rv-frame-head"><span>${esc(it.before.label)} · ${esc(it.before.name)}</span><span>${fmtBytes(it.before.size)}</span></div>
          <div class="rv-video-wrap">
            ${bUrl ? `<video data-rv-video="before" controls crossorigin="anonymous" preload="metadata" ${state.videoMuted ? 'muted' : ''} src="${esc(bUrl)}"></video>` : `<div class="rv-empty">请点击「大屏审图」流式播放视频</div>`}
          </div>
        </div>
        ${
          hasPair
            ? `<div class="rv-frame">
                <div class="rv-frame-head"><span>${esc(it.after.label)} · ${esc(it.after.name)}</span><span>${fmtBytes(it.after.size)}</span></div>
                <div class="rv-video-wrap">
                  ${aUrl ? `<video data-rv-video="after" controls crossorigin="anonymous" preload="metadata" ${state.videoMuted ? 'muted' : ''} src="${esc(aUrl)}"></video>` : `<div class="rv-empty">加载中…</div>`}
                </div>
              </div>`
            : ''
        }
      </div>
    `
  }

  function renderAudioStage(it) {
    const bUrl = mediaSrc(it, 'before')
    return `<div class="rv-audio-stage">
      <div class="rv-audio-icon">🎵</div>
      <strong>${esc(it.before.name)}</strong>
      <small>${esc(it.sourceFolder)} · ${fmtBytes(it.before.size)}</small>
      ${bUrl ? `<audio controls preload="metadata" src="${esc(bUrl)}"></audio>` : `<div class="rv-empty">请点击「大屏审图」试听音频</div>`}
    </div>`
  }

  function isSplittableSbs(it) {
    if (!it || it.mediaType !== 'ui' || it.after) return false
    return it.kind === 'sbs_single' || /side[-_ ]?by[-_ ]?side/i.test(it.before?.name || '')
  }

  function getSplitPair(it) {
    const ratio = Number(state.splitRatio) || 0.5
    const key = `${it.id}:${it.versionKey}:${ratio.toFixed(2)}`
    return state.splitCache.get(key) || null
  }

  function ensureSplitPair(it) {
    if (!isSplittableSbs(it)) return
    const ratio = Math.max(0.2, Math.min(0.8, Number(state.splitRatio) || 0.5))
    const key = `${it.id}:${it.versionKey}:${ratio.toFixed(2)}`
    if (state.splitCache.has(key) || splitRequest===key) return
    const src = imgSrc(it, 'before')
    if (!src) return
    resetSplit()
    splitRequest=key
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onerror = () => { if (splitRequest===key) splitRequest='' }
    img.onload = async () => {
      if (destroyed || splitRequest!==key) return
      const w = img.naturalWidth
      const h = img.naturalHeight
      if (w<2 || !h) { splitRequest=''; return }
      const splitX = Math.max(1, Math.min(w - 1, Math.round(w * ratio)))
      const slice = (x,width) => new Promise((resolve,reject) => {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = h
        canvas.getContext('2d').drawImage(img, x, 0, width, h, 0, 0, width, h)
        canvas.toBlob(blob => {
          canvas.width = canvas.height = 0
          if (blob) resolve(blob)
          else reject(new Error('图片尺寸过大'))
        },'image/png')
      })
      try {
        const left=await slice(0,splitX)
        if (splitRequest!==key) return
        const right=await slice(splitX,w-splitX)
        if (splitRequest!==key) return
        state.splitCache.set(key, { before:URL.createObjectURL(left), after:URL.createObjectURL(right), w:Math.min(splitX,w-splitX), h })
        render()
      } catch {
        if (splitRequest===key) setNotice('图片切分失败，请在大屏审图中检查原图尺寸。')
      } finally {
        if (splitRequest===key) splitRequest=''
      }
    }
    img.src = src
  }

  function renderStageHtml(it) {
    const meta = STATUS_META[it.status] || STATUS_META.pending
    const hasPair = Boolean(it.after)
    const splittable = isSplittableSbs(it)
    const canCompare = hasPair || splittable
    // Split stitched side-by-side PNGs in ALL compare modes (sbs, slider, flip) so auto stack/side works everywhere!
    const splitPair = !hasPair && splittable ? getSplitPair(it) : null
    if (!hasPair && splittable && !splitPair && it.mediaType === 'ui') ensureSplitPair(it)
    const effectivePair = hasPair || Boolean(splitPair)
    const isVideo = it.mediaType === 'video'
    const isAudio = it.kind === 'audio_single'

    let contentHtml = ''
    let toolbarHtml = ''

    if (isVideo) {
      contentHtml = renderVideoStage(it)
    } else if (isAudio) {
      contentHtml = renderAudioStage(it)
    } else {
      const bLabel = splitPair ? '左半 (Before)' : (it.before?.label || 'Before')
      const aLabel = splitPair ? '右半 (After)' : (it.after?.label || 'After')
      const bSrc = splitPair ? splitPair.before : imgSrc(it, 'before')
      const aSrc = splitPair ? splitPair.after : (hasPair ? imgSrc(it, 'after') : '')
      const stageImg = (side,src,label) => `<img draggable="false" crossorigin="anonymous" data-rv-stage="${esc(it.id)}:${side}" ${src ? `src="${esc(src)}"` : ''} alt="${esc(label)}" />`
      const cropCls = state.cropMode ? 'is-crop-mode' : ''
      const noCompareTip = '纯单图无对比图；请使用左右拼接图或成对图'

      toolbarHtml = `<div class="rv-toolbar">
        <div class="rv-seg">
          <button type="button" class="${state.compareMode === 'sbs' ? 'is-active' : ''}" data-rv-mode="sbs">并排 [1]</button>
          <button type="button" class="${state.compareMode === 'slider' ? 'is-active' : ''}" data-rv-mode="slider" ${canCompare ? '' : `disabled title="${noCompareTip}"`}>滑块 [2]</button>
          <button type="button" class="${state.compareMode === 'flip' ? 'is-active' : ''}" data-rv-mode="flip" ${canCompare ? '' : `disabled title="${noCompareTip}"`}>闪烁 [3]</button>
        </div>
        ${
          effectivePair && state.compareMode === 'sbs'
            ? `<div class="rv-seg" title="分屏方向：横屏自动上下铺满，竖屏左右并排">
                <button type="button" class="${state.splitLayout === 'auto' ? 'is-active' : ''}" data-rv-layout="auto">自动</button>
                <button type="button" class="${state.splitLayout === 'stack' ? 'is-active' : ''}" data-rv-layout="stack">上下</button>
                <button type="button" class="${state.splitLayout === 'side' ? 'is-active' : ''}" data-rv-layout="side">左右</button>
              </div>`
            : ''
        }
        ${
          splittable
            ? `<label class="rv-auto-next" title="微调左右拼图的中线切分位置">中线 ${Math.round(state.splitRatio * 100)}% <input type="range" min="30" max="70" value="${Math.round(state.splitRatio * 100)}" data-rv-split-ratio style="width:62px" /></label>`
            : ''
        }
        <button type="button" class="rv-btn ${state.cropMode ? 'is-primary' : ''}" data-rv-action="toggle-crop">✂ 框选批注 [C]</button>
        <button type="button" class="rv-btn" data-rv-zoom="out" aria-label="缩小">−</button>
        <button type="button" class="rv-btn" data-rv-zoom="fit" title="适应窗口 [0] · 双击放大或还原 · Ctrl/⌘ + 滚轮缩放">${Math.round(state.zoom * 100)}%</button>
        <button type="button" class="rv-btn" data-rv-zoom="in" aria-label="放大">+</button>
        <button type="button" class="rv-btn" data-rv-move="-1" title="上一条">↑</button>
        <button type="button" class="rv-btn" data-rv-move="1" title="下一条">↓</button>
        ${
          it.status === 'auto_pass'
            ? `<button type="button" class="rv-btn" data-rv-restore="${esc(it.id)}">恢复待审</button>`
            : `<button type="button" class="rv-btn" data-rv-autopass-item="${esc(it.id)}" title="将此条归入默认通过（免审）">默认免审</button>`
        }
      </div>`

      if (!effectivePair || state.compareMode === 'sbs') {
        const stackCls = effectivePair && isLandscapePair(it, splitPair) ? 'is-stack' : ''
        contentHtml = `<div class="rv-sbs ${effectivePair ? stackCls : 'is-single'}">
          <div class="rv-frame">
            <div class="rv-frame-head"><span>${esc(bLabel)} · ${esc(it.before.name)}</span><span>${state.cropMode ? '拖拽框选局部' : ''}</span></div>
            <div class="rv-frame-body rv-viewport">
              <div class="rv-crop-surface ${cropCls}" data-rv-crop-side="${effectivePair ? 'before' : 'single'}">
                ${stageImg('before',bSrc,bLabel)}
                ${renderCropOverlays(it, effectivePair ? 'before' : 'single')}
              </div>
            </div>
          </div>
          ${
            effectivePair
              ? `<div class="rv-frame">
                  <div class="rv-frame-head"><span>${esc(aLabel)} · ${esc(it.after?.name || it.before.name)}</span><span>${state.cropMode ? '拖拽框选局部' : ''}</span></div>
                  <div class="rv-frame-body rv-viewport">
                    <div class="rv-crop-surface ${cropCls}" data-rv-crop-side="after">
                      ${stageImg('after',aSrc,aLabel)}
                      ${renderCropOverlays(it, 'after')}
                    </div>
                  </div>
                </div>`
              : ''
          }
        </div>`
      } else if (state.compareMode === 'slider') {
        if (splittable && !splitPair) ensureSplitPair(it)
        contentHtml = `<div class="rv-viewport"><div class="rv-slider ${cropCls}" data-rv-slider data-rv-crop-side="after">
          <span class="rv-slider-tag l">${esc(bLabel)}</span>
          <span class="rv-slider-tag r">${esc(aLabel)}</span>
          ${stageImg('before',bSrc,bLabel)}
          <div class="rv-slider-after" style="clip-path:inset(0 0 0 ${state.sliderPct}%)">
            ${stageImg('after',aSrc,aLabel)}
          </div>
          ${renderCropOverlays(it, 'after')}
          <div class="rv-slider-line" style="left:${state.sliderPct}%"><div class="rv-slider-handle">⇄</div></div>
        </div></div>`
      } else {
        if (splittable && !splitPair) ensureSplitPair(it)
        const showAfter = state.flipShow === 'after'
        const curLabel = showAfter ? aLabel : bLabel
        contentHtml = `<div class="rv-flip" data-rv-flip title="点击画面或按 3 / 空格 切换前后">
          <div class="rv-frame-head">
            <span><span class="rv-flip-badge">${esc(curLabel)}</span> · 点击画面或按 3 / 空格 原位切换</span>
            <button type="button" class="rv-link-btn" data-rv-action="toggle-pulse">${state.flipTimer ? '停止闪烁' : '自动闪烁'}</button>
          </div>
          <div class="rv-flip-stage rv-viewport">
            ${['before','after'].map(side=>`<div class="rv-crop-surface ${cropCls}" data-rv-crop-side="${side}" ${state.flipShow===side?'':'hidden'}>
              ${stageImg(side,side==='after'?aSrc:bSrc,side==='after'?aLabel:bLabel)}
              ${renderCropOverlays(it,side)}
            </div>`).join('')}
          </div>
        </div>`
      }
    }

    return `
      <div class="rv-stage-head">
        <h2>${esc(it.group)} · ${esc(it.title)}</h2>
        <span class="rv-pill ${meta.cls}">${meta.label}</span>
        <span class="rv-stage-folder">${esc(it.sourceFolder || '')}</span>
        <button type="button" class="rv-btn" data-rv-copy="" title="复制这份素材的整体及局部批注，不发送消息">复制给 Agent</button>
        <button type="button" class="rv-btn" data-rv-export="" title="仅在本机保存这份素材的返修单">导出本条</button>
      </div>
      ${it.aiReview ? `<div class="rv-ai-bar"><b>AI 预审 · ${esc(it.aiReview.verdict)}</b><span>${esc(it.aiReview.summary)}${it.aiReview.matchedRules?.length ? `（命中：${esc(it.aiReview.matchedRules.join('、'))}）` : ''}</span></div>` : ''}
      ${it.status === 'stale' ? `<div class="rv-stale-banner">检测到新版本已覆盖，已重置为「新版本待复审」。${it.historyNote ? ` 历史批注：${esc(it.historyNote)}` : ''}</div>` : ''}
      ${toolbarHtml}
      <div class="rv-stage-scroll">${contentHtml}</div>
      ${renderCropsStrip(it)}
      <div class="rv-decision-bar">
        <button type="button" class="rv-dec-btn take ${it.status === 'take' ? 'is-active' : ''}" data-rv-act="take">✓ 通过 [T]</button>
        <button type="button" class="rv-dec-btn skip ${it.status === 'skip' ? 'is-active' : ''}" data-rv-act="skip">× 跳过 [S]</button>
        <button type="button" class="rv-dec-btn needs_work ${it.status === 'needs_work' ? 'is-active' : ''}" data-rv-act="needs_work">✎ 打回 [R]</button>
        <input class="rv-note" type="text" maxlength="1000" data-rv-note placeholder="输入批注（回车打回，失焦保存）…" value="${esc(drafts.get(stageKey) ?? it.note ?? '')}" />
        <label class="rv-auto-next"><input type="checkbox" data-rv-autonext ${state.autoNext ? 'checked' : ''} /> Auto-next</label>
      </div>
    `
  }

  function stopPulse() {
    if (state.flipTimer) {
      clearInterval(state.flipTimer)
      state.flipTimer = null
    }
  }

  function isReducedMotion() {
    return (
      document.documentElement.classList.contains('fermo') ||
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
    )
  }

  // Flip already decoded layers, leaving the queue, focus and zoom intact.
  function flipLayers() {
    const port = root.querySelector('.rv-flip-stage')
    if (!port) return
    const {scrollLeft,scrollTop} = port
    state.flipShow = state.flipShow === 'after' ? 'before' : 'after'
    for (const layer of port.children) layer.hidden = layer.dataset.rvCropSide !== state.flipShow
    root.querySelector('.rv-flip-badge').textContent = port.querySelector(':scope > :not([hidden]) img').alt
    port.scrollTo(scrollLeft,scrollTop)
    lastRenderSig = renderSig()
  }

  function togglePulse() {
    if (state.flipTimer) {
      stopPulse()
      render()
      return
    }
    if (isReducedMotion()) {
      state.flipShow = state.flipShow === 'after' ? 'before' : 'after'
      setNotice('当前已开启减少动态效果，已改为手动切换。')
      render()
      return
    }
    state.flipTimer = setInterval(() => {
      if (destroyed || !root?.isConnected || state.compareMode !== 'flip') return stopPulse()
      if (document.hidden || state.cropMode || document.querySelector('.rv-modal-bg') || root.contains(document.activeElement) && document.activeElement.matches('input')) return
      flipLayers()
    }, 900)
    render()
  }

  function moveSelection(delta) {
    const pool = filteredItems()
    const list = pool.length ? pool : itemsList()
    if (!list.length) return
    const idx = list.findIndex((x) => x.id === state.selectedId)
    const nextIdx = idx < 0 ? 0 : Math.max(0, Math.min(list.length - 1, idx + delta))
    state.selectedId = list[nextIdx].id
    state.flipShow = 'after'
    state.cropMode = false
    state.highlightCropId = ''
    stopPulse()
    if (opts.standalone) location.hash = '#' + encodeURIComponent(state.selectedId)
    render()
  }

  async function submitDecision(status, note, advance = false) {
    const cur = itemsList().find((x) => x.id === state.selectedId)
    if (!cur || submitting) return
    submitting = true
    const key = stageKey
    const isReject = status === 'needs_work'
    const shouldAdvance = advance && state.autoNext
    // Compute next item BEFORE status update removes cur from unreviewed list (prevents index jump)
    const poolBefore = filteredItems()
    const curIdx = poolBefore.findIndex((x) => x.id === cur.id)
    const nextCandidateId =
      shouldAdvance && curIdx >= 0
        ? (poolBefore[curIdx + 1]?.id || poolBefore[curIdx - 1]?.id || '')
        : ''
    const undo = {
      kind: 'single',
      entries: [
        {
          id: cur.id,
          status: ['take','skip','needs_work'].includes(cur.status) ? cur.status : 'pending',
          note: cur.note || '',
          versionKey: cur.versionKey
        }
      ]
    }
    try {
      await savingNote
      const next = await transport.saveDecision({
        id: cur.id,
        status,
        note: String(note ?? ''),
        versionKey: cur.versionKey
      })
      drafts.delete(key)
      state.undoStack.push(undo)
      if (state.undoStack.length > 50) state.undoStack.shift()
      if (key === stageKey && shouldAdvance && nextCandidateId) state.selectedId = nextCandidateId
      updateData(next, { force: false })
      const label = isReject ? '已打回' : status === 'take' ? '已通过' : '已保存'
      let extra = ''
      let fbMd = ''
      let fbOk = false
      if (isReject && transport.sendFeedback) {
        try {
          const fb = await transport.sendFeedback({ itemIds: [cur.id], versionKey: cur.versionKey, recipient: 'auto' })
          fbMd = fb?.markdown || ''
          fbOk = Boolean(fb?.dispatched)
          if (fb?.dispatched) extra = ` · 已回传 ${fb.recipient || '白老板'} (${fb.messageId || 'OK'})`
          else if (fb?.feedbackPath) extra = ` · 已保存 MD（${fb.message || '未派发'}）`
        } catch {
          extra = ' · 返修包自动回传失败，请手动点复制 MD 或右上角返修包'
        }
      }
      setNotice(
        shouldAdvance && nextCandidateId
          ? `${label}，已切到下一条${extra}（⌘Z 可撤销）。`
          : `${label}${extra}（可在「打回」或筛选中随时查看）。`,
        isReject ? 9500 : 4500,
        isReject ? fbMd : ''
      )
    } catch (err) {
      setNotice(`保存失败：${err.message || '请重试。'}`)
    } finally {
      submitting = false
    }
  }

  async function runBatchDecision(ids, status, note = '') {
    const targets = itemsList().filter((it) => ids.includes(it.id))
    if (!targets.length) return
    if (status === 'auto_pass') {
      for (const it of targets) {
        await transport.updateAutoPass?.({ op: 'add', matchType: 'item', value: it.id, label: `${it.group} · ${it.title}` })
      }
      state.checkedIds.clear()
      const fresh = await transport.getState()
      updateData(fresh, { force: true })
      setNotice(`已将 ${targets.length} 项设为默认通过（免审归档）。`)
      return
    }
    const undo = {
      kind: 'batch',
      entries: targets.map((it) => ({
        id: it.id,
        status: ['take','skip','needs_work'].includes(it.status) ? it.status : 'pending',
        note: it.note || '',
        versionKey: it.versionKey
      }))
    }
    try {
      await savingNote
      const next = transport.saveBatch
        ? await transport.saveBatch({ entries: targets.map(t => ({id:t.id, versionKey:t.versionKey, status, note})) })
        : await transport.saveDecision({ id: targets[0].id, status, note, versionKey: targets[0].versionKey })
      state.undoStack.push(undo)
      if (state.undoStack.length > 50) state.undoStack.shift()
      state.checkedIds.clear()
      updateData(next, { force: true })
      setNotice(`已批量更新 ${targets.length} 项为「${STATUS_META[status]?.label || status}」（⌘Z 可整批撤销）。`)
    } catch {
      setNotice('批量更新失败，请重试。')
    }
  }

  async function undoLast() {
    const last = state.undoStack.pop()
    if (!last) return
    try {
      let next
      if (last.entries && last.entries.length > 1 && transport.saveBatch) {
        next = await transport.saveBatch({ entries: last.entries })
      } else if (last.entries && last.entries[0]) {
        const e = last.entries[0]
        next = await transport.saveDecision({ id: e.id, status: e.status || 'pending', note: e.note || '', versionKey: e.versionKey })
        state.selectedId = e.id
      }
      if (next) updateData(next, { force: true })
      setNotice(last.entries?.length > 1 ? `已整批撤销 ${last.entries.length} 项审批。` : '已撤销上次审批。')
    } catch {
      setNotice('撤销失败。')
    }
  }

  function openBatchRejectModal(ids, label) {
    const bg = document.createElement('div')
    bg.className = 'rv-modal-bg'
    bg.innerHTML = `<div class="rv-modal rv-modal-sm" role="dialog" aria-label="批量打回原因">
      <header><strong>批量打回 · ${esc(label)}（${ids.length} 项）</strong><button type="button" class="rv-btn" data-close>关闭</button></header>
      <div class="rv-modal-body">
        <label class="rv-field"><span>统一返修说明（选填）</span><textarea rows="3" data-batch-note placeholder="例如：整体留白与原图不符，请按 1:1 网格对齐"></textarea></label>
      </div>
      <footer>
        <button type="button" class="rv-btn" data-close>取消</button>
        <button type="button" class="rv-btn is-primary" data-confirm>确认打回 ${ids.length} 项</button>
      </footer>
    </div>`
    bg.onclick = (e) => {
      if (e.target === bg || e.target.closest('[data-close]')) bg.remove()
    }
    bg.querySelector('[data-confirm]').onclick = async () => {
      const note = bg.querySelector('[data-batch-note]').value.trim()
      bg.remove()
      await runBatchDecision(ids, 'needs_work', note)
    }
    document.body.append(bg)
    bg.querySelector('[data-batch-note]')?.focus()
  }

  function openCropConfirmModal({ itemId, versionKey, side, normRect, pxRect, dataUrl, timecode }) {
    const bg = document.createElement('div')
    bg.className = 'rv-modal-bg'
    bg.innerHTML = `<div class="rv-modal rv-modal-sm" role="dialog" aria-label="保存局部框选批注">
      <header><strong>保存局部框选批注${timecode ? ` @ ${esc(timecode)}` : ''}</strong><button type="button" class="rv-btn" data-close>取消</button></header>
      <div class="rv-modal-body">
        <div class="rv-crop-preview"><img src="${esc(dataUrl)}" alt="局部裁剪预览" /></div>
        <div class="rv-crop-meta">区域：(${pxRect.x}, ${pxRect.y}) · ${pxRect.w}×${pxRect.h}px · 侧：${esc(side)}</div>
        <label class="rv-field"><span>修改意见</span><textarea rows="3" data-crop-note placeholder="说明这里要怎么改…"></textarea></label>
      </div>
      <footer>
        <button type="button" class="rv-btn" data-close>取消</button>
        <button type="button" class="rv-btn is-primary" data-save-crop>保存裁剪图与批注</button>
      </footer>
    </div>`
    bg.onclick = (e) => {
      if (e.target === bg || e.target.closest('[data-close]')) bg.remove()
    }
    bg.querySelector('[data-save-crop]').onclick = async (ev) => {
      const btn = ev.currentTarget
      btn.disabled = true
      const note = bg.querySelector('[data-crop-note]').value.trim()
      try {
        const res = await transport.saveCrop({ itemId, versionKey, side, normRect, pxRect, dataUrl, note, timecode })
        if (res?.state) {
          state.highlightCropId = res.crop?.id || ''
          updateData(res.state, { force: true })
          setNotice(`已保存 #${res.crop?.idx || ''} 裁剪图（框选批注保持开启，可继续框选；按 Esc 或再点按钮关闭）。`)
        }
        bg.remove()
      } catch (err) {
        btn.disabled = false
        setNotice(`保存裁剪图失败：${String(err?.message || err)}`)
      }
    }
    document.body.append(bg)
    bg.querySelector('[data-crop-note]')?.focus()
  }

  function openVideoFrameCropModal(item, videoEl, side) {
    const vw = videoEl.videoWidth
    const vh = videoEl.videoHeight
    if (!vw || !vh) {
      setNotice('视频尚未加载完成，请稍候再截帧。')
      return
    }
    const timecode = fmtTimecode(videoEl.currentTime)
    const fullCanvas = document.createElement('canvas')
    fullCanvas.width = vw
    fullCanvas.height = vh
    const ctx = fullCanvas.getContext('2d')
    ctx.drawImage(videoEl, 0, 0, vw, vh)
    let fullUrl = ''
    try {
      fullUrl = fullCanvas.toDataURL('image/png')
    } catch {
      setNotice('无法抓取视频帧（请在大屏标签页中操作）。')
      return
    }

    const bg = document.createElement('div')
    bg.className = 'rv-modal-bg'
    bg.innerHTML = `<div class="rv-modal" role="dialog" aria-label="视频截帧局部框选">
      <header>
        <strong>视频截帧框选 · ${esc(timecode)}（${vw}×${vh}）</strong>
        <button type="button" class="rv-btn" data-close>关闭</button>
      </header>
      <div class="rv-modal-body">
        <p class="rv-hint">在下方静帧上直接拖拽框选需要修改的局部区域，或直接点「整帧批注」。</p>
        <div class="rv-frame-crop-host">
          <div class="rv-crop-surface is-crop-mode" data-frame-surface>
            <img src="${esc(fullUrl)}" alt="视频帧 ${esc(timecode)}" />
          </div>
        </div>
      </div>
      <footer>
        <button type="button" class="rv-btn" data-full-frame>整帧批注</button>
        <button type="button" class="rv-btn" data-close>取消</button>
      </footer>
    </div>`

    bg.onclick = (e) => {
      if (e.target === bg || e.target.closest('[data-close]')) bg.remove()
    }
    bg.querySelector('[data-full-frame]').onclick = () => {
      bg.remove()
      openCropConfirmModal({
        itemId: item.id,
        versionKey: item.versionKey,
        side,
        normRect: { x: 0, y: 0, w: 1, h: 1 },
        pxRect: { x: 0, y: 0, w: vw, h: vh },
        dataUrl: fullUrl,
        timecode
      })
    }
    const surface = bg.querySelector('[data-frame-surface]')
    bindCropSurface(surface, item, side, (cropPayload) => {
      bg.remove()
      openCropConfirmModal({ ...cropPayload, timecode })
    })
    document.body.append(bg)
  }

  function bindCropSurface(surface, cur, side, onCaptured) {
    let startX = 0
    let startY = 0
    let boxEl = null
    let imgBox = null
    let imgEl = null

    surface.addEventListener('pointerdown', (e) => {
      if (!surface.classList.contains('is-crop-mode')) return
      if (e.button !== 0) return
      imgEl = surface.querySelector('.rv-slider-after img') || surface.querySelector('img')
      if (!imgEl || !imgEl.naturalWidth) return
      e.preventDefault()
      e.stopPropagation()
      imgBox = getRenderedImageBox(imgEl)
      const surfRect = surface.getBoundingClientRect()
      startX = Math.max(imgBox.left, Math.min(imgBox.left + imgBox.width, e.clientX))
      startY = Math.max(imgBox.top, Math.min(imgBox.top + imgBox.height, e.clientY))
      boxEl = document.createElement('div')
      boxEl.className = 'rv-crop-draft'
      boxEl.style.left = `${100*(startX - surfRect.left)/surfRect.width}%`
      boxEl.style.top = `${100*(startY - surfRect.top)/surfRect.height}%`
      boxEl.style.width = '0px'
      boxEl.style.height = '0px'
      surface.append(boxEl)
      surface.setPointerCapture?.(e.pointerId)
    })

    surface.addEventListener('pointermove', (e) => {
      if (!boxEl || !imgBox) return
      const surfRect = surface.getBoundingClientRect()
      const cx = Math.max(imgBox.left, Math.min(imgBox.left + imgBox.width, e.clientX))
      const cy = Math.max(imgBox.top, Math.min(imgBox.top + imgBox.height, e.clientY))
      const l = Math.min(startX, cx)
      const t = Math.min(startY, cy)
      const w = Math.abs(cx - startX)
      const h = Math.abs(cy - startY)
      boxEl.style.left = `${100*(l - surfRect.left)/surfRect.width}%`
      boxEl.style.top = `${100*(t - surfRect.top)/surfRect.height}%`
      boxEl.style.width = `${100*w/surfRect.width}%`
      boxEl.style.height = `${100*h/surfRect.height}%`
    })

    const finish = (e) => {
      if (!boxEl || !imgBox || !imgEl) return
      const cx = Math.max(imgBox.left, Math.min(imgBox.left + imgBox.width, e.clientX))
      const cy = Math.max(imgBox.top, Math.min(imgBox.top + imgBox.height, e.clientY))
      const l = Math.min(startX, cx)
      const t = Math.min(startY, cy)
      const w = Math.abs(cx - startX)
      const h = Math.abs(cy - startY)
      boxEl.remove()
      boxEl = null
      if (w < 8 || h < 8 || !imgBox.width || !imgBox.height) return

      const normRect = {
        x: Math.max(0, Math.min(1, (l - imgBox.left) / imgBox.width)),
        y: Math.max(0, Math.min(1, (t - imgBox.top) / imgBox.height)),
        w: Math.min(1, w / imgBox.width),
        h: Math.min(1, h / imgBox.height)
      }
      const x = Math.min(imgBox.nw-1, Math.floor(normRect.x * imgBox.nw))
      const y = Math.min(imgBox.nh-1, Math.floor(normRect.y * imgBox.nh))
      const pxRect = {
        x, y,
        w: Math.min(imgBox.nw-x, Math.max(1, Math.round(normRect.w * imgBox.nw))),
        h: Math.min(imgBox.nh-y, Math.max(1, Math.round(normRect.h * imgBox.nh)))
      }
      const canvas = document.createElement('canvas')
      canvas.width = pxRect.w
      canvas.height = pxRect.h
      let dataUrl = ''
      try {
        canvas.getContext('2d').drawImage(imgEl, pxRect.x, pxRect.y, pxRect.w, pxRect.h, 0, 0, pxRect.w, pxRect.h)
        dataUrl = canvas.toDataURL('image/png')
      } catch {
        setNotice('无法裁剪该图（跨域限制，请点击「大屏审图」操作）。')
        return
      }
      canvas.width = canvas.height = 0
      if (!dataUrl.startsWith('data:image/png;base64,') || dataUrl.length>8*1024*1024) {
        setNotice('框选图过大，请缩小框选区域后再保存。')
        return
      }
      onCaptured({ itemId: cur.id, versionKey: cur.versionKey, side, normRect, pxRect, dataUrl })
    }

    surface.addEventListener('pointerup', finish)
    surface.addEventListener('pointercancel', () => {
      if (boxEl) {
        boxEl.remove()
        boxEl = null
      }
    })
  }

  function openReviewGuideModal() {
    const bg = document.createElement('div')
    bg.className = 'rv-modal-bg'
    bg.innerHTML = `<div class="rv-modal rv-modal-sm" role="dialog" aria-label="审核 3 步使用引导">
      <header><strong>审核 3 步快速引导</strong><button type="button" class="rv-btn" data-close>关闭</button></header>
      <div class="rv-modal-body">
        <p class="rv-hint">默认情况下所有过程图、视频与音频都静默收在「素材库」，不会刷红点打扰你。</p>
        <div class="rv-rule-list">
          <div class="rv-rule-row"><span><b>① 怎么触发待审</b><br/><small>三种方式任选：文件名加 <code>NEEDS_BOSS_REVIEW</code>（或 <code>items.json</code> 写 <code>needs_human_review: true</code>）、点「规则」配置关键词，或在「素材库」点「加入待批」。</small></span></div>
          <div class="rv-rule-row"><span><b>② 怎么对比与批注</b><br/><small>横屏自动上下分屏、竖屏左右并排；<code>side-by-side</code> 拼图直接可用滑块 <code>[2]</code> 与闪烁 <code>[3]</code>；按 <code>[C]</code> 拖拽即可框选局部裁剪 PNG 批注（视频支持截当前时间码帧）。</small></span></div>
          <div class="rv-rule-row"><span><b>③ 怎么拍板并返修</b><br/><small>按 <code>[T] 通过 / [S] 跳过 / [R] 打回</code>（或批注回车），自动切下一条；点顶部「返修包」一键复制/派发，也能导出聚类验收标准 <code>MD / JSON</code>。</small></span></div>
        </div>
      </div>
      <footer><button type="button" class="rv-btn is-primary" data-close>知道了</button></footer>
    </div>`
    bg.onclick = (e) => {
      if (e.target === bg || e.target.closest('[data-close]')) bg.remove()
    }
    document.body.append(bg)
  }

  function openSuggestionMailModal() {
    const email = 'a97652216@gmail.com'
    const ver = state.data?.version ? `v${state.data.version}` : ''
    const bg = document.createElement('div')
    bg.className = 'rv-modal-bg'
    bg.innerHTML = `<div class="rv-modal rv-modal-sm" role="dialog" aria-label="反馈与功能建议">
      <header><strong>反馈与功能建议（发至邮箱）</strong><button type="button" class="rv-btn" data-close>关闭</button></header>
      <div class="rv-modal-body">
        <p class="rv-hint">收件邮箱：<b>${email}</b>（点击发送后打开系统邮件客户端，核对后手动发送，零静默外传）</p>
        <label class="rv-field"><span>类型</span>
          <select data-sg-type>
            <option>功能建议</option>
            <option>界面优化</option>
            <option>问题反馈</option>
          </select>
        </label>
        <label class="rv-field"><span>标题</span><input type="text" data-sg-title placeholder="一句话描述建议或问题" /></label>
        <label class="rv-field"><span>详细说明</span><textarea rows="4" data-sg-body placeholder="写下你的想法，怎么改更顺手…"></textarea></label>
      </div>
      <footer>
        <button type="button" class="rv-btn" data-close>取消</button>
        <button type="button" class="rv-btn is-primary" data-sg-send>打开邮件发送</button>
      </footer>
    </div>`
    bg.onclick = (e) => {
      if (e.target === bg || e.target.closest('[data-close]')) bg.remove()
    }
    bg.querySelector('[data-sg-send]').onclick = () => {
      const tp = bg.querySelector('[data-sg-type]').value
      const title = bg.querySelector('[data-sg-title]').value.trim() || 'Beta Hub 改进建议'
      const body = bg.querySelector('[data-sg-body]').value.trim()
      const subject = `[Beta Hub ${ver} · ${tp}] ${title}`
      const href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body || title)}`
      window.open(href, '_blank', 'noopener')
      setNotice('已请求打开系统邮件客户端，请在邮件中确认发送。')
      bg.remove()
    }
    document.body.append(bg)
    bg.querySelector('[data-sg-title]')?.focus()
  }

  async function openAutoPassModal() {
    const optRules = state.data?.optIn?.rules || []
    const autoRules = state.data?.autoPass?.rules || []
    const bg = document.createElement('div')
    bg.className = 'rv-modal-bg'
    bg.innerHTML = `<div class="rv-modal rv-modal-sm" role="dialog" aria-label="审核规则管理">
      <header><strong>审核规则（默认不打扰）</strong><button type="button" class="rv-btn" data-close>关闭</button></header>
      <div class="rv-modal-body">
        <p class="rv-hint">默认情况下，扫描到的普通图片/音频/视频静默收在「素材库」，不会弹出待审红点。只有显式标记 <code>NEEDS_BOSS_REVIEW</code>、手动点「加入待批」或命中下方「需人工审核规则」的才会进入待批；已完成任务会自动清空待审标记。</p>
        <strong style="font-size:12px">① 需人工审核（命中则进入待批）</strong>
        <div class="rv-rule-add">
          <select data-opt-type>
            <option value="keyword">关键词</option>
            <option value="dir">父目录名</option>
            <option value="project">产品线</option>
          </select>
          <input type="text" data-opt-val placeholder="例如：最终审美 或 首屏定稿" />
          <button type="button" class="rv-btn is-primary" data-opt-submit>加入规则</button>
        </div>
        <div class="rv-rule-list">
          ${
            optRules.length
              ? optRules.map((r) => `<div class="rv-rule-row"><span><b>${esc(r.matchType)}</b> · ${esc(r.label || r.value)}</span><button type="button" class="rv-mini-btn is-reject" data-opt-rm="${esc(r.id)}">删除</button></div>`).join('')
              : '<div class="rv-hint">当前无自定义送审规则（仅接收显式标记与待决策事项）。</div>'
          }
        </div>
        <strong style="font-size:12px;margin-top:6px">② 自动免审归档规则</strong>
        <div class="rv-rule-add">
          <select data-rule-type>
            <option value="keyword">关键词</option>
            <option value="dir">父目录名</option>
            <option value="project">产品线</option>
          </select>
          <input type="text" data-rule-val placeholder="例如：regression 或 中间稿" />
          <button type="button" class="rv-btn" data-rule-submit>添加</button>
        </div>
        <div class="rv-rule-list">
          ${
            autoRules.length
              ? autoRules.map((r) => `<div class="rv-rule-row"><span><b>${esc(r.matchType)}</b> · ${esc(r.label || r.value)}</span><button type="button" class="rv-mini-btn is-reject" data-rule-rm="${esc(r.id)}">删除</button></div>`).join('')
              : '<div class="rv-hint">暂无额外免审规则。</div>'
          }
        </div>
      </div>
    </div>`
    bg.onclick = (e) => {
      if (e.target === bg || e.target.closest('[data-close]')) bg.remove()
    }
    bg.querySelector('[data-opt-submit]')?.addEventListener('click', async () => {
      const matchType = bg.querySelector('[data-opt-type]').value
      const value = bg.querySelector('[data-opt-val]').value.trim()
      if (!value) return
      const next = await transport.updateOptIn?.({ op: 'add_rule', matchType, value, label: `${matchType}: ${value}` })
      if (next) updateData(next, { force: true })
      bg.remove()
      void openAutoPassModal()
    })
    bg.querySelectorAll('[data-opt-rm]').forEach((btn) => {
      btn.onclick = async () => {
        const next = await transport.updateOptIn?.({ op: 'remove_rule', id: btn.dataset.optRm })
        if (next) updateData(next, { force: true })
        bg.remove()
        void openAutoPassModal()
      }
    })
    bg.querySelector('[data-rule-submit]').onclick = async () => {
      const matchType = bg.querySelector('[data-rule-type]').value
      const value = bg.querySelector('[data-rule-val]').value.trim()
      if (!value) return
      const next = await transport.updateAutoPass({ op: 'add', matchType, value, label: `${matchType}: ${value}` })
      updateData(next, { force: true })
      bg.remove()
      void openAutoPassModal()
    }
    bg.querySelectorAll('[data-rule-rm]').forEach((btn) => {
      btn.onclick = async () => {
        const next = await transport.updateAutoPass({ op: 'remove', id: btn.dataset.ruleRm })
        updateData(next, { force: true })
        bg.remove()
        void openAutoPassModal()
      }
    })
    document.body.append(bg)
  }

  async function openExportModal() {
    if (await savingNote === false) return
    const candidates = itemsList().filter((it) => it.status === 'needs_work' || (it.crops || []).length > 0)
    const bg = document.createElement('div')
    bg.className = 'rv-modal-bg'
    bg.innerHTML = `<div class="rv-modal" role="dialog" aria-label="汇总发送与导出返修包">
      <header><strong>汇总发送 / 导出返修包（${candidates.length} 条待改）</strong><button type="button" class="rv-btn" data-close>关闭</button></header>
      <div class="rv-modal-body">
        ${
          candidates.length
            ? `<div class="rv-fb-items">
                ${candidates
                  .map((it) => {
                    const crops = it.crops || []
                    return `<label class="rv-fb-item">
                      <input type="checkbox" data-fb-id="${esc(it.id)}" checked />
                      <div class="rv-fb-meta">
                        <b>${esc(it.group)} · ${esc(it.title)}</b>
                        <small>${esc(it.note || (crops.length ? `${crops.length} 处局部框选批注` : '打回修改'))}</small>
                        ${
                          crops.length
                            ? `<div class="rv-fb-crops">${crops
                                .map((c) => {
                                  const u = cropSrc(c)
                                  return `<span class="rv-fb-crop-tag">${u ? `<img src="${esc(u)}" alt="#${c.idx}" />` : ''}#${c.idx}${c.timecode ? ` @${esc(c.timecode)}` : ''} ${esc(c.note || '')}</span>`
                                })
                                .join('')}</div>`
                            : ''
                        }
                      </div>
                    </label>`
                  })
                  .join('')}
              </div>`
            : `<p class="rv-hint">当前暂无打回或带框选批注的条目，以下为完整审稿汇总：</p>`
        }
        <div class="rv-fb-dispatch">
          <label><span>发送对象：</span>
            <select data-fb-recipient>
              ${RECIPIENTS.map(([v, lbl]) => `<option value="${esc(v)}">${esc(lbl)}</option>`).join('')}
            </select>
          </label>
          <button type="button" class="rv-btn is-primary" data-fb-send>保存所选返修包</button>
          <button type="button" class="rv-btn" data-fb-standards>导出验收标准 (MD/JSON)</button>
          <button type="button" class="rv-btn" data-copy>一键复制 Markdown</button>
        </div>
        <div class="rv-fb-result" data-fb-result role="status"></div>
        <details class="rv-fb-raw"><summary>预览返修单原文（Markdown）</summary><pre data-fb-pre></pre></details>
      </div>
    </div>`

    bg.onclick = (e) => {
      if (e.target === bg || e.target.closest('[data-close]')) bg.remove()
    }
    const copy = bg.querySelector('[data-copy]')
    const send = bg.querySelector('[data-fb-send]')
    const pre = bg.querySelector('[data-fb-pre]')
    const result = bg.querySelector('[data-fb-result]')
    const recipientSelect = bg.querySelector('[data-fb-recipient]')
    recipientSelect.onchange = () => {
      send.textContent = recipientSelect.value === 'copy_only' ? '保存所选返修包' : '保存并发送返修包'
    }
    let scope
    let revision = 0
    let busy = false
    async function preview() {
      const request = ++revision
      copy.disabled = send.disabled = true
      pre.textContent = ''
      result.className = 'rv-fb-result'
      const ids = [...bg.querySelectorAll('[data-fb-id]:checked')].map(el => el.dataset.fbId)
      if (candidates.length && !ids.length) {
        result.textContent = '请至少勾选一条返修内容。'
        return
      }
      scope = candidates.length ? {itemIds:ids, versions:Object.fromEntries(candidates.map(i => [i.id,i.versionKey]))} : {}
      result.textContent = '正在生成预览…'
      try {
        const md = await transport.getExport(scope)
        if (request !== revision) return
        pre.textContent = md
        copy.disabled = send.disabled = !md || busy
        result.textContent = ids.length ? `已选 ${ids.length} 条，仅导出勾选内容。` : ''
      } catch (err) {
        if (request === revision) result.textContent = `生成失败：${err.message || '请刷新后重试'}`
      }
    }
    for (const el of bg.querySelectorAll('[data-fb-id]')) el.onchange = preview
    copy.onclick = () => copyMarkdown(pre.textContent, copy)
    void preview()
    bg.querySelector('[data-fb-standards]')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget
      btn.disabled = true
      const resEl = bg.querySelector('[data-fb-result]')
      resEl.textContent = '正在聚类生成验收标准 (MD/JSON)…'
      try {
        const res = await transport.exportStandards?.()
        if (res?.markdown) bg.querySelector('[data-fb-pre]').textContent = res.markdown
        resEl.textContent = res?.mdPath ? `已落盘验收标准：${res.mdPath}（与同名 .json），共 ${res.sampleCount || 0} 条样本。` : '当前环境暂不支持导出验收标准。'
        resEl.className = 'rv-fb-result is-ok'
        setNotice('已导出验收标准 (MD/JSON)。')
      } catch (err) {
        resEl.textContent = `导出失败：${String(err?.message || err)}`
        resEl.className = 'rv-fb-result is-err'
      } finally {
        btn.disabled = false
      }
    })
    send.onclick = async () => {
      const controls = bg.querySelectorAll('[data-fb-id], [data-copy], [data-fb-send], [data-fb-recipient]')
      busy = true
      for (const el of controls) el.disabled = true
      const recipient = bg.querySelector('[data-fb-recipient]').value
      const resEl = bg.querySelector('[data-fb-result]')
      resEl.textContent = '正在生成并落盘返修包…'
      try {
        const res = await transport.sendFeedback({ ...scope, recipient })
        if (res?.markdown) bg.querySelector('[data-fb-pre]').textContent = res.markdown
        resEl.textContent = res?.message || '已完成。'
        resEl.className = `rv-fb-result ${res?.ok === false ? 'is-err' : 'is-ok'}`
        setNotice(res?.message || '返修包已落盘。')
      } catch (err) {
        resEl.textContent = `处理失败：${String(err?.message || err)}`
        resEl.className = 'rv-fb-result is-err'
      } finally {
        busy = false
        for (const el of controls) el.disabled = false
      }
    }
    document.body.append(bg)
  }

  function bindSlider(el) {
    const after = el.querySelector('.rv-slider-after')
    const line = el.querySelector('.rv-slider-line')
    let dragging = false
    const setX = (clientX) => {
      const r = el.getBoundingClientRect()
      if (!r.width) return
      state.sliderPct = Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100))
      if (after) after.style.clipPath = `inset(0 0 0 ${state.sliderPct}%)`
      if (line) line.style.left = `${state.sliderPct}%`
    }
    el.addEventListener('pointerdown', (e) => {
      if (state.cropMode) return
      dragging = true
      el.setPointerCapture?.(e.pointerId)
      setX(e.clientX)
    })
    el.addEventListener('pointermove', (e) => {
      if (dragging && !state.cropMode) setX(e.clientX)
    })
    el.addEventListener('pointerup', () => {
      dragging = false
    })
    el.addEventListener('pointercancel', () => {
      dragging = false
    })
  }

  function changeZoom(mode, event) {
    const next = mode==='fit' ? 1 : mode==='double' ? 2 :
      Math.max(.5, Math.min(6, Math.round(state.zoom*100*(mode==='in'?1.25:.8))/100))
    if (state.zoom === next) return
    const anchors = [...root.querySelectorAll('.rv-viewport')].map(port => {
      const surface=port.querySelector(':scope > :not([hidden])')
      const r=surface.getBoundingClientRect(), box=port.getBoundingClientRect()
      const here=event && port.contains(event.target)
      const x=here?event.clientX:box.left+box.width/2
      const y=here?event.clientY:box.top+box.height/2
      return {port,surface,x,y,u:(x-r.left)/r.width,v:(y-r.top)/r.height}
    })
    state.zoom=next
    root.style.setProperty('--rv-zoom',next)
    root.querySelector('[data-rv-zoom="fit"]').textContent=`${Math.round(next*100)}%`
    for (const {port,surface,x,y,u,v} of anchors) {
      const r=surface.getBoundingClientRect()
      const zoom = port.currentCSSZoom || 1
      port.scrollBy((r.left+u*r.width-x)/zoom,(r.top+v*r.height-y)/zoom)
    }
  }

  function bindEvents(cur,scroll) {
    const search = root.querySelector('[data-rv-search]')
    if (search) {
      search.oninput = (e) => {
        state.search = e.target.value
        render()
        const refocused = root.querySelector('[data-rv-search]')
        if (refocused) {
          refocused.focus()
          refocused.setSelectionRange(state.search.length, state.search.length)
        }
      }
    }

    root.querySelector('[data-rv-clear-group]')?.addEventListener('click', () => {
      state.groupFilter = ''
      render()
    })

    root.querySelectorAll('[data-rv-mode-tab]').forEach((btn) => {
      btn.onclick = () => {
        state.viewMode = btn.dataset.rvModeTab === 'library' ? 'library' : 'queue'
        state.filter = state.viewMode === 'library' ? 'all' : 'unreviewed'
        ensureSelection()
        render()
      }
    })

    const filterSel = root.querySelector('[data-rv-filter-select]')
    if (filterSel) {
      filterSel.onchange = (e) => {
        state.filter = e.target.value
        render()
      }
    }

    root.querySelectorAll('[data-rv-include-optin]').forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation()
        const next = await transport.updateOptIn?.({ op: 'include_item', itemId: btn.dataset.rvIncludeOptin })
        if (next) updateData(next, { force: true })
        setNotice('已加入待批队列。')
      }
    })

    root.querySelectorAll('[data-rv-exclude-optin]').forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation()
        const next = await transport.updateOptIn?.({ op: 'exclude_item', itemId: btn.dataset.rvExcludeOptin })
        if (next) updateData(next, { force: true })
        setNotice('已移出待批，保留在素材库。')
      }
    })

    root.querySelectorAll('[data-rv-filter]').forEach((btn) => {
      btn.onclick = () => {
        state.filter = btn.dataset.rvFilter
        render()
      }
    })

    root.querySelectorAll('[data-rv-toggle-group]').forEach((btn) => {
      btn.onclick = () => {
        const g = btn.dataset.rvToggleGroup
        if (state.collapsedGroups.has(g)) state.collapsedGroups.delete(g)
        else state.collapsedGroups.add(g)
        saveCollapsedSet(state.collapsedGroups)
        render()
      }
    })

    root.querySelectorAll('[data-rv-grp-batch]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation()
        const g = btn.dataset.rvGrp
        const act = btn.dataset.rvGrpBatch
        const ids = filteredItems()
          .filter((it) => (it.group || '其他') === g)
          .map((it) => it.id)
        if (!ids.length) return
        if (act === 'needs_work') openBatchRejectModal(ids, g)
        else void runBatchDecision(ids, act, '')
      }
    })

    root.querySelectorAll('[data-rv-check]').forEach((cb) => {
      cb.onclick = (e) => e.stopPropagation()
      cb.onchange = (e) => {
        const id = cb.dataset.rvCheck
        if (e.target.checked) state.checkedIds.add(id)
        else state.checkedIds.delete(id)
        render()
      }
    })

    root.querySelectorAll('[data-rv-sel-batch]').forEach((btn) => {
      btn.onclick = () => {
        const act = btn.dataset.rvSelBatch
        if (act === 'clear') {
          state.checkedIds.clear()
          render()
          return
        }
        const ids = [...state.checkedIds]
        if (act === 'needs_work') openBatchRejectModal(ids, '已选条目')
        else void runBatchDecision(ids, act, '')
      }
    })

    root.querySelectorAll('[data-rv-select]').forEach((card) => {
      card.onclick = (e) => {
        if (e.target.closest('[data-rv-open],[data-rv-check],.rv-check-wrap,[data-rv-restore],[data-rv-autopass-item],[data-rv-include-optin],[data-rv-exclude-optin]')) return
        state.selectedId = card.dataset.rvSelect
        state.flipShow = 'after'
        state.cropMode = false
        state.highlightCropId = ''
        stopPulse()
        if (opts.standalone) location.hash = '#' + encodeURIComponent(state.selectedId)
        render()
      }
    })

    root.querySelectorAll('[data-rv-open]').forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation()
        const id = btn.dataset.rvOpen
        state.selectedId = id
        const res = await transport.openFull?.(id)
        if (res?.mode === 'zoom') {
          state.stageOpen = true
          opts.onFallbackZoom?.()
          setNotice('已切换为全宽放大审图模式。')
          render()
        } else if (res?.ok) {
          setNotice('已在 Orca 顶部标签栏打开大屏审图。')
          opts.onFullTabOpened?.()
        }
      }
    })

    root.querySelectorAll('[data-rv-restore]').forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation()
        const next = await transport.updateAutoPass?.({ op: 'restore_item', itemId: btn.dataset.rvRestore })
        if (next) updateData(next, { force: true })
        setNotice('已恢复到待审队列。')
      }
    })

    root.querySelectorAll('[data-rv-autopass-item]').forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation()
        const id = btn.dataset.rvAutopassItem
        const it = itemsList().find((x) => x.id === id)
        const next = await transport.updateAutoPass?.({
          op: 'add',
          matchType: 'item',
          value: id,
          label: it ? `${it.group} · ${it.title}` : id
        })
        if (next) updateData(next, { force: true })
        setNotice('已设为默认通过（免审归档），可在「已免审」随时恢复。')
      }
    })

    root.querySelectorAll('[data-rv-action]').forEach((btn) => {
      btn.onclick = async () => {
        const act = btn.dataset.rvAction
        if (act === 'refresh') {
          btn.disabled = true
          try {
            const next = await transport.refresh()
            updateData(next, { force: true })
            setNotice('已重新扫描成果目录。')
          } finally {
            btn.disabled = false
          }
        } else if (act === 'undo') {
          await undoLast()
        } else if (act === 'export') {
          await openExportModal()
        } else if (act === 'autopass-rules') {
          await openAutoPassModal()
        } else if (act === 'review-guide') {
          openReviewGuideModal()
        } else if (act === 'suggest-mail') {
          openSuggestionMailModal()
        } else if (act === 'expand-all') {
          state.collapsedGroups.clear()
          saveCollapsedSet(state.collapsedGroups)
          render()
        } else if (act === 'collapse-all') {
          const allGroups = new Set(itemsList().map((i) => i.group || '其他'))
          state.collapsedGroups = allGroups
          saveCollapsedSet(state.collapsedGroups)
          render()
        } else if (act === 'toggle-crop') {
          state.cropMode = !state.cropMode
          setNotice(state.cropMode ? '框选批注已开启：直接在图片上拖拽矩形框即可裁剪。' : '')
          render()
        } else if (act === 'open-full') {
          const res = await transport.openFull?.(state.selectedId || undefined)
          if (res?.mode === 'zoom') {
            state.stageOpen = true
            opts.onFallbackZoom?.()
            setNotice('宿主不支持 tab create，已平滑降级为全宽放大审图。')
            render()
          } else if (res?.ok) {
            setNotice('已在 Orca 顶部标签栏置顶打开大屏审图。')
            opts.onFullTabOpened?.()
          }
        } else if (act === 'move-window') {
          const res = await transport.moveWindow?.()
          setNotice(res?.ok ? '已移到独立窗口。' : '当前 Orca CLI 不支持移出独立窗口，已保留顶部标签页。')
        } else if (act === 'toggle-pulse') {
          togglePulse()
        }
      }
    })

    root.querySelectorAll('[data-rv-mode]').forEach((btn) => {
      btn.onclick = () => {
        const mode = btn.dataset.rvMode
        if (btn.disabled) {
          setNotice('纯单图无对比图；请使用左右拼接图或成对图。')
          return
        }
        state.compareMode = mode
        stopPulse()
        if (cur && isSplittableSbs(cur) && (mode === 'slider' || mode === 'flip')) {
          ensureSplitPair(cur)
        }
        render()
      }
    })

    root.querySelectorAll('[data-rv-layout]').forEach((btn) => {
      btn.onclick = () => {
        const next = btn.dataset.rvLayout
        if (next === 'auto' || next === 'stack' || next === 'side') {
          state.splitLayout = next
          render()
        }
      }
    })

    root.style.setProperty('--rv-zoom',state.zoom)
    // Detect natural aspect ratio for smart auto landscape-stack / portrait-side layout
    if (cur) {
      root.querySelectorAll('img[data-rv-stage]').forEach((img) => {
        const parts = (img.dataset.rvStage || '').split(':')
        const side = parts[parts.length - 1] || 'before'
        const ready = () => {
          if (!img.isConnected || !img.naturalWidth) return
          recordMediaDim(cur, side, img.naturalWidth, img.naturalHeight)
          const surface=img.closest('[data-rv-crop-side]')
          if (!surface || (surface.hasAttribute('data-rv-slider') && side==='before')) return
          surface.style.setProperty('--rv-ratio',img.naturalWidth/img.naturalHeight)
          const viewport=surface.parentElement
          const pos=scroll[[...root.querySelectorAll('.rv-viewport')].indexOf(viewport)]
          if(pos) viewport.scrollTo(...pos)
        }
        if (img.complete && img.naturalWidth) ready()
        else img.addEventListener('load',ready,{once:true})
      })
      root.querySelectorAll('video[data-rv-video]').forEach((vid) => {
        const side = vid.dataset.rvVideo || 'before'
        if (vid.videoWidth > 0) {
          recordMediaDim(cur, side, vid.videoWidth, vid.videoHeight)
        } else {
          vid.addEventListener('loadedmetadata', () => recordMediaDim(cur, side, vid.videoWidth, vid.videoHeight), { once: true })
        }
      })
    }

    const splitSlider = root.querySelector('[data-rv-split-ratio]')
    if (splitSlider && cur) {
      splitSlider.onchange = (e) => {
        state.splitRatio = Math.max(0.3, Math.min(0.7, Number(e.target.value) / 100))
        ensureSplitPair(cur)
        render()
      }
    }

    root.querySelectorAll('[data-rv-zoom]').forEach(btn => {
      btn.onclick = () => changeZoom(btn.dataset.rvZoom)
    })
    for (const viewport of root.querySelectorAll('.rv-viewport')) {
      viewport.addEventListener('wheel', ev => {
        if (!(ev.ctrlKey || ev.metaKey) || !ev.deltaY) return
        ev.preventDefault()
        changeZoom(ev.deltaY<0?'in':'out', ev)
      },{passive:false})
      viewport.ondblclick = ev => {
        if (!state.cropMode && !viewport.closest('.rv-flip') && !ev.target.closest('.rv-slider-line')) {
          changeZoom(state.zoom===1?'double':'fit',ev)
        }
      }
    }

    root.querySelectorAll('[data-rv-move]').forEach((btn) => {
      btn.onclick = () => moveSelection(Number(btn.dataset.rvMove))
    })

    root.querySelectorAll('[data-rv-act]').forEach((btn) => {
      btn.onclick = () => {
        const noteEl = root.querySelector('[data-rv-note]')
        // All explicit verdicts (including needs_work!) advance smoothly when Auto-next is enabled
        void submitDecision(btn.dataset.rvAct, noteEl ? noteEl.value : '', true)
      }
    })

    const noteEl = root.querySelector('[data-rv-note]')
    if (noteEl && cur) {
      const key = stageKey
      noteEl.oninput = () => drafts.set(key, noteEl.value)
      noteEl.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault()
          void submitDecision('needs_work', noteEl.value, true)
        }
      }
      const saveDraft = () => {
        if (!drafts.has(key)) return savingNote
        const note = drafts.get(key)
        const status = ['take','skip','needs_work'].includes(cur.status) ? cur.status : 'needs_work'
        savingNote = savingNote.then(async () => {
          const next = await transport.saveDecision({id:cur.id, status, note, versionKey:cur.versionKey})
          if (drafts.get(key) === note) drafts.delete(key)
          updateData(next)
          setNotice('批注已自动保存。')
          return true
        }).catch(() => {
          setNotice('批注保存失败，请刷新后重试。')
          return false
        })
        return savingNote
      }
      noteEl.onblur = e => {
        if (submitting || e.relatedTarget?.closest('[data-rv-act],[data-rv-copy],[data-rv-export]')) return
        void saveDraft()
      }
      root.querySelectorAll('[data-rv-copy],[data-rv-export]').forEach(btn => {
        btn.onclick = async e => {
          e.stopPropagation()
          btn.disabled = true
          try {
            if (await saveDraft() === false) return
            const cropId = btn.dataset.rvCopy || btn.dataset.rvExport
            const scope = {itemIds:[cur.id], versionKey:cur.versionKey, ...(cropId ? {cropId} : {})}
            if (btn.hasAttribute('data-rv-copy')) {
              await copyMarkdown(await transport.getExport(scope), btn)
            } else {
              const res = await transport.sendFeedback({...scope, recipient:'copy_only'})
              setNotice(`已导出到 ${res.feedbackPath}`, 8500, res.markdown)
            }
          } catch (err) {
            setNotice(`导出失败：${err.message || '请刷新后重试'}`)
          } finally {
            btn.disabled = false
          }
        }
      })
    }

    const autoEl = root.querySelector('[data-rv-autonext]')
    if (autoEl) {
      autoEl.onchange = () => {
        state.autoNext = Boolean(autoEl.checked)
      }
    }

    const sliderEl = root.querySelector('[data-rv-slider]')
    if (sliderEl) bindSlider(sliderEl)

    const flipEl = root.querySelector('[data-rv-flip]')
    if (flipEl) {
      flipEl.onclick = (e) => {
        if (state.cropMode || e.target.closest('[data-rv-action="toggle-pulse"],.rv-crop-box')) return
        flipLayers()
      }
    }

    // Bind pinpoint crop surfaces
    if (cur && state.cropMode) {
      root.querySelectorAll('.rv-crop-surface, .rv-slider.is-crop-mode').forEach((surf) => {
        const side = surf.dataset.rvCropSide || 'single'
        bindCropSurface(surf, cur, side, (payload) => openCropConfirmModal(payload))
      })
    }

    // Crop chip highlight & delete
    root.querySelectorAll('[data-rv-hi-crop]').forEach((el) => {
      el.onclick = (e) => {
        if (e.target.closest('button')) return
        const cid = el.dataset.rvHiCrop
        state.highlightCropId = state.highlightCropId === cid ? '' : cid
        render()
      }
    })
    root.querySelectorAll('[data-rv-del-crop]').forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation()
        if (!cur) return
        const res = await transport.deleteCrop?.({ itemId: cur.id, cropId: btn.dataset.rvDelCrop })
        if (res?.state) updateData(res.state, { force: true })
        setNotice('已删除该条局部裁剪批注。')
      }
    })

    // Video controls
    const videos = [...root.querySelectorAll('video[data-rv-video]')]
    videos.forEach((v) => {
      v.playbackRate = state.videoRate
      v.muted = state.videoMuted
    })
    root.querySelectorAll('[data-rv-vid]').forEach((btn) => {
      btn.onclick = () => {
        const act = btn.dataset.rvVid
        if (!videos.length) return
        if (act === 'play-toggle') {
          const paused = videos[0].paused
          videos.forEach((v) => {
            if (paused) void v.play().catch(() => {})
            else v.pause()
          })
        } else if (act === 'mute-toggle') {
          state.videoMuted = !state.videoMuted
          videos.forEach((v) => {
            v.muted = state.videoMuted
          })
          btn.textContent = state.videoMuted ? '🔇 已静音' : '🔊 有声'
        } else if (act === 'step-back' || act === 'step-fwd') {
          const delta = act === 'step-fwd' ? 1 / 30 : -1 / 30
          videos.forEach((v) => {
            v.pause()
            v.currentTime = Math.max(0, Math.min(v.duration || 99999, v.currentTime + delta))
          })
        } else if (act === 'capture-frame' && cur) {
          videos.forEach((v) => v.pause())
          const targetVideo = videos[videos.length - 1]
          openVideoFrameCropModal(cur, targetVideo, targetVideo.dataset.rvVideo || 'single')
        }
      }
    })
    root.querySelectorAll('[data-rv-vid-rate]').forEach((btn) => {
      btn.onclick = () => {
        state.videoRate = Number(btn.dataset.rvVidRate) || 1
        videos.forEach((v) => {
          v.playbackRate = state.videoRate
        })
        for (const option of root.querySelectorAll('[data-rv-vid-rate]')) option.classList.toggle('is-active',option===btn)
      }
    })
  }

  function handleKeydown(ev) {
    if (!root || !root.isConnected || destroyed) return
    if (ev.defaultPrevented || ev.isComposing || document.querySelector('dialog[open], .rv-modal-bg')) return
    if (!root.querySelector('.rv-stage-pane')?.getClientRects().length) return
    const target = ev.target
    const inInput = target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable]'))
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z' && !inInput) {
      ev.preventDefault()
      void undoLast()
      return
    }
    if (inInput || ev.ctrlKey || ev.metaKey || ev.altKey) return
    const k = ev.key.toLowerCase()
    const cur = itemsList().find((x) => x.id === state.selectedId)
    const noteEl = root.querySelector('[data-rv-note]')
    if (cur?.mediaType==='ui' && ['+','=','-','0'].includes(k)) {
      ev.preventDefault()
      changeZoom(k==='0'?'fit':k==='-'?'out':'in')
    } else if (k === 'c' && cur) {
      ev.preventDefault()
      if (cur.mediaType === 'video') {
        const vids = [...root.querySelectorAll('video[data-rv-video]')]
        if (vids.length) {
          vids.forEach((v) => v.pause())
          const tv = vids[vids.length - 1]
          openVideoFrameCropModal(cur, tv, tv.dataset.rvVideo || 'single')
        }
      } else if (cur.mediaType === 'ui') {
        state.cropMode = !state.cropMode
        setNotice(state.cropMode ? '框选批注已开启：拖拽矩形框选。' : '')
        render()
      }
    } else if (k === '1' && cur && cur.mediaType === 'ui') {
      ev.preventDefault()
      state.compareMode = 'sbs'
      stopPulse()
      render()
    } else if (k === '2' && cur && (cur.after || isSplittableSbs(cur)) && cur.mediaType === 'ui') {
      ev.preventDefault()
      state.compareMode = 'slider'
      stopPulse()
      if (isSplittableSbs(cur)) ensureSplitPair(cur)
      render()
    } else if ((k === '3' || ev.key === ' ') && cur && (cur.after || isSplittableSbs(cur)) && cur.mediaType === 'ui') {
      ev.preventDefault()
      if (state.compareMode !== 'flip') {
        state.compareMode = 'flip'
        if (isSplittableSbs(cur)) ensureSplitPair(cur)
        render()
      } else if (!state.cropMode) flipLayers()
    } else if (ev.key === 'ArrowLeft' && cur?.mediaType === 'video') {
      ev.preventDefault()
      root.querySelector('[data-rv-vid="step-back"]')?.click()
    } else if (ev.key === 'ArrowRight' && cur?.mediaType === 'video') {
      ev.preventDefault()
      root.querySelector('[data-rv-vid="step-fwd"]')?.click()
    } else if (k === 't' && cur) {
      ev.preventDefault()
      void submitDecision('take', noteEl?.value || '', true)
    } else if (k === 's' && cur) {
      ev.preventDefault()
      void submitDecision('skip', noteEl?.value || '', true)
    } else if (k === 'r' && cur) {
      ev.preventDefault()
      void submitDecision('needs_work', noteEl?.value || '', true)
    } else if (ev.key === 'ArrowDown' || k === 'j') {
      ev.preventDefault()
      moveSelection(1)
    } else if (ev.key === 'ArrowUp' || k === 'k') {
      ev.preventDefault()
      moveSelection(-1)
    }
  }

  function mount(container) {
    if (root === container && container.dataset.rvMounted === '1') return
    root = container
    root.dataset.rvMounted = '1'
    render()
  }

  function setMediaFilter(mediaType) {
    const next = ['all', 'ui', 'video', 'other'].includes(mediaType) ? mediaType : 'all'
    if (state.mediaFilter === next) return
    state.mediaFilter = next
    ensureSelection()
    if (root) render()
  }

  function setGroupFilter(groupName) {
    state.groupFilter = String(groupName || '')
    if (state.groupFilter) state.collapsedGroups.delete(state.groupFilter)
    ensureSelection()
    if (root) render()
  }

  function unmount() {
    stopPulse()
    clearTimeout(noticeTimer)
    thumbGeneration++
    thumbObserver?.disconnect()
    thumbObserver = resumeThumbs = null
    visibleThumbs.clear()
    state.thumbs.clear()
    releaseImages()
    stageKey = ''
    if (root) {
      delete root.dataset.rvMounted
      root.replaceChildren()
      root=null
    }
  }

  function destroy() {
    destroyed = true
    unmount()
    document.removeEventListener('keydown', handleKeydown)
  }

  document.addEventListener('keydown', handleKeydown)

  return {
    mount,
    unmount,
    updateData,
    render,
    setMediaFilter,
    setGroupFilter,
    destroy,
    getState: () => state
  }
}

export async function mountReviewApp(container, transport, opts = {}) {
  const ctrl = createReviewController(transport, opts)
  ctrl.mount(container)
  try {
    const initial = await transport.getState()
    ctrl.updateData(initial, { force: true })
  } catch {
    container.innerHTML = '<div class="rv-empty">无法读取动态审稿数据，请刷新重试。</div>'
  }
  return ctrl
}

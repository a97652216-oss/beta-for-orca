import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, symlink, utimes, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  scanReviewDirectories,
  validateSafeImagePath,
  decorateReviewItems,
  computeReviewStats,
  exportDecisionsMarkdown,
  parseReviewDirs,
  classifyProject,
  ReviewService,
  REVIEW_DECISIONS_STORAGE_KEY
} from './review'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
// Tiny valid 1x1 PNG bytes
const MINI_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)
const MINI_PNG_DATA_URL = 'data:image/png;base64,' + MINI_PNG.toString('base64')

function makeStore(init: Record<string, unknown> = {}) {
  const map = new Map<string, unknown>(Object.entries(init))
  return {
    map,
    get: async (k: string) => map.get(k),
    set: async (k: string, v: unknown) => {
      map.set(k, v)
    }
  }
}

test('review: parseReviewDirs supports default, custom comma-separated, and empty disable', () => {
  const def = parseReviewDirs(undefined, '/Users/tester')
  assert.equal(def.length, 2)
  assert.equal(def[0], '/Users/tester/Downloads/交付')
  assert.equal(def[1], '/Users/tester/.orca/bots/bot-3/inbox')

  assert.deepEqual(parseReviewDirs('', '/Users/tester'), [])
  assert.deepEqual(parseReviewDirs('   ', '/Users/tester'), [])
  assert.deepEqual(parseReviewDirs('~/a, /tmp/b, ~/a', '/Users/tester'), ['/Users/tester/a', '/tmp/b'])
})

test('review: path boundary check blocks traversal and symlink escapes', async () => {
  const base = await mkdtemp(join(tmpdir(), 'beta-rv-bound-'))
  const allowed = join(base, 'allowed')
  const outside = join(base, 'outside')
  await mkdir(allowed, { recursive: true })
  await mkdir(outside, { recursive: true })

  const secretImg = join(outside, 'secret.png')
  await writeFile(secretImg, MINI_PNG)
  const linkPath = join(allowed, 'side-by-side-escape.png')
  await symlink(secretImg, linkPath)

  try {
    const checkDirect = await validateSafeImagePath(secretImg, [allowed])
    assert.equal(checkDirect.ok, false)
    if (!checkDirect.ok) assert.equal(checkDirect.reason, 'outside')

    const checkLink = await validateSafeImagePath(linkPath, [allowed])
    assert.equal(checkLink.ok, false)
    if (!checkLink.ok) assert.equal(checkLink.reason, 'outside')

    const scan = await scanReviewDirectories([allowed])
    assert.equal(scan.items.length, 0)
    assert.equal(scan.skippedOutside.length, 1)
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('review: auto-discovers side-by-side, all pair patterns, video & audio, skips backup dirs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'beta-rv-scan-'))
  const dirZhihe = join(root, '知核-4.174')
  const dirTanqiu = join(root, '探求-UI')
  const dirYingzhao = join(root, '映照')
  const dirBeta = join(root, 'Beta-Hub-1.1.0')
  const dirBackup = join(root, 'Beta-Hub-备份-回退')
  const dirNodeModules = join(root, 'node_modules', 'pkg')
  const dirManifest = join(root, 'UI-Review-demo')

  await Promise.all([
    mkdir(dirZhihe, { recursive: true }),
    mkdir(dirTanqiu, { recursive: true }),
    mkdir(dirYingzhao, { recursive: true }),
    mkdir(dirBeta, { recursive: true }),
    mkdir(dirBackup, { recursive: true }),
    mkdir(dirNodeModules, { recursive: true }),
    mkdir(join(dirManifest, 'images'), { recursive: true })
  ])

  try {
    // side-by-side + mp4 (1.1.0 discovers video!) + wav audio
    await writeFile(join(dirZhihe, 'side-by-side-home.png'), MINI_PNG)
    await writeFile(join(dirZhihe, 'recording.mp4'), Buffer.from('0123456789abcdef'.repeat(64)))
    await writeFile(join(dirZhihe, 'voiceover.wav'), Buffer.alloc(512))

    // before/after pair
    await writeFile(join(dirTanqiu, 'card_before.png'), MINI_PNG)
    await writeFile(join(dirTanqiu, 'card_after.png'), MINI_PNG)

    // mistWhite/inkBlack pair
    await writeFile(join(dirZhihe, 'theme-mistWhite.png'), MINI_PNG)
    await writeFile(join(dirZhihe, 'theme-inkBlack.png'), MINI_PNG)

    // 1440x900/1280x800 pair
    await writeFile(join(dirYingzhao, 'desk-1440x900.png'), MINI_PNG)
    await writeFile(join(dirYingzhao, 'desk-1280x800.png'), MINI_PNG)

    // afterglow/gold-dark pair
    await writeFile(join(dirBeta, 'hero_afterglow.png'), MINI_PNG)
    await writeFile(join(dirBeta, 'hero_gold-dark.png'), MINI_PNG)

    // Skipped dirs
    await writeFile(join(dirBackup, 'side-by-side-old.png'), MINI_PNG)
    await writeFile(join(dirNodeModules, 'side-by-side-nm.png'), MINI_PNG)

    // UI-Review*/items.json manifest
    await writeFile(join(dirManifest, 'images', 'm_b.png'), MINI_PNG)
    await writeFile(join(dirManifest, 'images', 'm_a.png'), MINI_PNG)
    await writeFile(
      join(dirManifest, 'items.json'),
      JSON.stringify({
        title: '造物审图',
        items: [{ id: 'zw-01', group: '造物', title: '首页卡片', before: 'm_b.png', after: 'm_a.png' }]
      }),
      'utf8'
    )

    const scan = await scanReviewDirectories([root])
    assert.equal(scan.items.length, 8)

    const groups = new Set(scan.items.map((i) => i.group))
    assert.ok(groups.has('知核'))
    assert.ok(groups.has('探求'))
    assert.ok(groups.has('映照'))
    assert.ok(groups.has('Beta Hub'))
    assert.ok(groups.has('造物'))

    assert.equal(scan.items.filter((i) => i.kind === 'sbs_single').length, 1)
    assert.equal(scan.items.filter((i) => i.kind === 'pair').length, 4)
    assert.equal(scan.items.filter((i) => i.kind === 'manifest').length, 1)
    assert.equal(scan.items.filter((i) => i.kind === 'video_single').length, 1)
    assert.equal(scan.items.filter((i) => i.kind === 'audio_single').length, 1)
    assert.equal(classifyProject('/tmp/foo-bar/shot.png'), '其他')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('review: image mtime update resets verdict to stale while preserving historyNote (when opted in)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'beta-rv-stale-'))
  const img = join(root, '知核-side-by-side-NEEDS_BOSS_REVIEW.png')
  await writeFile(img, MINI_PNG)
  try {
    const t1 = new Date('2026-12-20T10:00:00Z')
    await utimes(img, t1, t1)

    const scan1 = await scanReviewDirectories([root])
    assert.equal(scan1.items.length, 1)
    assert.equal(scan1.items[0].explicitReview, true)
    const item1 = scan1.items[0]

    const store = makeStore()
    const svc = new ReviewService({
      storage: store,
      getDirs: async () => [root],
      panelDir: join(rootDir, 'panel'),
      now: () => Date.parse('2026-12-20T10:05:00Z')
    })

    await svc.getState({ forceScan: true })
    const afterTake = await svc.saveDecision({ id: item1.id, status: 'take', note: '旧版已通过', versionKey: item1.versionKey })
    assert.equal(afterTake.items[0].status, 'take')
    assert.equal(afterTake.stats.take, 1)
    assert.ok(store.map.has(REVIEW_DECISIONS_STORAGE_KEY))

    const t2 = new Date('2026-12-20T12:00:00Z')
    await utimes(img, t2, t2)

    const refreshed = await svc.refresh()
    assert.equal(refreshed.items[0].status, 'stale')
    assert.equal(refreshed.items[0].historyNote, '旧版已通过')
    assert.equal(refreshed.stats.stale, 1)
    assert.equal(refreshed.stats.unreviewed, 1)

    await svc.stop()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('review: oversize image limit rejects huge files safely', async () => {
  const root = await mkdtemp(join(tmpdir(), 'beta-rv-big-'))
  const img = join(root, 'side-by-side-huge.png')
  await writeFile(img, Buffer.alloc(2048))
  try {
    const scan = await scanReviewDirectories([root], { maxImageBytes: 1024 })
    assert.equal(scan.items.length, 0)
    assert.equal(scan.skippedOversize.length, 1)
    assert.equal(scan.skippedOversize[0].size, 2048)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('review: exportDecisionsMarkdown contains project, filenames, abs path, verdict, note, timestamp', async () => {
  const root = await mkdtemp(join(tmpdir(), 'beta-rv-md-'))
  const b = join(root, '探求_before.png')
  const a = join(root, '探求_after.png')
  await writeFile(b, MINI_PNG)
  await writeFile(a, MINI_PNG)
  try {
    const scan = await scanReviewDirectories([root])
    const item = scan.items[0]
    const decorated = decorateReviewItems(
      scan.items,
      {
        [item.id]: {
          status: 'needs_work',
          note: '间距偏紧，需要放宽 4px',
          updatedAt: Date.parse('2026-12-21T03:00:00Z'),
          versionKey: item.versionKey
        }
      },
      {},
      { rules: [], exemptIds: [] },
      { rules: [], includeIds: [item.id], excludedIds: [] }
    )
    const stats = computeReviewStats(decorated)
    assert.equal(stats.needs_work, 1)

    const md = exportDecisionsMarkdown(decorated, Date.parse('2026-12-21T03:10:00Z'))
    assert.match(md, /# UI \/ 视频动态审稿返修单/)
    assert.match(md, /\[打回\] 探求/)
    assert.match(md, /探求_before\.png ↔ 探求_after\.png/)
    assert.match(md, new RegExp(b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    assert.match(md, /间距偏紧，需要放宽 4px/)
    assert.match(md, /2026-12-21 03:00:00/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('review: HTTP server enforces token, Range 206/416 video streaming, crops, batch undo, autopass & feedback dispatch', async () => {
  const base = await mkdtemp(join(tmpdir(), 'beta-rv-110-'))
  const root = join(base, 'work')
  const fbRoot = join(base, 'feedback')
  await mkdir(join(root, '知核-4.174'), { recursive: true })
  await mkdir(join(root, '造物-T2'), { recursive: true })

  const img1 = join(root, '知核-4.174', 'side-by-side-bento.png')
  const img2 = join(root, '知核-4.174', 'side-by-side-regression.png')
  const vid1 = join(root, '造物-T2', 'template-t2.mp4')
  const vidBytes = Buffer.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.repeat(20))
  await writeFile(img1, MINI_PNG)
  await writeFile(img2, MINI_PNG)
  await writeFile(vid1, vidBytes)

  const cliCalls: string[][] = []
  const store = makeStore()
  const svc = new ReviewService({
    storage: store,
    getDirs: async () => [root],
    panelDir: join(rootDir, 'panel'),
    feedbackRootDir: fbRoot,
    execCli: async (args) => {
      cliCalls.push(args)
      if (args[0] === 'orchestration' && args[1] === 'send') {
        if (args.includes('bot:fail')) throw new Error('mock network error')
        return 'messageId=msg_mock_110_ok'
      }
      return '{}'
    }
  })

  try {
    const init = await svc.getState({ forceScan: true })
    assert.equal(init.items.length, 3)
    const { url, port } = await svc.ensureServer()
    const token = new URL(url).searchParams.get('t')!
    const origin = 'http' + '://127.0.0.1:' + port

    // 1. Token guard
    assert.equal((await fetch(origin + '/api/state')).status, 403)

    // 2. Range 206 and 416 streaming for video
    const videoItem = init.items.find((i) => i.mediaType === 'video')!
    const r206 = await fetch(`${origin}/media/${encodeURIComponent(videoItem.id)}/before?t=${encodeURIComponent(token)}`, {
      headers: { Range: 'bytes=10-25' }
    })
    assert.equal(r206.status, 206)
    assert.equal(r206.headers.get('content-range'), `bytes 10-25/${vidBytes.length}`)
    const sliceBuf = Buffer.from(await r206.arrayBuffer())
    assert.equal(sliceBuf.toString('utf8'), vidBytes.subarray(10, 26).toString('utf8'))

    const r416 = await fetch(`${origin}/media/${encodeURIComponent(videoItem.id)}/before?t=${encodeURIComponent(token)}`, {
      headers: { Range: `bytes=${vidBytes.length + 10}-${vidBytes.length + 20}` }
    })
    assert.equal(r416.status, 416)

    // 3. Default opt-in: all 3 plain scanned files stay in library (unreviewed === 0!)
    assert.equal(init.stats.unreviewed, 0)
    assert.equal(init.stats.library, 3)

    // 3b. Opt-in via include_item + batch approve + batch undo
    const uiItems = init.items.filter((i) => i.mediaType === 'ui')
    for (const u of uiItems) await svc.updateOptIn({ op: 'include_item', itemId: u.id })
    const afterOpt = await svc.getState({ forceScan: false })
    assert.equal(afterOpt.stats.unreviewed, 2)

    const afterBatch = await svc.saveBatchDecision({
      ids: uiItems.map((i) => i.id),
      status: 'take',
      note: '整组通过'
    })
    assert.equal(afterBatch.stats.take, 2)
    const afterUndo = await svc.saveBatchDecision({
      entries: uiItems.map((i) => ({ id: i.id, status: 'pending', note: '', versionKey: i.versionKey }))
    })
    assert.equal(afterUndo.stats.take, 0)
    assert.equal(afterUndo.stats.pending, 2)

    // 4. Pinpoint crop PNG save + invalid header reject + HTTP fetch + delete
    await assert.rejects(
      () =>
        svc.saveAnnotationCrop({
          itemId: videoItem.id,
          side: 'single',
          dataUrl: 'data:image/png;base64,' + Buffer.from('not-a-png').toString('base64')
        }),
      /Invalid PNG header/
    )

    const savedCrop = await svc.saveAnnotationCrop({
      itemId: videoItem.id,
      side: 'single',
      normRect: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
      pxRect: { x: 100, y: 200, w: 300, h: 400 },
      note: '字幕偏右 12px',
      timecode: '00:18.567',
      dataUrl: MINI_PNG_DATA_URL
    })
    assert.equal(savedCrop.ok, true)
    assert.equal(savedCrop.crop.idx, 1)
    assert.equal(savedCrop.crop.timecode, '00:18.567')
    assert.ok(savedCrop.crop.cropPath.startsWith(join(fbRoot, 'crops')))

    const cropHttp = await fetch(`${origin}/crop/${encodeURIComponent(savedCrop.crop.id)}?t=${encodeURIComponent(token)}`)
    assert.equal(cropHttp.status, 200)
    assert.equal(cropHttp.headers.get('content-type'), 'image/png')

    // 5. Auto-pass rule + restore stays exempt across refresh; completed task auto-clears pending flag
    const regItem = uiItems.find((i) => i.before.name.includes('regression'))!
    await svc.updateOptIn({ op: 'exclude_item', itemId: regItem.id })
    const afterRule = await svc.updateAutoPass({ op: 'add', matchType: 'keyword', value: 'regression', label: '技术回归' })
    assert.equal(afterRule.items.find((i) => i.id === regItem.id)?.status, 'auto_pass')
    assert.equal(afterRule.stats.auto_pass, 1)

    const afterRestore = await svc.updateAutoPass({ op: 'restore_item', itemId: regItem.id })
    assert.equal(afterRestore.items.find((i) => i.id === regItem.id)?.status, 'library')

    const afterDone = await svc.getState({ forceScan: false, completedTitles: ['知核-4.174'] })
    assert.equal(afterDone.items.find((i) => i.id === regItem.id)?.status, 'auto_archived')
    assert.equal(afterDone.stats.archived, 1)
    assert.equal(afterDone.items.find((i) => i.id === regItem.id)?.inQueue, false)

    // 6. Feedback bundle disk write + mock orchestration send (success & failure)
    const fbCopy = await svc.sendFeedbackBundle({ itemIds: [videoItem.id], recipient: 'copy_only' })
    assert.equal(fbCopy.ok, true)
    assert.equal(fbCopy.dispatched, false)
    assert.match(fbCopy.markdown, /00:18\.567/)
    assert.match(fbCopy.markdown, /字幕偏右 12px/)
    assert.match(fbCopy.markdown, /100, 200, 300×400/)
    const diskMd = await readFile(fbCopy.feedbackPath, 'utf8')
    assert.equal(diskMd, fbCopy.markdown)

    const fbSent = await svc.sendFeedbackBundle({ itemIds: [videoItem.id], recipient: 'bot:白老板 ·  总调度' })
    assert.equal(fbSent.ok, true)
    assert.equal(fbSent.dispatched, true)
    assert.equal(fbSent.messageId, 'msg_mock_110_ok')
    assert.ok(cliCalls.some((c) => c[0] === 'orchestration' && c[1] === 'send'))

    const fbFail = await svc.sendFeedbackBundle({ itemIds: [videoItem.id], recipient: 'bot:fail' })
    assert.equal(fbFail.ok, false)
    assert.equal(fbFail.dispatched, false)

    // Delete crop
    const afterDel = await svc.deleteAnnotationCrop({ itemId: videoItem.id, cropId: savedCrop.crop.id })
    assert.equal(afterDel.state.items.find((i) => i.id === videoItem.id)?.crops.length, 0)
  } finally {
    await svc.stop()
    await rm(base, { recursive: true, force: true })
  }
})

test('review: 1.1.1 manifest, opt-in default quiet, narrow CSS height fix, 4-tab nav & 35-workspace overview', async () => {
  const manifest = JSON.parse(await readFile(join(rootDir, 'orca-plugin.json'), 'utf8'))
  assert.equal(manifest.version, '1.2.2')
  assert.equal(manifest.publisher, 'a97652216-oss')
  assert.equal(manifest.id, 'regia-beta')
  const keys = manifest.contributes.settings.map((s: any) => s.key)
  assert.ok(keys.includes('reviewDirs'))

  // Ensure narrow sidebar .rv-body / .rv-list do NOT collapse to height 0 (no flex: 1 1 0 in base rule)
  const css = await readFile(join(rootDir, 'panel', 'review.css'), 'utf8')
  const baseBody = css.match(/\.rv-body\s*\{([^}]*)\}/)
  assert.ok(baseBody && !/flex:\s*1\s+1\s+0/.test(baseBody[1]))
  const baseList = css.match(/\.rv-list\s*\{([^}]*)\}/)
  assert.ok(baseList && !/flex:\s*1\s+1\s+0/.test(baseList[1]))

  const indexHtml = await readFile(join(rootDir, 'panel', 'index.html'), 'utf8')
  assert.match(indexHtml, /data-theme="orca"/)

  const visteMod = await import('../panel/viste.js')
  assert.deepEqual(
    visteMod.navigation.map((x: string[]) => x[0]),
    ['panoramica', 'pending', 'doing', 'completed']
  )

  const orgMod = await import('../panel/organization.js')
  const synthMatrix = Array.from({ length: 35 }, (_, idx) => {
    const names = ['知核', '造物', '探求', '映照', 'Beta Hub', '其他工具', '旧入口']
    const base = names[idx % names.length]
    return {
      key: `ws-${idx}`,
      projectKey: `pk-${idx}`,
      project: `0${(idx % 5) + 1}-0${(idx % 4) + 1} ${base}-${idx}`,
      action: idx === 0 ? '知核 Bento 1:1 精修' : '待命',
      state: idx === 0 ? 'working' : 'idle',
      owner: idx % 3 === 0 ? 'b1' : '',
      started: idx === 0 ? Date.now() - 60_000 : null
    }
  })
  const html = orgMod.organization(
    { matrix: synthMatrix, catalog: [], staleProjects: [], board: { sessions: [], pending: [] }, fonti: { cli: { ok: true } } },
    [{ id: 'b1', nome: '白老板 · 总调度', emoji: '🧭' }],
    synthMatrix,
    Date.now(),
    { layout: {}, data: { pending: [] }, reviewByGroup: { 知核: 3, 造物: 2 } },
    { e: (s: string) => s, ritratto: () => '', suaDi: () => null, durata: () => '1分钟', boss: '' }
  )
  assert.match(html, /产品线一览/)
  assert.match(html, /查看全部空闲与历史工作区/)
  assert.match(html, /去审图 \(3\)/)
  assert.ok(!html.includes('派工待同步'))
  assert.ok(!html.includes('来源未知'))
})

test('review: 1.1.2 acceptance standards clustering + optional AI pre-review loading', async () => {
  const base = await mkdtemp(join(tmpdir(), 'beta-rv-112-'))
  const dir = join(base, '造物-T2')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'side-by-side-t2.png'), MINI_PNG)
  await writeFile(
    join(dir, 'ai-prereview.json'),
    JSON.stringify({ verdict: 'FAIL', summary: '没有声音且模板偏暗', matchedRules: ['音频与配音', '视觉模板'] }),
    'utf8'
  )
  const store = makeStore()
  const svc = new ReviewService({
    storage: store,
    getDirs: async () => [base],
    panelDir: join(rootDir, 'panel'),
    feedbackRootDir: join(base, 'fb')
  })
  try {
    const st = await svc.getState({ forceScan: true })
    assert.equal(st.items.length, 1)
    assert.equal(st.items[0].aiReview?.verdict, 'FAIL')
    assert.match(st.items[0].aiReview?.summary || '', /没有声音/)

    await svc.saveDecision({ id: st.items[0].id, status: 'needs_work', note: '模板太丑了 没有声音', versionKey: st.items[0].versionKey })
    const exp = await svc.exportAcceptanceStandards()
    assert.equal(exp.ok, true)
    assert.equal(exp.sampleCount, 1)
    assert.match(exp.markdown, /视觉模板与审美/)
    assert.match(exp.markdown, /模板太丑了 没有声音/)
    const parsedJson = JSON.parse(await readFile(exp.jsonPath, 'utf8'))
    assert.equal(parsedJson.sampleCount, 1)
  } finally {
    await svc.stop()
    await rm(base, { recursive: true, force: true })
  }
})

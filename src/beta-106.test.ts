import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, cp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyCompanionSources, companionHashes } from './orbInstaller'
import { migrateLegacyStorage, MIGRATION_MARKER } from './storageMigration'
import { projectCatalog } from './matrix'
import { arrange, identity } from '../panel/layout.js'
import { ownerGrid, mergedProjectRows, isProjectReadFailed, projectGroups, organization } from '../panel/organization.js'
import { describeOrbDetail } from '../panel/orb.js'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const companionDir = join(rootDir, 'companion')

test('1.0.6 Fix 1: bundled companion passes full 8-file SHA-256 verification and reports real diagnostics on failure', async () => {
  assert.equal(Object.keys(companionHashes).length, 8)
  const ok = await verifyCompanionSources([companionDir])
  assert.equal(ok.ok, true)
  if (ok.ok) assert.equal(ok.files.size, 8)

  const missingDir = await verifyCompanionSources([join(tmpdir(), 'non-existent-companion-' + Date.now())])
  assert.deepEqual(missingDir, { ok: false, detail: 'missing_dir' })
  assert.match(describeOrbDetail(missingDir.detail), /companion/)

  const temp = await mkdtemp(join(tmpdir(), 'beta-orb-test-'))
  try {
    await cp(companionDir, temp, { recursive: true })
    const fallback = await verifyCompanionSources([join(temp, 'missing'), companionDir])
    assert.equal(fallback.ok, true)

    await writeFile(join(temp, 'Behavior.swift'), '// tampered\n')
    const tampered = await verifyCompanionSources([temp])
    assert.deepEqual(tampered, { ok: false, detail: 'hash_mismatch:Behavior.swift' })
    assert.match(describeOrbDetail(tampered.detail), /Behavior\.swift/)

    await rm(join(temp, 'Info.plist'))
    const missingFile = await verifyCompanionSources([temp])
    assert.equal(missingFile.ok, false)
    if (!missingFile.ok) assert.ok(missingFile.detail.startsWith('missing_file:') || missingFile.detail.startsWith('hash_mismatch:'))
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})

test('1.0.6 Fix 2: storage migration preserves existing config, migrates from local.regia-beta read-only, and never overwrites user settings', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'beta-migrate-test-'))
  const legacyPath = join(temp, 'storage.json')
  const fakePortrait = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD='
  const legacyPayload = {
    'beta.layout.v1': { effect: 'electric', lead: '["","bot-1"]', order: ['["","bot-2"]', '["","bot-3"]'] },
    'beta.portrait.v1': fakePortrait,
    'beta.theme.v1': 'titanium',
    'beta.display.v1': 'compact',
    'beta.language.v1': 'zh',
    'coda.corsieChiuse': ['ProjectA'],
    'ignored.unknown': { danger: true }
  }
  const originalRaw = JSON.stringify(legacyPayload)
  await writeFile(legacyPath, originalRaw)

  try {
    const makeStore = (init: Record<string, unknown> = {}) => {
      const map = new Map<string, unknown>(Object.entries(init))
      return {
        map,
        get: async (k: string) => map.get(k),
        set: async (k: string, v: unknown) => { map.set(k, v) }
      }
    }

    const store1 = makeStore()
    const res1 = await migrateLegacyStorage({
      storage: store1,
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode: 'auto',
      legacyPath,
      env: {},
      allowedRoots: [temp],
      now: 1700000000000
    })
    assert.equal(res1.status, 'migrated')
    assert.deepEqual(store1.map.get('beta.layout.v1'), legacyPayload['beta.layout.v1'])
    assert.equal(store1.map.get('beta.portrait.v1'), fakePortrait)
    assert.equal(store1.map.get('beta.theme.v1'), 'titanium')
    assert.equal(store1.map.has('ignored.unknown'), false)
    assert.ok(store1.map.has(MIGRATION_MARKER))
    assert.equal(await readFile(legacyPath, 'utf8'), originalRaw)

    store1.map.set('beta.layout.v1', { effect: 'flow', lead: '', order: [] })
    const res2 = await migrateLegacyStorage({
      storage: store1,
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode: 'auto',
      legacyPath,
      env: {},
      allowedRoots: [temp]
    })
    assert.equal(res2.status, 'already_migrated')
    assert.deepEqual(store1.map.get('beta.layout.v1'), { effect: 'flow', lead: '', order: [] })

    const existingLayout = { effect: 'dash', lead: '["","bot-9"]', order: [] }
    const store2 = makeStore({ 'beta.layout.v1': existingLayout })
    const res3 = await migrateLegacyStorage({
      storage: store2,
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode: 'auto',
      legacyPath,
      env: {},
      allowedRoots: [temp]
    })
    assert.equal(res3.status, 'already_configured')
    assert.deepEqual(store2.map.get('beta.layout.v1'), existingLayout)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})

test('1.0.6 Fix 3: unset coordinator defaults to first Bot in Orca list and single-row owners stay 1 row across widths', () => {
  const bots = [
    { id: 'bot-first', nome: '阿良·总控' },
    { id: 'bot-qiao', nome: '老乔·产品开发' },
    { id: 'bot-3', nome: '知核·设计' },
    { id: 'bot-4', nome: '造物·前端' },
    { id: 'bot-5', nome: '探求·数据' },
    { id: 'bot-6', nome: '映照·视觉' },
    { id: 'bot-7', nome: '测试·质检' },
    { id: 'bot-8', nome: '运维·发布' }
  ]
  const dispatches = [{ senderId: 'bot-qiao', owner: 'bot-3' }]
  const autoLayout = arrange({}, bots, dispatches, {})
  assert.equal(autoLayout.lead?.id, 'bot-first')
  assert.equal(autoLayout.owners.length, 7)

  const pinned = arrange({}, bots, dispatches, { lead: identity(bots[2]) })
  assert.equal(pinned.lead?.id, 'bot-3')
  assert.equal(pinned.owners.length, 7)

  const g260 = ownerGrid(228, 7)
  assert.equal(g260.cols, 7)
  assert.equal(g260.rows, 1)
  assert.ok(g260.face >= 18)

  const g320 = ownerGrid(288, 7)
  assert.equal(g320.cols, 7)
  assert.equal(g320.rows, 1)
  assert.ok(g320.face >= 22)

  const g480 = ownerGrid(448, 7)
  assert.equal(g480.cols, 7)
  assert.equal(g480.rows, 1)
  assert.ok(g480.face >= 32)
})

test('1.0.6 Fix 4: projectCatalog reads idle Orca projects under owners and distinguishes read failure vs no linked projects', () => {
  const bots = [
    { id: 'b1', nome: '阿良', inPausa: false },
    { id: 'b2', nome: '老乔', inPausa: false }
  ] as any[]
  const raw: any = {
    schede: [
      { repoId: 'r1', worktreeId: 'w1', repo: '01-01 知核', displayName: 'main', path: '/tmp/zhihe', botId: 'b1', agents: [] },
      { repoId: 'r2', worktreeId: 'w2', repo: '02-01 造物', displayName: 'main', path: '/tmp/zaowu', bot: '老乔', agents: [{ state: 'done' }] },
      { repoId: 'bots', worktreeId: 'wb', repo: 'Bots', displayName: 'Home', path: '/tmp/bots', botId: 'b1', agents: [] },
      { repoId: 'r3', worktreeId: 'w3', repo: 'Archived', displayName: 'old', path: '/tmp/old', isArchived: true, agents: [] }
    ],
    perBot: {}
  }
  const catalog = projectCatalog(raw, bots, '')
  assert.equal(catalog.length, 2)
  assert.equal(catalog.find(p => p.project === '01-01 知核')?.owner, 'b1')
  assert.equal(catalog.find(p => p.project === '02-01 造物')?.owner, 'b2')
  assert.equal(catalog.every(p => p.state === 'idle'), true)

  const merged = mergedProjectRows({ matrix: [], catalog, staleProjects: [] })
  assert.equal(projectGroups(merged).size, 2)

  assert.equal(isProjectReadFailed({ fonti: { cli: { ok: false } } }), true)
  assert.equal(isProjectReadFailed({ fonti: { cli: { ok: true } }, matrix: [], catalog: [] }), false)
})

test('1.0.6 Fix 5: narrow sidebar CSS enforces safe padding and single-row owners without hiding owner names', async () => {
  const betaCss = await readFile(join(rootDir, 'panel', 'beta.css'), 'utf8')
  assert.match(betaCss, /\.org \.rank\.owners \{[\s\S]*grid-auto-flow:column;/)
  assert.doesNotMatch(betaCss, /\.org \.tiny \.owner span:not\(\.pfp\) \{display:none\}/)
  assert.match(betaCss, /main \{padding:10px 10px 14px\}/)
})

test('1.0.6 Integration: organization() renders Boss, first-Bot lead, 7 owners, compact collapsible project summary, and read-failure state', () => {
  const bots = [
    { id: 'bot-first', nome: '阿良·总控' },
    { id: 'bot-qiao', nome: '老乔·产品开发' },
    { id: 'bot-3', nome: '知核·设计' },
    { id: 'bot-4', nome: '造物·前端' },
    { id: 'bot-5', nome: '探求·数据' },
    { id: 'bot-6', nome: '映照·视觉' },
    { id: 'bot-7', nome: '测试·质检' },
    { id: 'bot-8', nome: '运维·发布' }
  ]
  const helpers = {
    e: (s: unknown) => String(s ?? ''),
    ritratto: ({ nome }: { nome: string }) => `<span class="pfp">${nome[0]}</span>`,
    suaDi: () => false,
    durata: () => '1分钟',
    boss: 'data:image/svg+xml,'
  }
  const qOk = {
    fonti: { cli: { ok: true } },
    matrix: [],
    catalog: [
      { key: 'cat:r1:w1', project: '01-01 知核', projectKey: 'r1:w1', owner: 'bot-3', state: 'idle', action: 'main' },
      { key: 'cat:r2:w2', project: '02-01 造物', projectKey: 'r2:w2', owner: 'bot-4', state: 'idle', action: 'main' }
    ],
    staleProjects: [],
    board: { sessions: [] }
  }
  const htmlOk = organization(qOk, bots, [], Date.now(), { node: '', layout: {}, portrait: '' }, helpers)
  assert.match(htmlOk, /class="unit lead"[^>]*data-node="person-bot-first"/)
  assert.match(htmlOk, /默认首项 · 7 位负责人 · 2 个项目/)
  assert.match(htmlOk, /<div class="rank owners" style="--owner-cols:7">/)
  assert.doesNotMatch(htmlOk, /<div class="rank jobs">/)
  assert.match(htmlOk, /<details class="project-summary" id="project-summary">/)
  assert.match(htmlOk, /知核/)
  assert.match(htmlOk, /造物/)

  const qFail = { fonti: { cli: { ok: false } }, matrix: [], catalog: [], staleProjects: [], board: { sessions: [] } }
  const htmlFail = organization(qFail, bots, [], Date.now(), { node: '', layout: {}, portrait: '' }, helpers)
  assert.match(htmlFail, /class="empty-projects is-error"/)
  assert.match(htmlFail, /项目读取失败/)
})

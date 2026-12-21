import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm, readFile, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyCompanionSources, companionHashes, COMPANION_VERSION } from './orbInstaller'
import {
  migrateLegacyStorage,
  MIGRATION_MARKER,
  ENV_DISABLE_AUTO_MIGRATION,
  ENV_LEGACY_STORAGE_PATH,
  resolveControlledLegacyPath,
  defaultLegacyStoragePath
} from './storageMigration'
import { ownerRowMetrics, organization } from '../panel/organization.js'
import { orbPillCopy } from '../panel/orb.js'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const companionDir = join(rootDir, 'companion')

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

test('1.0.7 Fix 1: org chart stays strictly 3 rows with single-row auto-scaling owners at 260px/320px/480px', async () => {
  for (const width of [228, 288, 448, 720]) {
    const m = ownerRowMetrics(width, 7)
    assert.equal(m.rows, 1, `expected single row at width=${width}`)
    assert.equal(m.cols, 7, `expected all 7 owners in one row at width=${width}`)
    assert.ok(m.face >= 18 && m.face <= 40)
    assert.ok(m.nameSize >= 9 && m.nameSize <= 12.5)
  }
  const css = await readFile(join(rootDir, 'panel', 'beta.css'), 'utf8')
  assert.match(css, /\.org \.rank\.owners \{[\s\S]*grid-template-columns:repeat\(var\(--owner-cols,7\),minmax\(0,1fr\)\);[\s\S]*grid-auto-flow:column;/)
  assert.doesNotMatch(css, /\.org \.rank\.owners,\.org \.rank\.jobs/)
})

test('1.0.7 Fix 2: project area collapses into compact summary bar by default and groups items inside drawer', () => {
  const bots = [
    { id: 'b0', nome: '白老板·统筹' },
    { id: 'b1', nome: '包公·质检' },
    { id: 'b2', nome: '老乔·开发' }
  ]
  const helpers = {
    e: (s: unknown) => String(s ?? ''),
    ritratto: ({ nome }: { nome: string }) => `<span class="pfp">${nome[0]}</span>`,
    suaDi: () => false,
    durata: () => '2分钟',
    boss: 'data:image/svg+xml,'
  }
  const catalog = Array.from({ length: 35 }, (_, i) => ({
    key: `cat:r${i}:w${i}`,
    project: `项目-${i + 1}`,
    projectKey: `r${i}:w${i}`,
    owner: i % 2 === 0 ? 'b1' : 'b2',
    state: i === 0 ? 'working' : 'idle',
    action: 'main',
    started: i === 0 ? Date.now() - 60000 : 0
  }))
  const html = organization(
    { fonti: { cli: { ok: true } }, matrix: [catalog[0]], catalog, staleProjects: [], board: { sessions: [] } },
    bots,
    [catalog[0]],
    Date.now(),
    { node: '', layout: {}, portrait: '' },
    helpers
  )
  assert.doesNotMatch(html, /class="rank jobs"/)
  assert.match(html, /<div class="rank owners" style="--owner-cols:2">/)
  assert.match(html, /<details class="project-summary" id="project-summary">/)
  assert.doesNotMatch(html, /<details class="project-summary" id="project-summary" open/)
  assert.match(html, /35 个项目/)
  assert.match(html, /运行 1/)
  assert.match(html, /待命 34/)
})

test('1.0.7 Fix 3: prominent top-bar orb pill + 8-file SHA-256 verification + precise Swift bot chat jump', async () => {
  assert.equal(COMPANION_VERSION, '1.0.8')
  const verified = await verifyCompanionSources([companionDir], companionHashes)
  assert.equal(verified.ok, true)

  const html = await readFile(join(rootDir, 'panel', 'index.html'), 'utf8')
  assert.match(html, /id="orb-pill"/)
  assert.equal(orbPillCopy('missing').hidden, false)
  assert.equal(orbPillCopy('installed').hidden, false)
  assert.equal(orbPillCopy('running').hidden, false)
  assert.equal(orbPillCopy('error').hidden, false)
  assert.equal(orbPillCopy('unsupported').hidden, true)

  const teamMap = await readFile(join(companionDir, 'TeamMap.swift'), 'utf8')
  assert.match(teamMap, /m\.openBot\(p\)/)
  assert.match(teamMap, /m\.s\.people\.first\{\$0\.id==m\.s\.lead\} \?\? m\.s\.people\.first/)

  const openSwift = await readFile(join(companionDir, 'Open.swift'), 'utf8')
  assert.match(openSwift, /func openBot\(_ member:Member\)/)
  assert.match(openSwift, /\["bot","chats","open",chatId,"--bot",botId,"--focus"\]/)
  assert.doesNotMatch(openSwift, /workspace\.open/)
})

test('1.0.7 P0 Config Safety: MIGRATION_MARKER or disable switch guarantees ZERO filesystem access to legacy storage.json', async () => {
  let lstatCalls = 0
  let readCalls = 0
  const spyIo = {
    lstat: (async () => {
      lstatCalls++
      throw new Error('must not probe legacy storage.json')
    }) as any,
    readFile: (async () => {
      readCalls++
      throw new Error('must not read legacy storage.json')
    }) as any
  }

  // Case A: MIGRATION_MARKER already set -> 0 FS calls even when no legacyPath override is provided
  const markedStore = makeStore({
    [MIGRATION_MARKER]: { from: 'local.regia-beta', at: 1700000000000, keys: ['beta.layout.v1'] }
  })
  const resMarked = await migrateLegacyStorage({
    storage: markedStore,
    currentPluginKey: 'a97652216-oss.regia-beta',
    mode: 'auto',
    env: {},
    io: spyIo
  })
  assert.equal(resMarked.status, 'already_migrated')
  assert.equal(lstatCalls, 0)
  assert.equal(readCalls, 0)

  // Case B: Disabled via explicit flag -> 0 FS calls
  const emptyStore1 = makeStore()
  const resFlag = await migrateLegacyStorage({
    storage: emptyStore1,
    currentPluginKey: 'a97652216-oss.regia-beta',
    mode: 'auto',
    disableAuto: true,
    env: {},
    io: spyIo
  })
  assert.equal(resFlag.status, 'disabled')
  assert.equal(lstatCalls, 0)
  assert.equal(readCalls, 0)

  // Case C: Disabled via BETA_HUB_DISABLE_AUTO_MIGRATION=1 -> 0 FS calls
  const emptyStore2 = makeStore()
  const resEnv = await migrateLegacyStorage({
    storage: emptyStore2,
    currentPluginKey: 'a97652216-oss.regia-beta',
    mode: 'auto',
    env: { [ENV_DISABLE_AUTO_MIGRATION]: '1' },
    io: spyIo
  })
  assert.equal(resEnv.status, 'disabled')
  assert.equal(lstatCalls, 0)
  assert.equal(readCalls, 0)

  // Case D: Already configured layout -> 0 FS calls
  const configuredStore = makeStore({
    'beta.layout.v1': { effect: 'dash', lead: '["","bot-1"]', order: [] }
  })
  const resConfigured = await migrateLegacyStorage({
    storage: configuredStore,
    currentPluginKey: 'a97652216-oss.regia-beta',
    mode: 'auto',
    env: {},
    io: spyIo
  })
  assert.equal(resConfigured.status, 'already_configured')
  assert.equal(lstatCalls, 0)
  assert.equal(readCalls, 0)

  // Case E: panel/regia.js checks MIGRATION_MARKER before calling beta.migrate
  const regiaJs = await readFile(join(rootDir, 'panel', 'regia.js'), 'utf8')
  assert.match(regiaJs, /const alreadyMigrated = await api\.storage\?\.get\('beta\.migratedFrom\.v1'\)[\s\S]*if \(!alreadyMigrated\)[\s\S]*beta\.migrate/)
})

test('1.0.7 P0 Config Safety: invalid or out-of-scope synthetic legacy path rejects with 0 FS calls and NEVER falls back to real storage.json', async () => {
  let lstatCalls = 0
  let readCalls = 0
  const spyIo = {
    lstat: (async () => {
      lstatCalls++
      throw new Error('must not touch FS on invalid path')
    }) as any,
    readFile: (async () => {
      readCalls++
      throw new Error('must not touch FS on invalid path')
    }) as any
  }

  const isolatedAllowedRoot = join(tmpdir(), 'beta-107-isolated-allow-root')
  const outOfScopeLegacy = defaultLegacyStoragePath('/Users/nonexistent-isolated-home')
  const badPaths = [
    '',
    'relative/storage.json',
    '/etc/passwd',
    '/tmp/../etc/passwd.json',
    join(isolatedAllowedRoot, 'not-json.txt'),
    outOfScopeLegacy
  ]
  for (const bad of badPaths) {
    assert.equal(resolveControlledLegacyPath(bad, [isolatedAllowedRoot]).ok, false, `expected reject for ${bad}`)
    const store = makeStore()
    const res = await migrateLegacyStorage({
      storage: store,
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode: 'auto',
      legacyPath: bad,
      env: {},
      allowedRoots: [isolatedAllowedRoot],
      io: spyIo
    })
    assert.equal(res.status, 'invalid_legacy_path', `expected invalid_legacy_path for ${bad}`)
  }

  // Env var with out-of-scope path also rejects without fallback
  const resEnvBad = await migrateLegacyStorage({
    storage: makeStore(),
    currentPluginKey: 'a97652216-oss.regia-beta',
    mode: 'auto',
    env: { [ENV_LEGACY_STORAGE_PATH]: outOfScopeLegacy },
    allowedRoots: [isolatedAllowedRoot],
    io: spyIo
  })
  assert.equal(resEnvBad.status, 'invalid_legacy_path')
  assert.equal(lstatCalls, 0)
  assert.equal(readCalls, 0)
})

test('1.0.7 P0 Config Safety: synthetic legacy migration -> modify new values -> reopen does not overwrite and makes 0 FS calls; symlink rejected', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'beta-107-p0-'))
  const synthPath = join(temp, 'synthetic-legacy.json')
  const linkPath = join(temp, 'symlink-legacy.json')
  const syntheticLegacy = {
    'beta.layout.v1': { effect: 'electric', lead: '["","bot-first"]', order: ['["","bot-a"]', '["","bot-b"]'] },
    'beta.theme.v1': 'titanium',
    'beta.display.v1': 'compact',
    'beta.language.v1': 'zh'
  }
  await writeFile(synthPath, JSON.stringify(syntheticLegacy), 'utf8')
  await symlink(synthPath, linkPath)

  try {
    // Symlink inside tmpdir is rejected before readFile
    let readOnSymlink = 0
    const resLink = await migrateLegacyStorage({
      storage: makeStore(),
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode: 'auto',
      env: { [ENV_LEGACY_STORAGE_PATH]: linkPath },
      allowedRoots: [temp],
      io: {
        readFile: (async () => {
          readOnSymlink++
          return '{}'
        }) as any
      }
    })
    assert.equal(resLink.status, 'no_legacy')
    assert.equal(readOnSymlink, 0)

    // 1. First open migrates from synthetic path via env var
    const store = makeStore()
    const first = await migrateLegacyStorage({
      storage: store,
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode: 'auto',
      env: { [ENV_LEGACY_STORAGE_PATH]: synthPath },
      allowedRoots: [temp],
      now: 1766200000000
    })
    assert.equal(first.status, 'migrated')
    assert.deepEqual(store.map.get('beta.layout.v1'), syntheticLegacy['beta.layout.v1'])
    assert.equal(store.map.get('beta.theme.v1'), 'titanium')
    assert.ok(store.map.has(MIGRATION_MARKER))

    // 2. User modifies layout & theme after migration
    const newLayout = { effect: 'dash', lead: '["","bot-custom"]', order: ['["","bot-b"]'] }
    await store.set('beta.layout.v1', newLayout)
    await store.set('beta.theme.v1', 'space')

    // 3. Reopen -> already_migrated, 0 FS calls, new values preserved
    let reopenFsCalls = 0
    const reopen = await migrateLegacyStorage({
      storage: store,
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode: 'auto',
      env: { [ENV_LEGACY_STORAGE_PATH]: synthPath },
      allowedRoots: [temp],
      io: {
        lstat: (async () => {
          reopenFsCalls++
          throw new Error('must not stat on reopen')
        }) as any,
        readFile: (async () => {
          reopenFsCalls++
          throw new Error('must not read on reopen')
        }) as any
      }
    })
    assert.equal(reopen.status, 'already_migrated')
    assert.equal(reopenFsCalls, 0)
    assert.deepEqual(store.map.get('beta.layout.v1'), newLayout)
    assert.equal(store.map.get('beta.theme.v1'), 'space')
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  migrateLegacyStorage,
  ENV_DISABLE_AUTO_MIGRATION,
  ENV_ISOLATED_TEST_MODE,
  ENV_LEGACY_STORAGE_PATH
} from './storageMigration'
import {
  FORMAL_PLUGIN_KEY,
  ENV_ORB_APP_PATH,
  pluginKey,
  resolvePluginKey,
  resolveOrbAppLocation,
  defaultFormalOrbAppPath
} from './orbInstaller'
import { BOSS_AVATAR_DATA_URI, EDIZIONE } from '../panel/edizione.js'
import { organization } from '../panel/organization.js'

const rootDir = fileURLToPath(new URL('..', import.meta.url))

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

test('1.0.8 Fix 1 (P0): auto / status / import ALL honor disable switch and isolated test mode with ZERO FS access', async () => {
  let fsCalls = 0
  const spyIo = {
    lstat: (async () => {
      fsCalls++
      throw new Error('must not stat legacy storage.json')
    }) as any,
    readFile: (async () => {
      fsCalls++
      throw new Error('must not read legacy storage.json')
    }) as any
  }

  const modes: Array<'auto' | 'status' | 'import'> = ['auto', 'status', 'import']

  // 1. BETA_HUB_DISABLE_AUTO_MIGRATION=1 blocks auto, status, AND import with 0 FS calls
  for (const mode of modes) {
    const res = await migrateLegacyStorage({
      storage: makeStore(),
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode,
      env: { [ENV_DISABLE_AUTO_MIGRATION]: '1' },
      io: spyIo
    })
    assert.equal(res.status, 'disabled', `expected disabled for mode=${mode} under DISABLE env`)
    assert.equal(res.available, false)
  }

  // 2. BETA_HUB_ISOLATED_TEST_MODE=1 without explicit synthetic path blocks auto, status, AND import with 0 FS calls
  for (const mode of modes) {
    const res = await migrateLegacyStorage({
      storage: makeStore(),
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode,
      env: { [ENV_ISOLATED_TEST_MODE]: '1' },
      io: spyIo
    })
    assert.equal(res.status, 'disabled', `expected disabled for mode=${mode} under ISOLATED_TEST_MODE without synthetic path`)
    assert.equal(res.available, false)
  }

  // 3. Invalid synthetic legacy path rejects across ALL 3 modes with 0 FS calls
  const isolatedRoot = join(tmpdir(), 'beta-108-isolated-root')
  for (const mode of modes) {
    const res = await migrateLegacyStorage({
      storage: makeStore(),
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode,
      env: { [ENV_ISOLATED_TEST_MODE]: '1', [ENV_LEGACY_STORAGE_PATH]: '/Users/someone/Library/Application Support/orca/plugins-data/local.regia-beta/storage.json' },
      allowedRoots: [isolatedRoot],
      io: spyIo
    })
    assert.equal(res.status, 'invalid_legacy_path', `expected invalid_legacy_path for mode=${mode}`)
  }

  assert.equal(fsCalls, 0)

  // 4. BETA_HUB_ISOLATED_TEST_MODE=1 WITH valid synthetic path allows controlled status & import
  const temp = await mkdtemp(join(tmpdir(), 'beta-108-iso-'))
  const synthPath = join(temp, 'synthetic.json')
  await writeFile(synthPath, JSON.stringify({ 'beta.theme.v1': 'titanium' }), 'utf8')
  try {
    const st = await migrateLegacyStorage({
      storage: makeStore(),
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode: 'status',
      env: { [ENV_ISOLATED_TEST_MODE]: '1', [ENV_LEGACY_STORAGE_PATH]: synthPath },
      allowedRoots: [temp]
    })
    assert.equal(st.status, 'available')
    assert.equal(st.available, true)

    const store = makeStore()
    const imp = await migrateLegacyStorage({
      storage: store,
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode: 'import',
      env: { [ENV_ISOLATED_TEST_MODE]: '1', [ENV_LEGACY_STORAGE_PATH]: synthPath },
      allowedRoots: [temp]
    })
    assert.equal(imp.status, 'migrated')
    assert.equal(store.map.get('beta.theme.v1'), 'titanium')
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})

test('1.0.8 Fix 2: Boss avatar uses inline SVG Data URI with onerror text-badge fallback (no relative ./boss.svg 404)', () => {
  assert.ok(BOSS_AVATAR_DATA_URI.startsWith('data:image/svg+xml;charset=utf-8,'))
  assert.equal(EDIZIONE.tu.foto(), BOSS_AVATAR_DATA_URI)
  assert.doesNotMatch(EDIZIONE.tu.foto(), /boss\.svg/)

  const bots = [{ id: 'b1', nome: '白老板·统筹' }]
  const html = organization(
    { fonti: { cli: { ok: true } }, matrix: [], catalog: [], staleProjects: [], board: { sessions: [] } },
    bots,
    [],
    Date.now(),
    { node: '', layout: {}, portrait: '' },
    {
      e: (s: unknown) => String(s ?? ''),
      ritratto: ({ nome }: { nome: string }) => `<span class="pfp">${nome[0]}</span>`,
      suaDi: () => false,
      durata: () => '1分钟',
      boss: EDIZIONE.tu.foto()
    }
  )
  assert.match(html, /class="boss-avatar" data-boss-avatar/)
  assert.match(html, /src="data:image\/svg\+xml;charset=utf-8,/)
  assert.match(html, /onerror="this\.parentElement\.classList\.add\('is-broken'\)"/)
  assert.match(html, /class="boss-badge"/)
})

test('1.0.8 Fix 3: 260px top bar preserves full Beta Hub title and hides duplicate orb pill when guide card is open', async () => {
  const betaCss = await readFile(join(rootDir, 'panel', 'beta.css'), 'utf8')
  assert.match(betaCss, /#toggle \{[^}]*flex:0 0 auto;min-width:max-content;overflow:visible;/)
  assert.match(betaCss, /\.boss \.boss-avatar\.is-broken \.boss-badge \{display:grid\}/)

  const orbCss = await readFile(join(rootDir, 'panel', 'orb.css'), 'utf8')
  assert.match(orbCss, /@container app \(max-width:290px\) \{[\s\S]*#orb-pill span \{display:none\}/)

  const orbJs = await readFile(join(rootDir, 'panel', 'orb.js'), 'utf8')
  assert.match(orbJs, /pill\.hidden = p\.hidden \|\| !card\.hidden/)
})

test('1.0.8 Fix 5: migration tests remain immune to global process.env.BETA_HUB_DISABLE_AUTO_MIGRATION', async () => {
  const prev = process.env[ENV_DISABLE_AUTO_MIGRATION]
  process.env[ENV_DISABLE_AUTO_MIGRATION] = '1'
  const temp = await mkdtemp(join(tmpdir(), 'beta-108-env-'))
  const synthPath = join(temp, 'storage.json')
  await writeFile(synthPath, JSON.stringify({ 'beta.language.v1': 'zh' }), 'utf8')
  try {
    const store = makeStore()
    const res = await migrateLegacyStorage({
      storage: store,
      currentPluginKey: 'a97652216-oss.regia-beta',
      mode: 'auto',
      legacyPath: synthPath,
      env: {},
      allowedRoots: [temp]
    })
    assert.equal(res.status, 'migrated')
    assert.equal(store.map.get('beta.language.v1'), 'zh')
  } finally {
    if (prev === undefined) delete process.env[ENV_DISABLE_AUTO_MIGRATION]
    else process.env[ENV_DISABLE_AUTO_MIGRATION] = prev
    await rm(temp, { recursive: true, force: true })
  }
})

test('1.0.8 Launcher P0: dynamic pluginKey from orca-plugin.json and isolated QA Beta Orb.app path never touch formal app', async () => {
  // 1. Dynamic pluginKey reads manifest (formal package resolves to formal key; QA/local manifests resolve dynamically)
  assert.equal(pluginKey, FORMAL_PLUGIN_KEY)
  const temp = await mkdtemp(join(tmpdir(), 'beta-108-manifest-'))
  try {
    const qaManifest = join(temp, 'qa-manifest.json')
    await writeFile(qaManifest, JSON.stringify({ publisher: 'a97652216-oss', id: 'regia-beta-qa108' }), 'utf8')
    assert.equal(resolvePluginKey(pathToFileURL(qaManifest)), 'a97652216-oss.regia-beta-qa108')

    const localManifest = join(temp, 'local-manifest.json')
    await writeFile(localManifest, JSON.stringify({ id: 'regia-beta-dev' }), 'utf8')
    assert.equal(resolvePluginKey(pathToFileURL(localManifest)), 'local.regia-beta-dev')

    // Fail-closed: missing manifest or missing id must throw, never fall back to FORMAL_PLUGIN_KEY
    const missingManifest = join(temp, 'does-not-exist.json')
    assert.throws(() => resolvePluginKey(pathToFileURL(missingManifest)))

    const emptyIdManifest = join(temp, 'empty-id.json')
    await writeFile(emptyIdManifest, JSON.stringify({ publisher: 'a97652216-oss' }), 'utf8')
    assert.throws(() => resolvePluginKey(pathToFileURL(emptyIdManifest)), /Invalid or missing "id"/)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }

  // Worker must default isolatedTestMode=true for any non-formal pluginKey without needing env passthrough
  const workerTs = await readFile(join(rootDir, 'src', 'worker.ts'), 'utf8')
  assert.match(workerTs, /isolatedTestMode:\s*raw\.isolatedTestMode === true \|\| pluginKey !== FORMAL_PLUGIN_KEY/)

  // 2. Orb app path isolation: supports BETA_HUB_ORB_APP_PATH and default isolated QA path; QA NEVER points/falls back to formal ~/Applications/Beta Orb.app
  const fakeHome = '/Users/qa-fake-home'
  const fakeTmp = '/tmp/qa-fake-tmp'
  const formalPath = resolve(defaultFormalOrbAppPath(fakeHome))

  const formalDefault = resolveOrbAppLocation({ key: FORMAL_PLUGIN_KEY, env: {}, homeDir: fakeHome, tmpDir: fakeTmp })
  assert.equal(formalDefault.location, formalPath)
  assert.equal(formalDefault.isIsolated, false)

  const formalOverride = resolveOrbAppLocation({
    key: FORMAL_PLUGIN_KEY,
    env: { [ENV_ORB_APP_PATH]: '/tmp/custom-orb/Beta Orb.app' },
    homeDir: fakeHome,
    tmpDir: fakeTmp
  })
  assert.equal(formalOverride.location, resolve('/tmp/custom-orb/Beta Orb.app'))
  assert.equal(formalOverride.isIsolated, true)

  const qaDefault = resolveOrbAppLocation({
    key: 'a97652216-oss.regia-beta-qa108',
    env: {},
    homeDir: fakeHome,
    tmpDir: fakeTmp
  })
  assert.notEqual(qaDefault.location, formalPath)
  assert.equal(qaDefault.isIsolated, true)
  assert.ok(qaDefault.location.includes('a97652216-oss.regia-beta-qa108'))
  assert.deepEqual(qaDefault.choices, [qaDefault.location])

  const qaOverride = resolveOrbAppLocation({
    key: 'a97652216-oss.regia-beta-qa108',
    env: { [ENV_ORB_APP_PATH]: '/tmp/beta-hub-108-qa-orb/Beta Orb.app' },
    homeDir: fakeHome,
    tmpDir: fakeTmp
  })
  assert.equal(qaOverride.location, resolve('/tmp/beta-hub-108-qa-orb/Beta Orb.app'))
  assert.equal(qaOverride.isIsolated, true)

  // QA key trying to point to formal ~/Applications/Beta Orb.app or invalid path MUST stay isolated (never fall back to formal)
  for (const badEnv of [formalPath, 'relative/Beta Orb.app', '/tmp/../Applications/Beta Orb.app', '/tmp/not-an-app']) {
    const qaGuarded = resolveOrbAppLocation({
      key: 'a97652216-oss.regia-beta-qa108',
      env: { [ENV_ORB_APP_PATH]: badEnv },
      homeDir: fakeHome,
      tmpDir: fakeTmp
    })
    assert.notEqual(qaGuarded.location, formalPath, `QA key must never target formal Beta Orb.app for env=${badEnv}`)
    assert.equal(qaGuarded.location, qaDefault.location)
    assert.equal(qaGuarded.isIsolated, true)
  }
})

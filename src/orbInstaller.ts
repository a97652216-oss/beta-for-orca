import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { lstat, readFile, mkdir, mkdtemp, writeFile, rename, rm } from 'node:fs/promises'
import { homedir, release, tmpdir } from 'node:os'
import { dirname, isAbsolute, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const FORMAL_PLUGIN_KEY = "a97652216-oss.regia-beta"
export const ENV_ORB_APP_PATH = "BETA_HUB_ORB_APP_PATH"

export function resolvePluginKey(manifestUrl: URL = new URL('../orca-plugin.json', import.meta.url)): string {
  const manifestPath = fileURLToPath(manifestUrl)
  const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as { publisher?: unknown; id?: unknown }
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  const pub = typeof raw.publisher === 'string' ? raw.publisher.trim() : ''
  if (!id) throw new Error(`Invalid or missing "id" in ${manifestPath}`)
  return pub ? `${pub}.${id}` : `local.${id}`
}

const pluginKey = resolvePluginKey()
export { pluginKey }
export type Result = {
  state: "unsupported" | "missing" | "installed" | "running" | "tools" | "error"
  reason?: string
  detail?: string
}
export const COMPANION_VERSION = "1.0.8"
export const companionHashes: Record<string, string> = {
  "Behavior.swift": "319b8c6b833a414b34be43b13ef617c5e2cb4e974ec4a6f41eb6aa3ee8b09158",
  "Controller.swift": "bb9816ec8b2d454d34889c8675061dadba0881062683432e34d60dde50130694",
  "Feed.swift": "f1e3f7a9c1ada2ab0ae5bbd03536b3394a40ee2681865b0c1933c7061f213684",
  "Info.plist": "1dc66a5196c0799c0ce0186847eb1fa7829b2c90c8b3b6b5f65a5125edb19ef3",
  "Open.swift": "6222bfe098501326371fe1277587c8f88e5d370ae4bf39d8f2309ab2b3013da5",
  "Panel.swift": "615f2a580b7a5b6cf247b746803eecfdfcc23eafe91b45bf2154457feaa8021e",
  "TeamMap.swift": "85d60f0e205e83e2f115c23e48c3850e8c5de02e34ed4b1b63f791b8a10b2c94",
  "main.swift": "dbb8506a35db976438acb0d91da00e0f9dfbed3b044469314783934115345fe0"
}
const home = homedir()
const local = String(pluginKey).startsWith('local.')

export function defaultFormalOrbAppPath(homeDir: string = homedir()): string {
  return join(homeDir, 'Applications', 'Beta Orb.app')
}

export function resolveOrbAppLocation(options: {
  key?: string
  env?: Record<string, string | undefined>
  homeDir?: string
  tmpDir?: string
} = {}): { location: string; appsDir: string; choices: string[]; isIsolated: boolean } {
  const key = options.key ?? pluginKey
  const env = options.env ?? process.env
  const homeDir = options.homeDir ?? homedir()
  const tmpDir = options.tmpDir ?? tmpdir()
  const formalPath = resolve(defaultFormalOrbAppPath(homeDir))
  const isFormal = key === FORMAL_PLUGIN_KEY
  const isLocal = key.startsWith('local.')
  const isQa = !isFormal && !isLocal
  const safeSlug = key.replace(/[^a-zA-Z0-9._-]+/g, '_')
  const defaultQaLocation = resolve(join(tmpDir, 'beta-orb-qa', safeSlug, 'Beta Orb.app'))

  const envRaw = typeof env?.[ENV_ORB_APP_PATH] === 'string' ? env[ENV_ORB_APP_PATH].trim() : ''
  let chosen: string
  if (
    envRaw &&
    isAbsolute(envRaw) &&
    !envRaw.includes('\0') &&
    !envRaw.split(/[\\/]+/).includes('..') &&
    envRaw.endsWith('.app')
  ) {
    const normalized = resolve(normalize(envRaw))
    // Non-formal QA keys must NEVER point to or fall back to formal ~/Applications/Beta Orb.app
    chosen = isQa && normalized === formalPath ? defaultQaLocation : normalized
  } else if (isQa) {
    chosen = defaultQaLocation
  } else {
    chosen = formalPath
  }

  const appsDir = dirname(chosen)
  const isIsolated = chosen !== formalPath
  const choices =
    isLocal && !isIsolated
      ? [join(homeDir, 'Downloads', '交付', 'Beta-悬浮球-Mac', 'Beta Orb.app'), chosen]
      : [chosen]
  return { location: chosen, appsDir, choices, isIsolated }
}

const run = (cmd: string, args: string[], timeout = 4000) => new Promise<string>((ok, fail) => {
  execFile(cmd, args, { timeout, maxBuffer: 1024 * 1024, encoding: 'utf8', env: { HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'en_US.UTF-8' } }, (error, stdout) => error ? fail(error) : ok(stdout.trim()))
})

export type SourceVerification =
  | { ok: true; dir: string; files: Map<string, Buffer> }
  | { ok: false; detail: string }

/**
 * Verify all bundled companion source files against expected SHA-256 digests.
 * Never skips hash verification; tries each candidate directory (relative bundle
 * path for local/dev installs and Orca's installed plugin hash directory).
 */
export async function verifyCompanionSources(
  candidateDirs: string[],
  expectedHashes: Record<string, string> = companionHashes
): Promise<SourceVerification> {
  const dirs = [...new Set(candidateDirs.filter(Boolean))]
  let lastDetail = 'missing_dir'
  for (const dir of dirs) {
    const dirInfo = await lstat(dir).catch(() => null)
    if (!dirInfo?.isDirectory()) continue
    const files = new Map<string, Buffer>()
    let dirFailure = ''
    for (const [file, expected] of Object.entries(expectedHashes)) {
      const path = join(dir, file)
      const info = await lstat(path).catch(() => null)
      if (!info) {
        dirFailure = `missing_file:${file}`
        break
      }
      if (!info.isFile() || info.isSymbolicLink()) {
        dirFailure = `not_file:${file}`
        break
      }
      if (info.size > 256 * 1024) {
        dirFailure = `oversize:${file}`
        break
      }
      const data = await readFile(path)
      const digest = createHash('sha256').update(data).digest('hex')
      if (digest !== expected) {
        dirFailure = `hash_mismatch:${file}`
        break
      }
      files.set(file, data)
    }
    if (!dirFailure) return { ok: true, dir, files }
    lastDetail = dirFailure
  }
  return { ok: false, detail: lastDetail }
}

async function resolveCompanionDirs(): Promise<string[]> {
  const dirs: string[] = []
  try {
    dirs.push(fileURLToPath(new URL('../companion', import.meta.url)))
  } catch {}
  const base = join(home, 'Library', 'Application Support', 'orca', 'plugins', pluginKey)
  const hash = (await readFile(join(base, 'current'), 'utf8').catch(() => '')).trim()
  if (/^[a-f0-9]{64}$/.test(hash)) dirs.push(join(base, hash, 'companion'))
  return dirs
}

async function checkApp(dir: string): Promise<boolean> {
  if (!(await lstat(dir).catch(() => null))?.isDirectory()) return false
  const plist = join(dir, 'Contents', 'Info.plist')
  const field = (name: string) => run('/usr/bin/plutil', ['-extract', name, 'raw', '-o', '-', plist])
  return await field('CFBundleIdentifier') === 'cc.aiopc.beta.orb' &&
    await field('CFBundleExecutable') === 'BetaOrb' && await field('BetaPluginKey') === pluginKey &&
    (await lstat(join(dir, 'Contents', 'MacOS', 'BetaOrb'))).isFile()
}

async function running(dir: string) {
  const pids = (await run('/usr/bin/pgrep', ['-x', 'BetaOrb']).catch(() => '')).split(/\s+/).filter(p => /^\d+$/.test(p))
  for (const pid of pids) {
    const path = await run('/bin/ps', ['-p', pid, '-o', 'comm=']).catch(() => '')
    if (path === join(dir, 'Contents', 'MacOS', 'BetaOrb')) return true
  }
  return false
}

async function build(): Promise<Result> {
  const { location, appsDir } = resolveOrbAppLocation()
  const existing = await lstat(location).catch(() => null)
  if (existing) {
    const existingKey = await run('/usr/bin/plutil', ['-extract', 'BetaPluginKey', 'raw', '-o', '-', join(location, 'Contents', 'Info.plist')]).catch(() => '')
    return { state: 'error', reason: 'exists', detail: existingKey && existingKey !== pluginKey ? `other_plugin_key:${existingKey}` : 'already_present' }
  }
  const verified = await verifyCompanionSources(await resolveCompanionDirs())
  if (!verified.ok) return { state: 'error', reason: 'source', detail: verified.detail }
  await mkdir(appsDir, { recursive: true })
  const temp = await mkdtemp(join(appsDir, '.beta-orb-'))
  try {
    // Compile only the verified sources from this plugin. No downloads or shell.
    for (const [file, data] of verified.files) {
      await writeFile(join(temp, file), data, { flag: 'wx' })
    }
    const app = join(temp, 'Beta Orb.app'), bin = join(app, 'Contents', 'MacOS')
    await mkdir(bin, { recursive: true })
    const swift = Object.keys(companionHashes).filter(f => f.endsWith('.swift')).map(f => join(temp, f))
    await run('/usr/bin/xcrun', ['swiftc', '-swift-version', '5', '-target', 'arm64-apple-macos14.0', ...swift, '-o', join(bin, 'BetaOrb')], 95000)
    const info = join(app, 'Contents', 'Info.plist')
    await rename(join(temp, 'Info.plist'), info)
    if (local || pluginKey !== FORMAL_PLUGIN_KEY) await run('/usr/bin/plutil', ['-replace', 'BetaPluginKey', '-string', pluginKey, info])
    await run('/usr/bin/codesign', ['--force', '--sign', '-', app])
    await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
    if (!await checkApp(app) || await lstat(location).catch(() => null)) return { state: 'error', reason: 'exists', detail: 'already_present' }
    await rename(app, location)
    return { state: 'installed' }
  } finally { await rm(temp, { recursive: true, force: true }) }
}

let pending: Promise<Result> | undefined
export async function orbAction(action: unknown): Promise<Result> {
  if (action !== 'status' && action !== 'open' && action !== 'install') return { state: 'error', reason: 'invalid' }
  if (process.platform !== 'darwin' || process.arch !== 'arm64' || Number(release().split('.')[0]) < 23) return { state: 'unsupported' }
  try {
    const { choices } = resolveOrbAppLocation()
    for (const path of choices) {
      if (!await checkApp(path)) continue
      if (await running(path)) return { state: 'running' }
      if (action !== 'open') return { state: 'installed' }
      await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', path])
      await run('/usr/bin/open', ['-g', '-a', path])
      for (let n = 0; n < 15; n++) {
        await new Promise<void>(r => setTimeout(r, 200))
        if (await running(path)) return { state: 'running' }
      }
      return { state: 'error', reason: 'launch' }
    }
    if (!await run('/usr/bin/xcode-select', ['-p']).catch(() => '') || !await run('/usr/bin/xcrun', ['--find', 'swiftc']).catch(() => '')) return { state: 'tools' }
    if (action !== 'install') return { state: 'missing' }
    if (!pending) pending = build().finally(() => { pending = undefined })
    return await pending
  } catch (e) {
    const msg = String((e as Error)?.message ?? '').slice(0, 120)
    return { state: 'error', reason: 'local', ...(msg ? { detail: msg } : {}) }
  }
}

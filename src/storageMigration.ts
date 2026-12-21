import { lstat, readFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { isAbsolute, join, normalize, resolve, sep } from 'node:path'

export const LEGACY_PLUGIN_KEY = 'local.regia-beta'
export const MIGRATION_MARKER = 'beta.migratedFrom.v1'
export const ENV_DISABLE_AUTO_MIGRATION = 'BETA_HUB_DISABLE_AUTO_MIGRATION'
export const ENV_ISOLATED_TEST_MODE = 'BETA_HUB_ISOLATED_TEST_MODE'
export const ENV_LEGACY_STORAGE_PATH = 'BETA_HUB_LEGACY_STORAGE_PATH'
export const MIGRATABLE_KEYS = [
  'beta.layout.v1',
  'beta.portrait.v1',
  'beta.display.v1',
  'beta.theme.v1',
  'beta.language.v1',
  'coda.corsieChiuse'
] as const

export type MigratableKey = typeof MIGRATABLE_KEYS[number]

export type StorageLike = {
  get: (key: string) => Promise<unknown>
  set: (key: string, value: unknown) => Promise<void>
}

export type LegacyFileIO = {
  lstat?: typeof lstat
  readFile?: typeof readFile
}

export type MigrationResult = {
  status:
    | 'migrated'
    | 'already_configured'
    | 'already_migrated'
    | 'disabled'
    | 'invalid_legacy_path'
    | 'no_legacy'
    | 'same_key'
    | 'available'
    | 'error'
  available: boolean
  copiedKeys: MigratableKey[]
  legacyKeys: MigratableKey[]
  sourceKey: string
}

const VALID_DISPLAY = new Set(['visual', 'compact', 'text'])
const VALID_THEME = new Set(['electric', 'titanium', 'space', 'graphite', 'light', 'purple'])
const VALID_LANG = new Set(['auto', 'zh', 'en'])
const PORTRAIT_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/
const MAX_LEGACY_BYTES = 2 * 1024 * 1024

function isTruthyEnv(raw: string | undefined): boolean {
  if (typeof raw !== 'string') return false
  const val = raw.trim().toLowerCase()
  return val === '1' || val === 'true' || val === 'yes' || val === 'on'
}

export function isMigrationDisabled(
  env: Record<string, string | undefined> = process.env,
  disableFlag?: boolean
): boolean {
  if (disableFlag === true) return true
  return isTruthyEnv(env?.[ENV_DISABLE_AUTO_MIGRATION])
}

// Backwards-compatible alias
export const isAutoMigrationDisabled = isMigrationDisabled

export function isIsolatedTestMode(
  env: Record<string, string | undefined> = process.env,
  isolatedFlag?: boolean
): boolean {
  if (isolatedFlag === true) return true
  return isTruthyEnv(env?.[ENV_ISOLATED_TEST_MODE])
}

export function defaultAllowedLegacyRoots(home: string = homedir(), tmp: string = tmpdir()): string[] {
  const roots = [
    tmp,
    '/tmp',
    '/private/tmp',
    '/var/folders',
    '/private/var/folders',
    join(home, 'Downloads', '交付')
  ]
  return [...new Set(roots.map((r) => resolve(r)))]
}

/**
 * Validates an explicit controlled-host / synthetic legacy storage.json path.
 * Restricts paths to approved temp/deliverable roots, requires an absolute `.json` file
 * with no `..` traversal segments. Invalid paths NEVER fall back to real user storage.
 */
export function resolveControlledLegacyPath(
  rawPath: string,
  allowedRoots: string[] = defaultAllowedLegacyRoots()
): { ok: true; path: string } | { ok: false; reason: 'invalid_legacy_path' } {
  if (typeof rawPath !== 'string') return { ok: false, reason: 'invalid_legacy_path' }
  const trimmed = rawPath.trim()
  if (!trimmed || trimmed.includes('\0') || !isAbsolute(trimmed)) {
    return { ok: false, reason: 'invalid_legacy_path' }
  }
  const rawSegments = trimmed.split(/[\\/]+/)
  if (rawSegments.includes('..')) {
    return { ok: false, reason: 'invalid_legacy_path' }
  }
  const normalized = resolve(normalize(trimmed))
  if (!normalized.toLowerCase().endsWith('.json')) {
    return { ok: false, reason: 'invalid_legacy_path' }
  }
  const allowed = allowedRoots.some((root) => {
    const cleanRoot = resolve(root)
    return normalized === cleanRoot || normalized.startsWith(cleanRoot.endsWith(sep) ? cleanRoot : cleanRoot + sep)
  })
  if (!allowed) {
    return { ok: false, reason: 'invalid_legacy_path' }
  }
  return { ok: true, path: normalized }
}

export function sanitizeValue(key: MigratableKey, value: unknown): { ok: true; value: unknown } | { ok: false } {
  if (key === 'beta.layout.v1') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false }
    const raw = value as Record<string, unknown>
    const effect = raw.effect === 'dash' || raw.effect === 'electric' ? raw.effect : 'flow'
    const lead = typeof raw.lead === 'string' ? raw.lead : ''
    const order = Array.isArray(raw.order) ? [...new Set(raw.order.filter((x): x is string => typeof x === 'string'))].slice(0, 64) : []
    if (!lead && !order.length && effect === 'flow') return { ok: false }
    return { ok: true, value: { effect, lead, order } }
  }
  if (key === 'beta.portrait.v1') {
    if (typeof value === 'string' && value.length > 0 && value.length < 120000 && PORTRAIT_RE.test(value)) {
      return { ok: true, value }
    }
    return { ok: false }
  }
  if (key === 'beta.display.v1') {
    return typeof value === 'string' && VALID_DISPLAY.has(value) ? { ok: true, value } : { ok: false }
  }
  if (key === 'beta.theme.v1') {
    return typeof value === 'string' && VALID_THEME.has(value) ? { ok: true, value } : { ok: false }
  }
  if (key === 'beta.language.v1') {
    return typeof value === 'string' && VALID_LANG.has(value) ? { ok: true, value } : { ok: false }
  }
  if (key === 'coda.corsieChiuse') {
    if (!Array.isArray(value)) return { ok: false }
    const list = value.filter((x): x is string => typeof x === 'string').slice(0, 60)
    return list.length ? { ok: true, value: list } : { ok: false }
  }
  return { ok: false }
}

export function defaultLegacyStoragePath(home: string = homedir()): string {
  return join(home, 'Library', 'Application Support', 'orca', 'plugins-data', LEGACY_PLUGIN_KEY, 'storage.json')
}

/**
 * Strictly read-only inspection of a legacy storage.json file.
 * Rejects symlinks, directories, and oversized files before reading; never mutates the source.
 */
export async function readLegacyStorage(
  legacyPath: string,
  io: LegacyFileIO = {}
): Promise<Partial<Record<MigratableKey, unknown>>> {
  const lstatFn = io.lstat ?? lstat
  const readFileFn = io.readFile ?? readFile
  let stat: Awaited<ReturnType<typeof lstat>>
  try {
    stat = await lstatFn(legacyPath)
  } catch {
    return {}
  }
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size <= 0 || stat.size > MAX_LEGACY_BYTES) {
    return {}
  }
  let rawText: string
  try {
    rawText = await readFileFn(legacyPath, 'utf8')
  } catch {
    return {}
  }
  if (!rawText || rawText.length > MAX_LEGACY_BYTES) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return {}
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  const record = parsed as Record<string, unknown>
  const out: Partial<Record<MigratableKey, unknown>> = {}
  for (const key of MIGRATABLE_KEYS) {
    if (!Object.hasOwn(record, key)) continue
    const clean = sanitizeValue(key, record[key])
    if (clean.ok) out[key] = clean.value
  }
  return out
}

function hasConfiguredValue(key: MigratableKey, value: unknown): boolean {
  if (value === undefined || value === null || value === '') return false
  if (key === 'beta.layout.v1') {
    if (typeof value !== 'object' || Array.isArray(value)) return false
    const v = value as Record<string, unknown>
    return Boolean((typeof v.lead === 'string' && v.lead) || (Array.isArray(v.order) && v.order.length) || (v.effect === 'dash' || v.effect === 'electric'))
  }
  if (Array.isArray(value)) return value.length > 0
  return true
}

export async function migrateLegacyStorage(options: {
  storage: StorageLike
  currentPluginKey: string
  mode?: 'status' | 'auto' | 'import'
  overwrite?: boolean
  disableAuto?: boolean
  isolatedTestMode?: boolean
  legacyPath?: string
  allowedRoots?: string[]
  env?: Record<string, string | undefined>
  io?: LegacyFileIO
  now?: number
}): Promise<MigrationResult> {
  const mode = options.mode ?? 'auto'
  const sourceKey = LEGACY_PLUGIN_KEY
  const env = options.env ?? process.env

  if (options.currentPluginKey === sourceKey) {
    return { status: 'same_key', available: false, copiedKeys: [], legacyKeys: [], sourceKey }
  }

  // P0 unified isolation guard across ALL 3 modes (auto / status / import):
  // when migration is disabled, return immediately with ZERO filesystem access.
  if (isMigrationDisabled(env, options.disableAuto)) {
    return { status: 'disabled', available: false, copiedKeys: [], legacyKeys: [], sourceKey }
  }

  // For auto mode, check MIGRATION_MARKER and existing configuration BEFORE resolving or probing any path.
  if (mode === 'auto') {
    try {
      const marker = await options.storage.get(MIGRATION_MARKER).catch(() => undefined)
      if (marker) {
        return { status: 'already_migrated', available: false, copiedKeys: [], legacyKeys: [], sourceKey }
      }
      const [existingLayout, existingPortrait] = await Promise.all([
        options.storage.get('beta.layout.v1').catch(() => undefined),
        options.storage.get('beta.portrait.v1').catch(() => undefined)
      ])
      if (hasConfiguredValue('beta.layout.v1', existingLayout) || hasConfiguredValue('beta.portrait.v1', existingPortrait)) {
        return { status: 'already_configured', available: false, copiedKeys: [], legacyKeys: [], sourceKey }
      }
    } catch {
      return { status: 'error', available: false, copiedKeys: [], legacyKeys: [], sourceKey }
    }
  }

  // Unified controlled path resolution across ALL 3 modes (auto / status / import).
  const envLegacyPath = typeof env?.[ENV_LEGACY_STORAGE_PATH] === 'string' ? env[ENV_LEGACY_STORAGE_PATH] : undefined
  const hasExplicitOverride = options.legacyPath !== undefined || (envLegacyPath !== undefined && envLegacyPath.trim() !== '')
  let resolvedPath: string
  if (hasExplicitOverride) {
    const candidate = options.legacyPath !== undefined ? options.legacyPath : (envLegacyPath ?? '')
    const checked = resolveControlledLegacyPath(candidate, options.allowedRoots)
    if (!checked.ok) {
      return { status: 'invalid_legacy_path', available: false, copiedKeys: [], legacyKeys: [], sourceKey }
    }
    resolvedPath = checked.path
  } else if (isIsolatedTestMode(env, options.isolatedTestMode)) {
    // In isolated test mode, NEVER fall back to real user legacy storage.json in any mode.
    return { status: 'disabled', available: false, copiedKeys: [], legacyKeys: [], sourceKey }
  } else {
    resolvedPath = defaultLegacyStoragePath()
  }

  const legacy = await readLegacyStorage(resolvedPath, options.io)
  const legacyKeys = Object.keys(legacy) as MigratableKey[]
  if (!legacyKeys.length) {
    return { status: 'no_legacy', available: false, copiedKeys: [], legacyKeys: [], sourceKey }
  }
  if (mode === 'status') {
    return { status: 'available', available: true, copiedKeys: [], legacyKeys, sourceKey }
  }

  try {
    const overwrite = mode === 'import' ? Boolean(options.overwrite) : false
    const copiedKeys: MigratableKey[] = []
    for (const key of legacyKeys) {
      if (!overwrite) {
        const current = await options.storage.get(key).catch(() => undefined)
        if (hasConfiguredValue(key, current)) continue
      }
      await options.storage.set(key, legacy[key])
      copiedKeys.push(key)
    }
    if (copiedKeys.length || mode === 'auto') {
      await options.storage.set(MIGRATION_MARKER, {
        from: sourceKey,
        at: options.now ?? Date.now(),
        keys: copiedKeys
      })
    }
    return {
      status: copiedKeys.length ? 'migrated' : 'already_configured',
      available: true,
      copiedKeys,
      legacyKeys,
      sourceKey
    }
  } catch {
    return { status: 'error', available: true, copiedKeys: [], legacyKeys, sourceKey }
  }
}

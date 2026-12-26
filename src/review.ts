import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, type ReadStream } from 'node:fs'
import { lstat, mkdir, mkdtemp, open, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep, win32 } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const LOOPBACK_HOST = '127.0.0.1'
const LOOPBACK_ORIGIN_PREFIX = 'http' + '://' + LOOPBACK_HOST

export const DEFAULT_REVIEW_DIRS: readonly string[] = [
  '~/Downloads/交付',
  '~/.orca/bots/bot-3/inbox'
]

export const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp'])
export const ALLOWED_VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm'])
export const ALLOWED_AUDIO_EXTS = new Set(['.wav', '.mp3', '.m4a'])
export const ALLOWED_MEDIA_EXTS = new Set([...ALLOWED_IMAGE_EXTS, ...ALLOWED_VIDEO_EXTS, ...ALLOWED_AUDIO_EXTS])

export const MAX_IMAGE_BYTES = 12 * 1024 * 1024 // 12 MB
export const MAX_VIDEO_BYTES = 512 * 1024 * 1024 // 512 MB (streamed via Range 206, never base64)
export const MAX_AUDIO_BYTES = 64 * 1024 * 1024 // 64 MB
export const MAX_CROP_PNG_BYTES = 6 * 1024 * 1024 // 6 MB
export const MAX_SCAN_DEPTH = 3
export const MAX_SCAN_ITEMS = 160

export const REVIEW_DECISIONS_STORAGE_KEY = 'beta.review.decisions.v1'
export const REVIEW_CROPS_STORAGE_KEY = 'beta.review.crops.v1'
export const REVIEW_AUTOPASS_STORAGE_KEY = 'beta.review.autopass.v1'
export const REVIEW_OPTIN_STORAGE_KEY = 'beta.review.optin.v1'
export const THEME_STORAGE_KEY = 'beta.theme.v1'

const SKIP_DIR_NAMES = new Set(['node_modules', '.git', '.trash', '__pycache__', 'crops', 'UI-反馈包'])
const SKIP_DIR_SUBSTRINGS = ['备份-回退', '备份_回退', '.backup']

export type ReviewProject = '知核' | '探求' | '映照' | '造物' | 'Beta Hub' | '其他'
export type ReviewMediaType = 'ui' | 'video' | 'other'
export type ReviewItemKind = 'pair' | 'sbs_single' | 'manifest' | 'single' | 'video_single' | 'video_pair' | 'audio_single'
export type ReviewVerdict = 'take' | 'needs_work' | 'skip'
export type ReviewEffectiveStatus = 'pending' | 'stale' | 'auto_pass' | 'auto_archived' | 'library' | ReviewVerdict

export type OptInConfig = {
  rules: AutoPassRule[]
  includeIds: string[]
  excludedIds: string[]
}

export type ReviewImageRef = {
  path: string
  name: string
  ext: string
  size: number
  mtimeMs: number
  label: string
}

export type ReviewCropAnnotation = {
  id: string
  idx: number
  itemId: string
  versionKey?: string
  side: 'before' | 'after' | 'single'
  normRect: { x: number; y: number; w: number; h: number }
  pxRect: { x: number; y: number; w: number; h: number }
  note: string
  cropPath: string
  timecode?: string
  createdAt: number
}

export type AutoPassRule = {
  id: string
  matchType: 'project' | 'dir' | 'keyword' | 'item'
  value: string
  label: string
  createdAt: number
}

export type AutoPassConfig = {
  rules: AutoPassRule[]
  exemptIds: string[]
}

export type ReviewAiPrereview = {
  verdict: string
  summary: string
  matchedRules?: string[]
  source?: string
}

export type ReviewItem = {
  id: string
  group: ReviewProject
  mediaType: ReviewMediaType
  kind: ReviewItemKind
  title: string
  desc: string
  sourceFolder: string
  priority: string
  dir: string
  before: ReviewImageRef
  after: ReviewImageRef | null
  latestMtimeMs: number
  versionKey: string
  source: 'auto' | 'manifest'
  explicitReview?: boolean
  aiReview?: ReviewAiPrereview
}

export type ReviewDecision = {
  status: ReviewVerdict
  note: string
  updatedAt: number
  versionKey: string
  prevNote?: string
}

export type ReviewDecisionMap = Record<string, ReviewDecision>
export type ReviewCropMap = Record<string, ReviewCropAnnotation[]>

export type ReviewItemView = ReviewItem & {
  status: ReviewEffectiveStatus
  inQueue: boolean
  queueReason?: string
  archiveReason?: string
  note: string
  historyNote: string
  updatedAt: number | null
  crops: ReviewCropAnnotation[]
  autoPassRule?: string
}

export type ReviewStats = {
  total: number
  inQueue: number
  pending: number
  stale: number
  take: number
  needs_work: number
  skip: number
  auto_pass: number
  archived: number
  library: number
  unreviewed: number
  reviewed: number
  byMedia: { ui: number; video: number; other: number }
  byMediaLibrary: { ui: number; video: number; other: number }
  byGroupUnreviewed: Record<string, number>
}

export type ReviewScanResult = {
  roots: string[]
  items: ReviewItem[]
  skippedOversize: Array<{ path: string; size: number }>
  skippedOutside: string[]
  scanHash: string
  scannedAt: number
}

export type ReviewStatePayload = {
  roots: string[]
  items: ReviewItemView[]
  decisions: ReviewDecisionMap
  autoPass: AutoPassConfig
  optIn: OptInConfig
  stats: ReviewStats
  scanHash: string
  updatedAt: number
  skippedOversizeCount: number
  theme: string
  version?: string
  serverUrl?: string
  tabPageId?: string | null
}

export type ReviewStorageLike = {
  get: (key: string) => Promise<unknown>
  set: (key: string, value: unknown) => Promise<void>
}

export function expandHomeDir(raw: string, homeDir = homedir()): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (trimmed === '~') return homeDir
  if (/^~[\\/]/.test(trimmed)) {
    const pathJoin = /^[a-z]:[\\/]|^\\\\/i.test(homeDir) ? win32.join : join
    return pathJoin(homeDir, ...trimmed.slice(2).split(/[\\/]/))
  }
  return trimmed
}

export function parseReviewDirs(raw: unknown, homeDir = homedir()): string[] {
  if (raw === undefined || raw === null) {
    return DEFAULT_REVIEW_DIRS.map((p) => expandHomeDir(p, homeDir)).filter(Boolean)
  }
  if (typeof raw !== 'string') return []
  const trimmed = raw.trim()
  if (!trimmed) return []
  return [...new Set(trimmed.split(',').map((s) => expandHomeDir(s, homeDir)).filter(Boolean))].slice(0, 12)
}

export function isWithinRoot(targetReal: string, rootReal: string): boolean {
  if (!targetReal || !rootReal) return false
  const windows = /^[a-z]:[\\/]|^[\\/]{2}[^\\/]/i
  const win = windows.test(rootReal)
  if (win !== windows.test(targetReal)) return false
  const path = win ? win32 : { isAbsolute, relative, sep }
  if (!path.isAbsolute(rootReal) || !path.isAbsolute(targetReal)) return false
  const rel = path.relative(rootReal, targetReal)
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}

function shouldSkipDir(name: string): boolean {
  if (!name || (name.startsWith('.') && name !== '.orca')) return true
  if (SKIP_DIR_NAMES.has(name)) return true
  return SKIP_DIR_SUBSTRINGS.some((sub) => name.includes(sub))
}

export function classifyProject(filePath: string): ReviewProject {
  const lower = filePath.toLowerCase()
  if (filePath.includes('知核') || lower.includes('zhihe')) return '知核'
  if (filePath.includes('探求') || lower.includes('tanqiu')) return '探求'
  if (filePath.includes('映照') || lower.includes('yingzhao')) return '映照'
  if (filePath.includes('造物') || lower.includes('zaowu')) return '造物'
  if (
    lower.includes('beta-hub') ||
    lower.includes('beta hub') ||
    lower.includes('beta_hub') ||
    lower.includes('regia-beta') ||
    lower.includes('beta-for-orca')
  ) {
    return 'Beta Hub'
  }
  return '其他'
}

export function mimeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.png': return 'image/png'
    case '.jpg':
    case '.jpeg': return 'image/jpeg'
    case '.webp': return 'image/webp'
    case '.mp4': return 'video/mp4'
    case '.mov': return 'video/quicktime'
    case '.webm': return 'video/webm'
    case '.wav': return 'audio/wav'
    case '.mp3': return 'audio/mpeg'
    case '.m4a': return 'audio/mp4'
    default: return 'application/octet-stream'
  }
}

function sha1Short(text: string): string {
  return createHash('sha1').update(text).digest('hex').slice(0, 12)
}

export function computeVersionKey(before: ReviewImageRef, after: ReviewImageRef | null): string {
  const parts = [
    before.name,
    String(before.size),
    String(Math.round(before.mtimeMs)),
    after ? after.name : '',
    after ? String(after.size) : '',
    after ? String(Math.round(after.mtimeMs)) : ''
  ]
  return sha1Short(parts.join('|'))
}

function makeItemId(prefix: string, uniqueKey: string): string {
  return `${prefix}-${sha1Short(uniqueKey)}`
}

type PairRule = {
  a: RegExp
  b: RegExp
  labelA: string
  labelB: string
  tag: string
}

const PAIR_RULES: readonly PairRule[] = [
  { a: /(^|[-_.\s])before(?=$|[-_.\s])/i, b: /(^|[-_.\s])after(?=$|[-_.\s])/i, labelA: 'Before', labelB: 'After', tag: '对比' },
  { a: /(^|[-_.\s])mistwhite(?=$|[-_.\s])/i, b: /(^|[-_.\s])inkblack(?=$|[-_.\s])/i, labelA: 'Mist White', labelB: 'Ink Black', tag: '双主题' },
  { a: /(^|[-_.\s])1440x900(?=$|[-_.\s])/i, b: /(^|[-_.\s])1280x800(?=$|[-_.\s])/i, labelA: '1440×900', labelB: '1280×800', tag: '双尺寸' },
  { a: /(^|[-_.\s])afterglow(?=$|[-_.\s])/i, b: /(^|[-_.\s])gold[-_]?dark(?=$|[-_.\s])/i, labelA: 'Afterglow', labelB: 'Gold Dark', tag: '双主题' }
]

export async function validateSafeMediaPath(
  candidatePath: string,
  allowedRealRoots: string[],
  opts: { allowVideo?: boolean; allowAudio?: boolean; maxImageBytes?: number } = {}
): Promise<
  | { ok: true; realPath: string; size: number; mtimeMs: number; ext: string; name: string }
  | { ok: false; reason: 'invalid' | 'outside' | 'unsupported' | 'oversize' | 'missing'; size?: number }
> {
  if (!candidatePath || typeof candidatePath !== 'string' || candidatePath.includes('\0') || !isAbsolute(candidatePath)) {
    return { ok: false, reason: 'invalid' }
  }
  const ext = extname(candidatePath).toLowerCase()
  const isImg = ALLOWED_IMAGE_EXTS.has(ext)
  const isVid = Boolean(opts.allowVideo) && ALLOWED_VIDEO_EXTS.has(ext)
  const isAud = Boolean(opts.allowAudio) && ALLOWED_AUDIO_EXTS.has(ext)
  if (!isImg && !isVid && !isAud) {
    return { ok: false, reason: 'unsupported' }
  }
  let real: string
  let stat: Awaited<ReturnType<typeof lstat>>
  try {
    real = await realpath(candidatePath)
    stat = await lstat(real)
  } catch {
    return { ok: false, reason: 'missing' }
  }
  if (!stat.isFile() || extname(real).toLowerCase() !== ext) return { ok: false, reason: 'invalid' }
  if (!allowedRealRoots.some((root) => isWithinRoot(real, root))) {
    return { ok: false, reason: 'outside' }
  }
  const limit = isVid ? MAX_VIDEO_BYTES : isAud ? MAX_AUDIO_BYTES : (opts.maxImageBytes ?? MAX_IMAGE_BYTES)
  if (stat.size > limit) {
    return { ok: false, reason: 'oversize', size: stat.size }
  }
  return { ok: true, realPath: real, size: stat.size, mtimeMs: stat.mtimeMs, ext, name: basename(real) }
}

export async function validateSafeImagePath(
  candidatePath: string,
  allowedRealRoots: string[],
  maxBytes = MAX_IMAGE_BYTES
) {
  return validateSafeMediaPath(candidatePath, allowedRealRoots, { allowVideo: false, allowAudio: false, maxImageBytes: maxBytes })
}

async function resolveAllowedRoots(rawRoots: string[]): Promise<string[]> {
  const realRoots: string[] = []
  for (const r of rawRoots) {
    if (!r || r.includes('\0')) continue
    const expanded = expandHomeDir(r)
    if (!expanded || !isAbsolute(expanded)) continue
    try {
      const rp = await realpath(expanded)
      const st = await lstat(rp)
      if (st.isDirectory() && !realRoots.includes(rp)) realRoots.push(rp)
    } catch {
      // Directory does not exist yet or is unreadable
    }
  }
  return realRoots
}

function toImageRef(
  info: { realPath: string; name: string; ext: string; size: number; mtimeMs: number },
  label: string
): ReviewImageRef {
  return { path: info.realPath, name: info.name, ext: info.ext, size: info.size, mtimeMs: info.mtimeMs, label }
}

function normalizeStem(nameWithoutExt: string, pattern: RegExp): string {
  return nameWithoutExt.replace(pattern, '$1__PAIR__').toLowerCase().trim()
}

export async function scanReviewDirectories(
  rawRoots: string[],
  opts: { maxDepth?: number; maxItems?: number; maxImageBytes?: number; includeMedia?: boolean } = {}
): Promise<ReviewScanResult> {
  const maxDepth = Math.min(5, Math.max(0, opts.maxDepth ?? MAX_SCAN_DEPTH))
  const maxItems = Math.max(1, opts.maxItems ?? MAX_SCAN_ITEMS)
  const maxBytes = opts.maxImageBytes ?? MAX_IMAGE_BYTES
  const includeMedia = opts.includeMedia !== false

  const realRoots = await resolveAllowedRoots(rawRoots)
  const skippedOversize: Array<{ path: string; size: number }> = []
  const skippedOutside: string[] = []
  type FileRec = { realPath: string; name: string; ext: string; size: number; mtimeMs: number }
  const imagesByDir = new Map<string, FileRec[]>()
  const videosByDir = new Map<string, FileRec[]>()
  const audiosByDir = new Map<string, FileRec[]>()
  const manifestPaths: string[] = []
  const visitedDirs = new Set<string>()

  const pushFile = (rp: string, st: { size: number; mtimeMs: number }) => {
    const ext = extname(rp).toLowerCase()
    const bucket = dirname(rp)
    const rec: FileRec = { realPath: rp, name: basename(rp), ext, size: st.size, mtimeMs: st.mtimeMs }
    if (ALLOWED_IMAGE_EXTS.has(ext)) {
      if (st.size > maxBytes) skippedOversize.push({ path: rp, size: st.size })
      else {
        const list = imagesByDir.get(bucket) ?? []
        list.push(rec)
        imagesByDir.set(bucket, list)
      }
    } else if (includeMedia && ALLOWED_VIDEO_EXTS.has(ext)) {
      if (st.size > MAX_VIDEO_BYTES) skippedOversize.push({ path: rp, size: st.size })
      else {
        const list = videosByDir.get(bucket) ?? []
        list.push(rec)
        videosByDir.set(bucket, list)
      }
    } else if (includeMedia && ALLOWED_AUDIO_EXTS.has(ext)) {
      if (st.size > MAX_AUDIO_BYTES) skippedOversize.push({ path: rp, size: st.size })
      else {
        const list = audiosByDir.get(bucket) ?? []
        list.push(rec)
        audiosByDir.set(bucket, list)
      }
    }
  }

  async function walk(dir: string, depth: number): Promise<void> {
    if (visitedDirs.has(dir)) return
    visitedDirs.add(dir)
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const fullPath = join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        try {
          const target = await realpath(fullPath)
          if (!realRoots.some((r) => isWithinRoot(target, r))) {
            skippedOutside.push(fullPath)
            continue
          }
          const st = await lstat(target)
          if (st.isDirectory()) {
            if (depth < maxDepth && !shouldSkipDir(entry.name)) await walk(target, depth + 1)
          } else if (st.isFile()) {
            pushFile(target, st)
          }
        } catch {
          // broken symlink
        }
        continue
      }
      if (entry.isDirectory()) {
        if (depth < maxDepth && !shouldSkipDir(entry.name)) await walk(fullPath, depth + 1)
        continue
      }
      if (!entry.isFile()) continue
      if (entry.name === 'items.json' && /UI-Review/i.test(dir)) {
        manifestPaths.push(fullPath)
        continue
      }
      const ext = extname(entry.name).toLowerCase()
      if (!ALLOWED_MEDIA_EXTS.has(ext)) continue
      try {
        const rp = await realpath(fullPath)
        if (!realRoots.some((r) => isWithinRoot(rp, r))) {
          skippedOutside.push(rp)
          continue
        }
        const st = await lstat(rp)
        pushFile(rp, st)
      } catch {
        // unreadable
      }
    }
  }

  for (const root of realRoots) await walk(root, 0)

  const items: ReviewItem[] = []
  const consumedPaths = new Set<string>()

  // 1. Merge UI-Review*/items.json manifests
  for (const manifestPath of manifestPaths) {
    try {
      const realManifest = await realpath(manifestPath)
      if (!realRoots.some((r) => isWithinRoot(realManifest, r))) {
        skippedOutside.push(manifestPath)
        continue
      }
      const manifestStat = await lstat(realManifest)
      if (!manifestStat.isFile() || manifestStat.size > 2 * 1024 * 1024) continue
      const raw = JSON.parse(await readFile(realManifest, 'utf8'))
      const entries = Array.isArray(raw?.items) ? raw.items : []
      const baseDir = dirname(realManifest)
      const imgDir = join(baseDir, 'images')
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue
        const beforeName = typeof entry.before === 'string' ? entry.before.trim() : ''
        const afterName = typeof entry.after === 'string' ? entry.after.trim() : ''
        if (!beforeName) continue

        const resolveCandidate = async (relName: string) => {
          if (!isAbsolute(relName)) relName = relName.replace(/[\\/]/g, sep)
          const direct = resolve(baseDir, relName)
          const r1 = await validateSafeImagePath(direct, realRoots, maxBytes)
          if (r1.ok || r1.reason === 'outside' || r1.reason === 'oversize') return r1
          return validateSafeImagePath(resolve(imgDir, relName), realRoots, maxBytes)
        }

        const beforeInfo = await resolveCandidate(beforeName)
        if (!beforeInfo.ok) {
          if (beforeInfo.reason === 'outside') skippedOutside.push(resolve(baseDir, beforeName))
          if (beforeInfo.reason === 'oversize' && beforeInfo.size) skippedOversize.push({ path: resolve(baseDir, beforeName), size: beforeInfo.size })
          continue
        }
        const afterInfo = afterName ? await resolveCandidate(afterName) : null
        const validAfter = afterInfo && afterInfo.ok ? afterInfo : null
        const beforeRef = toImageRef(beforeInfo, typeof entry.before_label === 'string' && entry.before_label ? entry.before_label : 'Before')
        const afterRef = validAfter ? toImageRef(validAfter, typeof entry.after_label === 'string' && entry.after_label ? entry.after_label : 'After') : null

        consumedPaths.add(beforeRef.path)
        if (afterRef) consumedPaths.add(afterRef.path)
        const latestMtimeMs = Math.max(beforeRef.mtimeMs, afterRef?.mtimeMs ?? 0)
        const group = classifyProject(`${entry.group || ''} ${entry.title || ''} ${realManifest} ${beforeRef.path}`)
        const id =
          typeof entry.id === 'string' && /^[A-Za-z0-9._:-]{1,64}$/.test(entry.id)
            ? `m-${entry.id}`
            : makeItemId('m', `${realManifest}:${beforeRef.path}:${afterRef?.path ?? ''}`)

        const explicitReview =
          entry.needs_human_review === true ||
          entry.needsBossReview === true ||
          entry.review_required === true ||
          /needs[-_ ]?boss[-_ ]?review/i.test(`${beforeRef.path} ${afterRef?.path || ''} ${entry.title || ''}`)

        items.push({
          id,
          group,
          mediaType: 'ui',
          kind: 'manifest',
          title: typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : beforeRef.name,
          desc: typeof entry.desc === 'string' ? entry.desc.trim() : '',
          sourceFolder: basename(baseDir),
          priority: typeof entry.priority === 'string' && entry.priority.trim() ? entry.priority.trim() : '清单',
          dir: baseDir,
          before: beforeRef,
          after: afterRef,
          latestMtimeMs,
          versionKey: computeVersionKey(beforeRef, afterRef),
          source: 'manifest',
          ...(explicitReview ? { explicitReview: true } : {})
        })
      }
    } catch {
      // Ignore malformed items.json
    }
  }

  // 2. Scan images: side-by-side*.png and pairs
  for (const [dir, fileList] of imagesByDir.entries()) {
    const remaining = fileList.filter((f) => !consumedPaths.has(f.realPath))
    const folderTag = basename(dir)

    for (const f of remaining) {
      if (/side[-_ ]?by[-_ ]?side/i.test(f.name)) {
        consumedPaths.add(f.realPath)
        const beforeRef = toImageRef(f, '并排对比图')
        items.push({
          id: makeItemId('sbs', f.realPath),
          group: classifyProject(f.realPath),
          mediaType: 'ui',
          kind: 'sbs_single',
          title: `${f.name.replace(f.ext, '')} · ${folderTag}`,
          desc: relative(realRoots[0] ?? dir, f.realPath).startsWith('..') ? folderTag : relative(realRoots[0] ?? dir, f.realPath),
          sourceFolder: folderTag,
          priority: '对比图',
          dir,
          before: beforeRef,
          after: null,
          latestMtimeMs: f.mtimeMs,
          versionKey: computeVersionKey(beforeRef, null),
          source: 'auto',
          ...(/needs[-_ ]?boss[-_ ]?review/i.test(f.realPath) ? { explicitReview: true } : {})
        })
      }
    }

    const unpaired = fileList.filter((f) => !consumedPaths.has(f.realPath))
    for (const rule of PAIR_RULES) {
      const aMap = new Map<string, FileRec>()
      const bMap = new Map<string, FileRec>()
      for (const f of unpaired) {
        if (consumedPaths.has(f.realPath)) continue
        const stem = f.name.slice(0, f.name.length - f.ext.length)
        if (rule.a.test(stem)) aMap.set(normalizeStem(stem, rule.a), f)
        else if (rule.b.test(stem)) bMap.set(normalizeStem(stem, rule.b), f)
      }
      for (const [key, fileA] of aMap.entries()) {
        const fileB = bMap.get(key)
        if (!fileB || fileA.realPath === fileB.realPath) continue
        if (consumedPaths.has(fileA.realPath) || consumedPaths.has(fileB.realPath)) continue
        consumedPaths.add(fileA.realPath)
        consumedPaths.add(fileB.realPath)
        const beforeRef = toImageRef(fileA, rule.labelA)
        const afterRef = toImageRef(fileB, rule.labelB)
        const cleanTitle = key.replace(/__pair__/gi, '').replace(/[-_.\s]+/g, ' ').trim() || folderTag
        items.push({
          id: makeItemId('pair', `${fileA.realPath}|${fileB.realPath}`),
          group: classifyProject(`${dir}/${cleanTitle}`),
          mediaType: 'ui',
          kind: 'pair',
          title: cleanTitle,
          desc: `${folderTag} · ${fileA.name} ↔ ${fileB.name}`,
          sourceFolder: folderTag,
          priority: rule.tag,
          dir,
          before: beforeRef,
          after: afterRef,
          latestMtimeMs: Math.max(fileA.mtimeMs, fileB.mtimeMs),
          versionKey: computeVersionKey(beforeRef, afterRef),
          source: 'auto',
          ...(/needs[-_ ]?boss[-_ ]?review/i.test(`${fileA.realPath} ${fileB.realPath}`) ? { explicitReview: true } : {})
        })
      }
    }
  }

  // 3. Scan videos (.mp4 / .mov / .webm) — streamed via Range 206, never base64
  for (const [dir, fileList] of videosByDir.entries()) {
    const folderTag = basename(dir)
    const sorted = [...fileList].sort((a, b) => b.mtimeMs - a.mtimeMs)
    const used = new Set<string>()
    // Auto-pair adjacent version stems if present (e.g., foo-v1.mp4 vs foo-v2.mp4)
    const byNorm = new Map<string, FileRec[]>()
    for (const f of sorted) {
      const norm = f.name.replace(/[-_.]?(v\d+(?:\.\d+)*|r\d+)(?=\.[^.]+$)/i, '').toLowerCase()
      const arr = byNorm.get(norm) ?? []
      arr.push(f)
      byNorm.set(norm, arr)
    }
    for (const [, arr] of byNorm.entries()) {
      if (arr.length >= 2) {
        const afterF = arr[0]
        const beforeF = arr[1]
        used.add(afterF.realPath)
        used.add(beforeF.realPath)
        const beforeRef = toImageRef(beforeF, beforeF.name)
        const afterRef = toImageRef(afterF, afterF.name)
        items.push({
          id: makeItemId('vpair', `${beforeF.realPath}|${afterF.realPath}`),
          group: classifyProject(afterF.realPath),
          mediaType: 'video',
          kind: 'video_pair',
          title: `${afterF.name.replace(afterF.ext, '')} 对比`,
          desc: `${folderTag} · ${beforeF.name} ↔ ${afterF.name}`,
          sourceFolder: folderTag,
          priority: '视频对比',
          dir,
          before: beforeRef,
          after: afterRef,
          latestMtimeMs: Math.max(beforeF.mtimeMs, afterF.mtimeMs),
          versionKey: computeVersionKey(beforeRef, afterRef),
          source: 'auto'
        })
      }
    }
    for (const f of sorted) {
      if (used.has(f.realPath)) continue
      const beforeRef = toImageRef(f, '视频样片')
      items.push({
        id: makeItemId('vid', f.realPath),
        group: classifyProject(f.realPath),
        mediaType: 'video',
        kind: 'video_single',
        title: f.name.replace(f.ext, ''),
        desc: `${folderTag} · ${(f.size / (1024 * 1024)).toFixed(1)} MB`,
        sourceFolder: folderTag,
        priority: '视频',
        dir,
        before: beforeRef,
        after: null,
        latestMtimeMs: f.mtimeMs,
        versionKey: computeVersionKey(beforeRef, null),
        source: 'auto',
        ...(/needs[-_ ]?boss[-_ ]?review/i.test(f.realPath) ? { explicitReview: true } : {})
      })
    }
  }

  // 4. Lightweight audio (.wav / .mp3 / .m4a)
  for (const [dir, fileList] of audiosByDir.entries()) {
    const folderTag = basename(dir)
    for (const f of fileList) {
      const beforeRef = toImageRef(f, '音频')
      items.push({
        id: makeItemId('aud', f.realPath),
        group: classifyProject(f.realPath),
        mediaType: 'other',
        kind: 'audio_single',
        title: f.name.replace(f.ext, ''),
        desc: `${folderTag} · ${(f.size / 1024).toFixed(0)} KB`,
        sourceFolder: folderTag,
        priority: '音频',
        dir,
        before: beforeRef,
        after: null,
        latestMtimeMs: f.mtimeMs,
        versionKey: computeVersionKey(beforeRef, null),
        source: 'auto',
        ...(/needs[-_ ]?boss[-_ ]?review/i.test(f.realPath) ? { explicitReview: true } : {})
      })
    }
  }

  // 5. Optional lightweight AI / Baogong pre-review enrichment (silent when absent)
  const preReviewCache = new Map<string, ReviewAiPrereview | null>()
  async function loadDirAiPrereview(dir: string): Promise<ReviewAiPrereview | null> {
    if (preReviewCache.has(dir)) return preReviewCache.get(dir) ?? null
    for (const fname of ['ai-prereview.json', 'AI_REVIEW.json', 'READY_FOR_ORCA.json']) {
      try {
        const fp = await realpath(join(dir, fname))
        if (!realRoots.some(root => isWithinRoot(fp,root))) continue
        const stat = await lstat(fp)
        if (!stat.isFile() || stat.size > 1024 * 1024) continue
        const raw = JSON.parse(await readFile(fp, 'utf8'))
        if (!raw || typeof raw !== 'object') continue
        const verdict = String(raw.verdict || raw.result || raw.status || '').trim()
        const summary = String(raw.summary || raw.note || raw.conclusion || '').trim().slice(0, 140)
        if (!verdict && !summary) continue
        const matchedRules = Array.isArray(raw.matchedRules)
          ? raw.matchedRules.filter((x: unknown): x is string => typeof x === 'string').slice(0, 6)
          : undefined
        const parsed: ReviewAiPrereview = {
          verdict: verdict || '已预审',
          summary: summary || '已附预审结论',
          ...(matchedRules?.length ? { matchedRules } : {}),
          source: fname
        }
        preReviewCache.set(dir, parsed)
        return parsed
      } catch {
        // Not present or unreadable — stay silent
      }
    }
    preReviewCache.set(dir, null)
    return null
  }
  // Several deliveries can reuse the same manifest-local ID. Never let one
  // item's image, note or decision resolve to a different delivery.
  const counts = new Map<string, number>()
  for (const item of items) counts.set(item.id, (counts.get(item.id) ?? 0) + 1)
  const unique = new Map<string, ReviewItem>()
  for (const item of items) {
    if (item.source === 'manifest' && counts.get(item.id)! > 1) {
      item.id = makeItemId('delivery', JSON.stringify([item.dir, item.id, item.before.path, item.after?.path]))
    }
    unique.set(item.id, item)
  }
  const capped = [...unique.values()].sort((a, b) => b.latestMtimeMs - a.latestMtimeMs || a.title.localeCompare(b.title)).slice(0, maxItems)
  for (const it of capped) {
    const pre = await loadDirAiPrereview(it.dir)
    if (pre) it.aiReview = pre
  }

  const scanHash = sha1Short(capped.map((i) => `${i.id}:${i.versionKey}`).join('|'))

  return { roots: realRoots, items: capped, skippedOversize, skippedOutside, scanHash, scannedAt: Date.now() }
}

export function matchRuleList(item: ReviewItem, rules: AutoPassRule[]): AutoPassRule | null {
  for (const r of rules) {
    const v = r.value.trim().toLowerCase()
    if (!v) continue
    if (r.matchType === 'item' && item.id.toLowerCase() === v) return r
    if (r.matchType === 'project' && item.group.toLowerCase() === v) return r
    if (r.matchType === 'dir' && (item.sourceFolder.toLowerCase().includes(v) || item.dir.toLowerCase().includes(v))) return r
    if (r.matchType === 'keyword' && `${item.title} ${item.before.name} ${item.after?.name || ''} ${item.sourceFolder}`.toLowerCase().includes(v)) return r
  }
  return null
}

export function matchAutoPassRule(item: ReviewItem, config: AutoPassConfig): AutoPassRule | null {
  if (config.exemptIds.includes(item.id)) return null
  return matchRuleList(item, config.rules)
}

export function matchCompletedTask(item: ReviewItem, completedHints: string[]): string | null {
  if (!completedHints.length) return null
  const hay = `${item.sourceFolder} ${item.title} ${item.before.name}`.toLowerCase()
  for (const raw of completedHints) {
    const token = raw.trim().toLowerCase()
    if (token.length < 3) continue
    // Match exact substring on folder/title/filename (handles Chinese & version tokens cleanly)
    if (hay.includes(token)) return raw.trim()
  }
  return null
}

export function isItemInReviewQueue(
  item: ReviewItem,
  optIn: OptInConfig = { rules: [], includeIds: [], excludedIds: [] }
): { inQueue: boolean; reason?: string } {
  if (optIn.excludedIds.includes(item.id)) return { inQueue: false }
  if (optIn.includeIds.includes(item.id)) return { inQueue: true, reason: '手动加入待批' }
  if (item.explicitReview) return { inQueue: true, reason: '显式标记需人工审核' }
  const matched = matchRuleList(item, optIn.rules)
  if (matched) return { inQueue: true, reason: `命中审核规则：${matched.label || matched.value}` }
  // Default quiet / opt-in mode: audio & ordinary scanned files NEVER auto-flood 待批
  return { inQueue: false }
}

export function effectiveStatus(
  item: Pick<ReviewItem, 'versionKey'>,
  decision: ReviewDecision | undefined,
  autoRule?: AutoPassRule | null
): ReviewEffectiveStatus {
  if (autoRule && !decision) return 'auto_pass'
  if (!decision) return 'pending'
  if (decision.versionKey !== item.versionKey) return autoRule ? 'auto_pass' : 'stale'
  return decision.status
}

export function decorateReviewItems(
  items: ReviewItem[],
  decisions: ReviewDecisionMap,
  crops: ReviewCropMap = {},
  autoPass: AutoPassConfig = { rules: [], exemptIds: [] },
  optIn: OptInConfig = { rules: [], includeIds: [], excludedIds: [] },
  completedHints: string[] = []
): ReviewItemView[] {
  return items.map((item) => {
    const dec = decisions[item.id]
    const rule = matchAutoPassRule(item, autoPass)
    const manualPin = optIn.includeIds.includes(item.id)
    const qInfo = isItemInReviewQueue(item, optIn)
    const completedMatch = !manualPin ? matchCompletedTask(item, completedHints) : null

    let status: ReviewEffectiveStatus
    let inQueue = qInfo.inQueue
    let archiveReason: string | undefined

    if (rule && !manualPin && (!dec || dec.versionKey !== item.versionKey)) {
      status = 'auto_pass'
      inQueue = false
      archiveReason = `免审规则：${rule.label || rule.value}`
    } else if (completedMatch && !manualPin && (!dec || dec.versionKey !== item.versionKey)) {
      // Completed task automatically clears pending/stale badge so Boss has zero anxiety
      status = 'auto_archived'
      inQueue = false
      archiveReason = `对应任务已完成（${completedMatch}），已自动清空待审标记`
    } else if (inQueue) {
      status = effectiveStatus(item, dec, rule)
    } else if (dec && dec.versionKey === item.versionKey) {
      // Preserve explicit manual decision history without putting it back in queue
      status = dec.status
      inQueue = false
    } else {
      // Default: quiet library asset (NOT in 待批, NOT counted in badge!)
      status = 'library'
      inQueue = false
    }

    return {
      ...item,
      status,
      inQueue,
      ...(inQueue && qInfo.reason ? { queueReason: qInfo.reason } : {}),
      ...(archiveReason ? { archiveReason } : {}),
      note: dec?.versionKey === item.versionKey ? dec.note : '',
      historyNote: status === 'stale' ? (dec?.note ?? dec?.prevNote ?? '') : (dec?.prevNote ?? ''),
      updatedAt: dec?.versionKey === item.versionKey ? dec.updatedAt : (status === 'auto_pass' ? (rule?.createdAt ?? item.latestMtimeMs) : null),
      crops: (crops[item.id] ?? [])
        .filter(c => c.versionKey ? c.versionKey === item.versionKey : dec?.versionKey === item.versionKey)
        .map((c, i) => ({ ...c, idx: i + 1 })),
      ...(rule && status === 'auto_pass' ? { autoPassRule: rule.label || `${rule.matchType}:${rule.value}` } : {})
    }
  })
}

export function computeReviewStats(items: ReviewItemView[]): ReviewStats {
  let inQueue = 0, pending = 0, stale = 0, take = 0, needs_work = 0, skip = 0, auto_pass = 0, archived = 0, library = 0
  const byMedia = { ui: 0, video: 0, other: 0 }
  const byMediaLibrary = { ui: 0, video: 0, other: 0 }
  const byGroupUnreviewed: Record<string, number> = {}
  for (const it of items) {
    byMediaLibrary[it.mediaType] = (byMediaLibrary[it.mediaType] || 0) + 1
    if (it.inQueue) inQueue++
    if (it.status === 'pending') pending++
    else if (it.status === 'stale') stale++
    else if (it.status === 'take') take++
    else if (it.status === 'needs_work') needs_work++
    else if (it.status === 'skip') skip++
    else if (it.status === 'auto_pass') auto_pass++
    else if (it.status === 'auto_archived') archived++
    else if (it.status === 'library') library++

    // Only items explicitly in the review queue count toward Boss's badge / unreviewed counts!
    if (it.inQueue && (it.status === 'pending' || it.status === 'stale')) {
      byMedia[it.mediaType] = (byMedia[it.mediaType] || 0) + 1
      byGroupUnreviewed[it.group] = (byGroupUnreviewed[it.group] || 0) + 1
    }
  }
  return {
    total: items.length,
    inQueue,
    pending,
    stale,
    take,
    needs_work,
    skip,
    auto_pass,
    archived,
    library,
    unreviewed: pending + stale,
    reviewed: items.filter((i) => i.inQueue && (i.status === 'take' || i.status === 'needs_work' || i.status === 'skip')).length,
    byMedia,
    byMediaLibrary,
    byGroupUnreviewed
  }
}

export function sanitizeOptIn(raw: unknown): OptInConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { rules: [], includeIds: [], excludedIds: [] }
  const r = raw as Record<string, unknown>
  const rules: AutoPassRule[] = Array.isArray(r.rules)
    ? r.rules
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .filter((x) => ['project', 'dir', 'keyword', 'item'].includes(String(x.matchType)) && typeof x.value === 'string' && x.value.trim())
        .slice(0, 60)
        .map((x) => ({
          id: typeof x.id === 'string' && x.id ? x.id : sha1Short(`${x.matchType}:${x.value}`),
          matchType: x.matchType as AutoPassRule['matchType'],
          value: String(x.value).trim().slice(0, 120),
          label: typeof x.label === 'string' && x.label.trim() ? x.label.trim().slice(0, 80) : `${x.matchType}: ${x.value}`,
          createdAt: typeof x.createdAt === 'number' ? x.createdAt : Date.now()
        }))
    : []
  const includeIds = Array.isArray(r.includeIds) ? r.includeIds.filter((x): x is string => typeof x === 'string').slice(0, 200) : []
  const excludedIds = Array.isArray(r.excludedIds) ? r.excludedIds.filter((x): x is string => typeof x === 'string').slice(0, 200) : []
  return { rules, includeIds, excludedIds }
}

export function sanitizeDecisions(raw: unknown): ReviewDecisionMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: ReviewDecisionMap = {}
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const v = value as Record<string, unknown>
    if (v.status !== 'take' && v.status !== 'needs_work' && v.status !== 'skip') continue
    if (typeof v.versionKey !== 'string' || !v.versionKey) continue
    out[id] = {
      status: v.status,
      note: typeof v.note === 'string' ? v.note.slice(0, 1000) : '',
      updatedAt: typeof v.updatedAt === 'number' && Number.isFinite(v.updatedAt) ? v.updatedAt : Date.now(),
      versionKey: v.versionKey,
      ...(typeof v.prevNote === 'string' && v.prevNote ? { prevNote: v.prevNote.slice(0, 1000) } : {})
    }
  }
  return out
}

export function sanitizeAutoPass(raw: unknown): AutoPassConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { rules: [], exemptIds: [] }
  const r = raw as Record<string, unknown>
  const rules: AutoPassRule[] = Array.isArray(r.rules)
    ? r.rules
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .filter((x) => ['project', 'dir', 'keyword', 'item'].includes(String(x.matchType)) && typeof x.value === 'string' && x.value.trim())
        .slice(0, 60)
        .map((x) => ({
          id: typeof x.id === 'string' && x.id ? x.id : sha1Short(`${x.matchType}:${x.value}`),
          matchType: x.matchType as AutoPassRule['matchType'],
          value: String(x.value).trim().slice(0, 120),
          label: typeof x.label === 'string' && x.label.trim() ? x.label.trim().slice(0, 80) : `${x.matchType}: ${x.value}`,
          createdAt: typeof x.createdAt === 'number' ? x.createdAt : Date.now()
        }))
    : []
  const exemptIds = Array.isArray(r.exemptIds) ? r.exemptIds.filter((x): x is string => typeof x === 'string').slice(0, 200) : []
  return { rules, exemptIds }
}

const STATUS_LABEL: Record<ReviewEffectiveStatus, string> = {
  pending: '待审',
  stale: '新版本待复审',
  auto_pass: '默认通过（免审）',
  auto_archived: '已完成自动归档',
  library: '素材库（未送审）',
  take: '已人工通过',
  needs_work: '打回',
  skip: '跳过'
}

export function exportDecisionsMarkdown(items: ReviewItemView[], now = Date.now(), onlyIds?: string[]): string {
  const scope = onlyIds === undefined ? items : items.filter(item => onlyIds.includes(item.id))
  const stats = computeReviewStats(scope)
  const dt = new Date(now).toISOString().replace('T', ' ').slice(0, 19)
  const lines: string[] = [
    '# UI / 视频动态审稿返修单',
    '',
    `- 生成时间：${dt}`,
    `- 统计：共 ${stats.total} 项 · 打回 ${stats.needs_work} · 通过 ${stats.take} · 跳过 ${stats.skip} · 待审 ${stats.unreviewed}`,
    ''
  ]

  let list = onlyIds !== undefined
    ? scope
    : items.filter((i) => i.status === 'needs_work' || i.crops.length > 0 || i.status === 'stale' || i.status === 'take' || i.status === 'skip')
  if (onlyIds === undefined && !list.length) list = items.filter((i) => i.status !== 'auto_pass')

  if (!list.length) {
    lines.push('_当前无待修改或已批注条目。_')
  } else {
    for (const item of list) {
      const fileNames = item.after ? `${item.before.name} ↔ ${item.after.name}` : item.before.name
      const absPaths = item.after ? `${item.before.path} | ${item.after.path}` : item.before.path
      const updated = item.updatedAt ? new Date(item.updatedAt).toISOString().replace('T', ' ').slice(0, 19) : '—'
      lines.push(`## [${STATUS_LABEL[item.status]}] ${item.group} · ${item.title}`)
      lines.push(`- 类型：${item.mediaType === 'video' ? '视频' : item.mediaType === 'other' ? '音频/其他' : 'UI 设计'}`)
      lines.push(`- 文件名：${fileNames}`)
      lines.push(`- 绝对路径：${absPaths}`)
      lines.push(`- 判定：${STATUS_LABEL[item.status]}`)
      lines.push(`- 总体批注：${item.note || '（无）'}`)
      if (item.crops.length) {
        lines.push(`- 局部框选/截帧批注（共 ${item.crops.length} 处）：`)
        for (const c of item.crops) {
          const tc = c.timecode ? ` · 时间码 ${c.timecode}` : ''
          lines.push(`  ${c.idx}. [${c.side}${tc}] 坐标 (${c.pxRect.x}, ${c.pxRect.y}, ${c.pxRect.w}×${c.pxRect.h}px)：${c.note || '需调整此处'}`)
          lines.push(`     裁剪图：${c.cropPath}`)
        }
      }
      if (item.status === 'stale' && item.historyNote) {
        lines.push(`- 历史批注参考：${item.historyNote}`)
      }
      lines.push(`- 更新时间：${updated}`)
      lines.push('')
    }
  }

  if (stats.auto_pass > 0) {
    lines.push(`> 附：已按规则默认通过 ${stats.auto_pass} 项（完整记录保存在插件「已完 → 已免审」中）。`)
  }
  return lines.join('\n')
}

const CRITERIA_BUCKETS: Array<{ id: string; label: string; pattern: RegExp }> = [
  { id: 'visual', label: '视觉模板与审美', pattern: /丑|模板|审美|配色|主题|黑|白|边框|阴影|玻璃|水母|1:1|参考图|好看/i },
  { id: 'audio', label: '音频与配音', pattern: /声音|无声|静音|配音|音画|字幕|响度|杂音|bgm/i },
  { id: 'layout', label: '尺寸与排版', pattern: /尺寸|排版|对齐|间距|留白|裁切|重叠|空白|高度|宽度|折叠|居中|溢出/i },
  { id: 'interaction', label: '交互与反馈', pattern: /闪烁|卡顿|跳跃|焦点|点击|按钮|打回|撤销|弹窗|自动|回车|拖动|热区/i },
  { id: 'sync', label: '数据与同步', pattern: /计数|同步|数量|统计|显示\s*0|绑定|漏|错|假数据|持久化|刷新|缓存/i }
]

export function buildAcceptanceStandards(items: ReviewItemView[], now = Date.now()) {
  const dt = new Date(now).toISOString().replace('T', ' ').slice(0, 19)
  const rejected = items.filter((i) => i.status === 'needs_work' || i.crops.length > 0)
  const groups = new Map<string, { label: string; rules: Array<{ item: string; project: string; note: string; timecode?: string }> }>()
  for (const b of CRITERIA_BUCKETS) groups.set(b.id, { label: b.label, rules: [] })
  groups.set('other', { label: '其他改进要求', rules: [] })

  const pushText = (it: ReviewItemView, text: string, timecode?: string) => {
    const clean = text.trim()
    if (!clean) return
    const matched = CRITERIA_BUCKETS.find((b) => b.pattern.test(clean))
    const bucket = groups.get(matched ? matched.id : 'other')!
    if (!bucket.rules.some((r) => r.note === clean && r.item === it.title)) {
      bucket.rules.push({ item: it.title, project: it.group, note: clean, ...(timecode ? { timecode } : {}) })
    }
  }

  for (const it of rejected) {
    if (it.note) pushText(it, it.note)
    for (const c of it.crops) {
      if (c.note) pushText(it, c.note, c.timecode)
    }
  }

  const categories = [...groups.entries()]
    .filter(([, g]) => g.rules.length > 0)
    .map(([id, g]) => ({ id, label: g.label, count: g.rules.length, rules: g.rules }))

  const mdLines = [
    '# Boss 质量验收标准（基于历史打回与批注聚类）',
    '',
    `- 生成时间：${dt}`,
    `- 样本数：${rejected.length} 条打回/带批注记录，聚类为 ${categories.length} 个维度`,
    '',
    '> 用途：直接喂给包公 / DOT / Gemini.app 作为一二关验收清单与预审标准。',
    ''
  ]
  if (!categories.length) {
    mdLines.push('_当前暂无打回或局部批注样本。_')
  } else {
    for (const cat of categories) {
      mdLines.push(`## ${cat.label}（${cat.count} 条）`)
      for (const r of cat.rules) {
        const tc = r.timecode ? ` @${r.timecode}` : ''
        mdLines.push(`- [ ] **${r.project} · ${r.item}**${tc}：${r.note}`)
      }
      mdLines.push('')
    }
  }

  return {
    generatedAt: dt,
    sampleCount: rejected.length,
    categories,
    markdown: mdLines.join('\n'),
    json: JSON.stringify({ generatedAt: dt, sampleCount: rejected.length, categories }, null, 2)
  }
}

export class ThumbnailCache {
  private readonly cache = new Map<string, string>()
  private readonly maxEntries: number
  constructor(maxEntries = 80) {
    this.maxEntries = maxEntries
  }
  get(key: string): string | undefined {
    const val = this.cache.get(key)
    if (val === undefined) return undefined
    this.cache.delete(key)
    this.cache.set(key, val)
    return val
  }
  set(key: string, value: string): void {
    if (this.cache.has(key)) this.cache.delete(key)
    else if (this.cache.size >= this.maxEntries) {
      const oldest = this.cache.keys().next().value
      if (oldest !== undefined) this.cache.delete(oldest)
    }
    this.cache.set(key, value)
  }
  clear(): void {
    this.cache.clear()
  }
}

export type ReviewServiceDeps = {
  storage: ReviewStorageLike
  getDirs: () => Promise<string[]>
  panelDir: string
  feedbackRootDir?: string
  getCompletedHints?: () => string[]
  onStateChange?: (payload: ReviewStatePayload) => void
  execCli?: (args: string[]) => Promise<string>
  now?: () => number
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

function sendText(res: ServerResponse, status: number, text: string, contentType = 'text/plain; charset=utf-8'): void {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' })
  res.end(text)
}

function readBody(req: IncomingMessage, maxBytes = 8 * 1024 * 1024): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    let total = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      total += chunk.length
      if (total > maxBytes) {
        req.destroy()
        rejectPromise(new Error('Body too large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolvePromise(Buffer.concat(chunks).toString('utf8')))
    req.on('error', rejectPromise)
  })
}

export function standaloneReviewHtml(token: string, theme = 'orca'): string {
  const safeToken = JSON.stringify(token)
  const safeTheme = /^[a-z0-9_-]{1,24}$/i.test(theme) ? theme : 'orca'
  return `<!doctype html>
<html lang="zh-CN" data-theme="${safeTheme}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Beta Hub · 全能动态审稿台</title>
<link rel="stylesheet" href="/panel/regia.css?t=${encodeURIComponent(token)}" />
<link rel="stylesheet" href="/panel/beta.css?t=${encodeURIComponent(token)}" />
<link rel="stylesheet" href="/panel/theme.css?t=${encodeURIComponent(token)}" />
<link rel="stylesheet" href="/panel/review.css?t=${encodeURIComponent(token)}" />
<style>
  html, body { height: 100%; margin: 0; background: var(--bg, #0c0c0e); color: var(--testo, #f2f2f5); overflow: hidden; }
  #review-standalone { height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
</style>
</head>
<body class="review-standalone-body">
  <div id="review-standalone"></div>
  <script type="module">
    import { mountReviewApp } from '/panel/review.js?t=${encodeURIComponent(token)}'
    const TOKEN = ${safeToken}
    const headers = { 'X-Review-Token': TOKEN }
    const post = (url, body) => fetch(url + '?t=' + encodeURIComponent(TOKEN), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {})
    }).then(async r => {
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || '操作失败，请刷新后重试')
      return data
    })
    const transport = {
      mode: 'http',
      token: TOKEN,
      getState: () => fetch('/api/state?t=' + encodeURIComponent(TOKEN), { headers }).then(r => r.json()),
      refresh: () => post('/api/refresh'),
      saveDecision: (payload) => post('/api/decision', payload).then(d => d.state ?? d),
      saveBatch: (payload) => post('/api/batch', payload).then(d => d.state ?? d),
      saveCrop: (payload) => post('/api/crop', payload),
      deleteCrop: (payload) => post('/api/crop-delete', payload),
      updateAutoPass: (payload) => post('/api/autopass', payload).then(d => d.state ?? d),
      updateOptIn: (payload) => post('/api/optin', payload).then(d => d.state ?? d),
      sendFeedback: (payload) => post('/api/send-feedback', payload),
      exportStandards: () => post('/api/export-standards', {}),
      getExport: (scope) => post('/api/export', scope).then(d => d.markdown),
      getThumbnail: (id, side) => Promise.resolve({ ok: true, url: '/thumb/' + encodeURIComponent(id) + '/' + side + '?t=' + encodeURIComponent(TOKEN) }),
      setTheme: (id) => post('/api/theme', { theme: id }),
      imageUrl: (itemId, side) => '/img/' + encodeURIComponent(itemId) + '/' + encodeURIComponent(side) + '?t=' + encodeURIComponent(TOKEN),
      mediaUrl: (itemId, side) => '/media/' + encodeURIComponent(itemId) + '/' + encodeURIComponent(side) + '?t=' + encodeURIComponent(TOKEN),
      cropUrl: (cropId) => '/crop/' + encodeURIComponent(cropId) + '?t=' + encodeURIComponent(TOKEN),
      openFull: () => Promise.resolve({ ok: true, mode: 'tab' }),
      moveWindow: () => post('/api/move-window')
    }
    mountReviewApp(document.getElementById('review-standalone'), transport, { standalone: true })
  </script>
</body>
</html>`
}

export class ReviewService {
  private lastScan: ReviewScanResult = { roots: [], items: [], skippedOversize: [], skippedOutside: [], scanHash: '', scannedAt: 0 }
  // Settings may contain ~, missing folders or symlinks. They cannot be
  // compared to the resolved, readable roots returned by the scanner.
  private scannedDirs = ''
  private scanning?: { key: string; promise: Promise<ReviewScanResult> }
  private starting?: Promise<{ url: string; port: number }>
  private decisions: ReviewDecisionMap | null = null
  private crops: ReviewCropMap | null = null
  private autoPass: AutoPassConfig | null = null
  private optIn: OptInConfig | null = null
  private completedHints: string[] = []
  private readonly thumbs = new ThumbnailCache(80)
  private server: Server | null = null
  private serverPort = 0
  private serverToken = ''
  private tabPageId: string | null = null
  private readonly deps: ReviewServiceDeps
  private readonly now: () => number

  constructor(deps: ReviewServiceDeps) {
    this.deps = deps
    this.now = deps.now ?? (() => Date.now())
  }

  private feedbackRoot(): string {
    return this.deps.feedbackRootDir || join(homedir(), 'Downloads', '交付', 'UI-反馈包')
  }

  async loadVersion(): Promise<string> {
    try {
      const manifestPath = resolve(this.deps.panelDir, '..', 'orca-plugin.json')
      const raw = JSON.parse(await readFile(manifestPath, 'utf8'))
      return typeof raw?.version === 'string' && raw.version.trim() ? raw.version.trim() : ''
    } catch {
      return ''
    }
  }

  private async loadTheme(): Promise<string> {
    try {
      const t = await this.deps.storage.get(THEME_STORAGE_KEY)
      return typeof t === 'string' && t ? t : 'orca'
    } catch {
      return 'orca'
    }
  }

  private async loadDecisions(): Promise<ReviewDecisionMap> {
    if (this.decisions) return this.decisions
    try {
      this.decisions = sanitizeDecisions(await this.deps.storage.get(REVIEW_DECISIONS_STORAGE_KEY))
    } catch {
      this.decisions = {}
    }
    return this.decisions
  }

  private async loadCrops(): Promise<ReviewCropMap> {
    if (this.crops) return this.crops
    try {
      const raw = await this.deps.storage.get(REVIEW_CROPS_STORAGE_KEY)
      this.crops = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as ReviewCropMap) : {}
    } catch {
      this.crops = {}
    }
    return this.crops
  }

  private async loadAutoPass(): Promise<AutoPassConfig> {
    if (this.autoPass) return this.autoPass
    try {
      this.autoPass = sanitizeAutoPass(await this.deps.storage.get(REVIEW_AUTOPASS_STORAGE_KEY))
    } catch {
      this.autoPass = { rules: [], exemptIds: [] }
    }
    return this.autoPass
  }

  private async loadOptIn(): Promise<OptInConfig> {
    if (this.optIn) return this.optIn
    try {
      this.optIn = sanitizeOptIn(await this.deps.storage.get(REVIEW_OPTIN_STORAGE_KEY))
    } catch {
      this.optIn = { rules: [], includeIds: [], excludedIds: [] }
    }
    return this.optIn
  }

  private async persistDecisions(next: ReviewDecisionMap): Promise<void> {
    // Before a verdict changes versions, tie pre-1.2.9 crops to the previous
    // one. Otherwise saving a new verdict can resurrect obsolete annotations.
    const previous = await this.loadDecisions()
    const crops = await this.loadCrops()
    let migrated: ReviewCropMap | undefined
    for (const id of Object.keys(previous)) {
      const versionKey = previous[id].versionKey
      if (next[id]?.versionKey === versionKey || !crops[id]?.some(c => !c.versionKey)) continue
      migrated ??= { ...crops }
      migrated[id] = crops[id].map(c => c.versionKey ? c : { ...c, versionKey })
    }
    if (migrated) await this.persistCrops(migrated)
    await this.deps.storage.set(REVIEW_DECISIONS_STORAGE_KEY, next)
    this.decisions = next
  }

  private async persistCrops(next: ReviewCropMap): Promise<void> {
    await this.deps.storage.set(REVIEW_CROPS_STORAGE_KEY, next)
    this.crops = next
  }

  private async persistAutoPass(next: AutoPassConfig): Promise<void> {
    this.autoPass = next
    await this.deps.storage.set(REVIEW_AUTOPASS_STORAGE_KEY, next)
  }

  private async persistOptIn(next: OptInConfig): Promise<void> {
    this.optIn = next
    await this.deps.storage.set(REVIEW_OPTIN_STORAGE_KEY, next)
  }

  setCompletedHints(titles: string[]): void {
    this.completedHints = titles.filter((x) => typeof x === 'string' && x.trim().length >= 3).slice(0, 120)
  }

  async getState(opts: { forceScan?: boolean; completedTitles?: string[] } = {}): Promise<ReviewStatePayload> {
    if (Array.isArray(opts.completedTitles)) this.setCompletedHints(opts.completedTitles)
    const dirs = await this.deps.getDirs()
    const key = JSON.stringify(dirs)
    if (opts.forceScan || key !== this.scannedDirs || this.scanning) {
      let scan = this.scanning
      if (!scan || scan.key !== key) {
        scan = { key, promise: scanReviewDirectories(dirs) }
        this.scanning = scan
      }
      try {
        const result = await scan.promise
        if (this.scanning === scan) {
          this.lastScan = result
          this.scannedDirs = key
        } else if (this.scannedDirs !== key || this.scanning) {
          return this.getState()
        }
      } finally {
        if (this.scanning === scan) this.scanning = undefined
      }
    }
    const [decisions, crops, autoPass, optIn, theme, version] = await Promise.all([
      this.loadDecisions(),
      this.loadCrops(),
      this.loadAutoPass(),
      this.loadOptIn(),
      this.loadTheme(),
      this.loadVersion()
    ])
    const hints = this.deps.getCompletedHints ? [...this.completedHints, ...this.deps.getCompletedHints()] : this.completedHints
    const decorated = decorateReviewItems(this.lastScan.items, decisions, crops, autoPass, optIn, hints)
    const stats = computeReviewStats(decorated)
    return {
      roots: this.lastScan.roots,
      items: decorated,
      decisions,
      autoPass,
      optIn,
      stats,
      scanHash: this.lastScan.scanHash,
      updatedAt: this.lastScan.scannedAt,
      skippedOversizeCount: this.lastScan.skippedOversize.length,
      theme,
      ...(version ? { version } : {}),
      ...(this.serverPort ? { serverUrl: this.serverUrl() } : {}),
      tabPageId: this.tabPageId
    }
  }

  async refresh(): Promise<ReviewStatePayload> {
    const state = await this.getState({ forceScan: true })
    this.deps.onStateChange?.(state)
    return state
  }

  // The sidebar and full-screen reviewer share the same read/modify/write maps.
  private writes: Promise<void> = Promise.resolve()
  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.writes.then(work)
    this.writes = result.then(() => {}, () => {})
    return result
  }

  saveDecision(input: unknown) { return this.enqueue(() => this.writeDecision(input)) }
  saveBatchDecision(input: unknown) { return this.enqueue(() => this.writeBatchDecision(input)) }
  saveAnnotationCrop(input: unknown) { return this.enqueue(() => this.writeAnnotationCrop(input)) }
  deleteAnnotationCrop(input: unknown) { return this.enqueue(() => this.removeAnnotationCrop(input)) }

  private async writeDecision(input: unknown): Promise<ReviewStatePayload> {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const id = typeof raw.id === 'string' ? raw.id : ''
    if (!id) throw new Error('Missing review item id')
    const item = this.lastScan.items.find((x) => x.id === id)
    if (!item) throw new Error('Unknown review item id')
    if (raw.versionKey && raw.versionKey !== item.versionKey) throw new Error('素材已更新，请刷新后重选')

    const decisions = { ...(await this.loadDecisions()) }
    const status = raw.status

    if (status === 'pending') {
      delete decisions[id]
    } else if (status === 'take' || status === 'needs_work' || status === 'skip') {
      const prev = decisions[id]
      const note = typeof raw.note === 'string' ? raw.note.slice(0, 1000) : ''
      const versionKey = typeof raw.versionKey === 'string' && raw.versionKey ? raw.versionKey : item.versionKey
      const prevNote = prev && prev.versionKey !== versionKey ? (prev.note || prev.prevNote || '') : prev?.prevNote
      decisions[id] = { status, note, updatedAt: this.now(), versionKey, ...(prevNote ? { prevNote } : {}) }
    } else {
      throw new Error('Invalid review status')
    }

    await this.persistDecisions(decisions)
    const state = await this.getState({ forceScan: false })
    this.deps.onStateChange?.(state)
    return state
  }

  private async writeBatchDecision(input: unknown): Promise<ReviewStatePayload> {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const decisions = { ...(await this.loadDecisions()) }

    if (Array.isArray(raw.entries)) {
      for (const e of raw.entries) {
        if (!e || typeof e !== 'object') continue
        const row = e as Record<string, unknown>
        const id = typeof row.id === 'string' ? row.id : ''
        const item = this.lastScan.items.find((x) => x.id === id)
        if (!item || (row.versionKey && row.versionKey !== item.versionKey)) throw new Error('素材已更新，请刷新后重选')
        if (row.status === 'pending') delete decisions[id]
        else if (row.status === 'take' || row.status === 'needs_work' || row.status === 'skip') {
          decisions[id] = {
            status: row.status,
            note: typeof row.note === 'string' ? row.note.slice(0, 1000) : '',
            updatedAt: this.now(),
            versionKey: typeof row.versionKey === 'string' && row.versionKey ? row.versionKey : item.versionKey
          }
        }
      }
    } else {
      const ids = Array.isArray(raw.ids) ? raw.ids.filter((x): x is string => typeof x === 'string') : []
      const status = raw.status
      const note = typeof raw.note === 'string' ? raw.note.slice(0, 1000) : ''
      for (const id of ids) {
        const item = this.lastScan.items.find((x) => x.id === id)
        if (!item) continue
        if (status === 'pending') delete decisions[id]
        else if (status === 'take' || status === 'needs_work' || status === 'skip') {
          decisions[id] = { status, note, updatedAt: this.now(), versionKey: item.versionKey }
        }
      }
    }

    await this.persistDecisions(decisions)
    const state = await this.getState({ forceScan: false })
    this.deps.onStateChange?.(state)
    return state
  }

  private async writeAnnotationCrop(input: unknown): Promise<{ ok: true; crop: ReviewCropAnnotation; state: ReviewStatePayload }> {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const itemId = typeof raw.itemId === 'string' ? raw.itemId : ''
    const item = this.lastScan.items.find((x) => x.id === itemId)
    if (!item) throw new Error('Unknown review item id')
    if (raw.versionKey && raw.versionKey !== item.versionKey) throw new Error('素材已更新，请重新框选')
    await this.checkFiles(item)
    const dataUrl = typeof raw.dataUrl === 'string' ? raw.dataUrl : ''
    if (!dataUrl.startsWith('data:image/png;base64,')) throw new Error('Invalid PNG crop data')
    const buf = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64')
    if (!buf.length || buf.length > MAX_CROP_PNG_BYTES) throw new Error('Crop PNG size out of bounds')
    if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Invalid PNG header')

    const cropsDir = join(this.feedbackRoot(), 'crops')
    await mkdir(cropsDir, { recursive: true })
    const allCrops = { ...(await this.loadCrops()) }
    const existing = [...(allCrops[itemId] ?? [])]
    const idx = existing.length + 1
    const cropId = `crop-${randomBytes(6).toString('hex')}`
    const safeFile = `${cropId}.png`
    const cropPath = join(cropsDir, safeFile)
    await writeFile(cropPath, buf, { flag: 'wx' })

    const norm = (raw.normRect && typeof raw.normRect === 'object' ? raw.normRect : {}) as Record<string, unknown>
    const px = (raw.pxRect && typeof raw.pxRect === 'object' ? raw.pxRect : {}) as Record<string, unknown>
    const crop: ReviewCropAnnotation = {
      id: cropId,
      idx,
      itemId,
      versionKey: item.versionKey,
      side: raw.side === 'after' ? 'after' : raw.side === 'single' ? 'single' : 'before',
      normRect: { x: Number(norm.x) || 0, y: Number(norm.y) || 0, w: Number(norm.w) || 0, h: Number(norm.h) || 0 },
      pxRect: { x: Math.round(Number(px.x) || 0), y: Math.round(Number(px.y) || 0), w: Math.round(Number(px.w) || 0), h: Math.round(Number(px.h) || 0) },
      note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 600) : '',
      cropPath,
      ...(typeof raw.timecode === 'string' && raw.timecode.trim() ? { timecode: raw.timecode.trim().slice(0, 32) } : {}),
      createdAt: this.now()
    }
    existing.push(crop)
    allCrops[itemId] = existing
    await this.persistCrops(allCrops)

    // Automatically mark item needs_work when Boss draws a pinpoint critique
    const decisions = { ...(await this.loadDecisions()) }
    const curDec = decisions[itemId]
    if (!curDec || curDec.status !== 'needs_work' || curDec.versionKey !== item.versionKey) {
      decisions[itemId] = {
        status: 'needs_work',
        note: curDec?.versionKey === item.versionKey ? curDec.note : '',
        updatedAt: this.now(),
        versionKey: item.versionKey
      }
      await this.persistDecisions(decisions)
    }

    const state = await this.getState({ forceScan: false })
    this.deps.onStateChange?.(state)
    return { ok: true, crop, state }
  }

  private async removeAnnotationCrop(input: unknown): Promise<{ ok: true; state: ReviewStatePayload }> {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const itemId = typeof raw.itemId === 'string' ? raw.itemId : ''
    const cropId = typeof raw.cropId === 'string' ? raw.cropId : ''
    const allCrops = { ...(await this.loadCrops()) }
    const nextList = (allCrops[itemId] ?? []).filter((c) => c.id !== cropId).map((c, i) => ({ ...c, idx: i + 1 }))
    if (nextList.length) allCrops[itemId] = nextList
    else delete allCrops[itemId]
    await this.persistCrops(allCrops)
    const state = await this.getState({ forceScan: false })
    this.deps.onStateChange?.(state)
    return { ok: true, state }
  }

  async updateAutoPass(input: unknown): Promise<ReviewStatePayload> {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const cur = await this.loadAutoPass()
    let rules = [...cur.rules]
    let exemptIds = [...cur.exemptIds]
    const op = String(raw.op || '')

    if (op === 'add') {
      const matchType = raw.matchType
      const value = typeof raw.value === 'string' ? raw.value.trim() : ''
      if (['project', 'dir', 'keyword', 'item'].includes(String(matchType)) && value) {
        const id = sha1Short(`${matchType}:${value.toLowerCase()}`)
        if (!rules.some((r) => r.id === id)) {
          rules.push({
            id,
            matchType: matchType as AutoPassRule['matchType'],
            value: value.slice(0, 120),
            label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 80) : `${matchType}: ${value}`,
            createdAt: this.now()
          })
        }
        if (matchType === 'item') exemptIds = exemptIds.filter((x) => x !== value)
      }
    } else if (op === 'remove') {
      const id = typeof raw.id === 'string' ? raw.id : ''
      rules = rules.filter((r) => r.id !== id)
    } else if (op === 'restore_item') {
      const itemId = typeof raw.itemId === 'string' ? raw.itemId : ''
      if (itemId) {
        rules = rules.filter((r) => !(r.matchType === 'item' && r.value === itemId))
        if (!exemptIds.includes(itemId)) exemptIds.push(itemId)
      }
    }

    await this.persistAutoPass({ rules, exemptIds })
    const state = await this.getState({ forceScan: false })
    this.deps.onStateChange?.(state)
    return state
  }

  async updateOptIn(input: unknown): Promise<ReviewStatePayload> {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const cur = await this.loadOptIn()
    let rules = [...cur.rules]
    let includeIds = [...cur.includeIds]
    let excludedIds = [...cur.excludedIds]
    const op = String(raw.op || '')

    if (op === 'add_rule') {
      const matchType = raw.matchType
      const value = typeof raw.value === 'string' ? raw.value.trim() : ''
      if (['project', 'dir', 'keyword', 'item'].includes(String(matchType)) && value) {
        const id = sha1Short(`optin:${matchType}:${value.toLowerCase()}`)
        if (!rules.some((r) => r.id === id)) {
          rules.push({
            id,
            matchType: matchType as AutoPassRule['matchType'],
            value: value.slice(0, 120),
            label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 80) : `${matchType}: ${value}`,
            createdAt: this.now()
          })
        }
      }
    } else if (op === 'remove_rule') {
      const id = typeof raw.id === 'string' ? raw.id : ''
      rules = rules.filter((r) => r.id !== id)
    } else if (op === 'include_item') {
      const itemId = typeof raw.itemId === 'string' ? raw.itemId : ''
      if (itemId) {
        if (!includeIds.includes(itemId)) includeIds.push(itemId)
        excludedIds = excludedIds.filter((x) => x !== itemId)
      }
    } else if (op === 'exclude_item') {
      const itemId = typeof raw.itemId === 'string' ? raw.itemId : ''
      if (itemId) {
        includeIds = includeIds.filter((x) => x !== itemId)
        if (!excludedIds.includes(itemId)) excludedIds.push(itemId)
      }
    }

    await this.persistOptIn({ rules, includeIds, excludedIds })
    const state = await this.getState({ forceScan: false })
    this.deps.onStateChange?.(state)
    return state
  }

  async sendFeedbackBundle(input: unknown): Promise<{ ok: boolean; dispatched: boolean; recipient?: string; messageId?: string; feedbackPath: string; markdown: string; message: string }> {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const rawRecipient = typeof raw.recipient === 'string' ? raw.recipient.trim() : 'copy_only'
    const markdown = await this.getExportMarkdown(raw)
    const recipient = rawRecipient === 'auto' ? 'bot:60a8e444-992f-43ac-96e5-0d496b60560f' : rawRecipient
    const recipientLabel = recipient === 'bot:60a8e444-992f-43ac-96e5-0d496b60560f' ? 'bot:白老板 ·  总调度' : recipient

    const stamp = new Date(this.now()).toISOString().replace(/[-:T]/g, '').slice(0, 14)
    await mkdir(this.feedbackRoot(), { recursive: true })
    const bundleDir = await mkdtemp(join(this.feedbackRoot(), stamp + '-'))
    const feedbackPath = join(bundleDir, 'FEEDBACK.md')
    await writeFile(feedbackPath, markdown, 'utf8')

    if (!recipient || recipient === 'copy_only' || !recipient.startsWith('bot:')) {
      return {
        ok: true,
        dispatched: false,
        feedbackPath,
        markdown,
        message: `返修包已落盘 ${feedbackPath}，可直接粘贴发给对应创作者/窗口。`
      }
    }
    if (!this.deps.execCli) {
      return { ok: true, dispatched: false, recipient: recipientLabel, feedbackPath, markdown, message: '当前环境无 Orca CLI，已落盘并可一键复制。' }
    }
    try {
      const out = await this.deps.execCli([
        'orchestration', 'send',
        '--to', recipient,
        '--type', 'handoff',
        '--subject', `Boss 审稿返修包（${stamp}）`,
        '--body-file', feedbackPath
      ])
      const m = /messageId=([A-Za-z0-9_-]+)/.exec(out)
      return {
        ok: true,
        dispatched: true,
        recipient: recipientLabel,
        ...(m ? { messageId: m[1] } : {}),
        feedbackPath,
        markdown,
        message: m ? `已真实发送给 ${recipientLabel}（${m[1]}）` : `已发送给 ${recipientLabel} 并落盘。`
      }
    } catch (err) {
      const e = err as { stderr?: string; stdout?: string; message?: string }
      const detail = String(e?.stderr || e?.stdout || e?.message || err).trim().slice(0, 180)
      return {
        ok: false,
        dispatched: false,
        recipient: recipientLabel,
        feedbackPath,
        markdown,
        message: `发送失败（已保底落盘 ${feedbackPath}）：${detail}`
      }
    }
  }

  private async checkFiles(item: ReviewItem): Promise<void> {
    for (const ref of [item.before, item.after]) {
      if (!ref) continue
      const checked = await validateSafeMediaPath(ref.path, this.lastScan.roots, {allowVideo:true,allowAudio:true})
      if (!checked.ok || checked.realPath !== ref.path || checked.size !== ref.size || checked.mtimeMs !== ref.mtimeMs) {
        throw new Error('素材已更新，请刷新后重选')
      }
    }
  }

  async getExportMarkdown(input: unknown = {}): Promise<string> {
    await this.writes
    const raw = input && typeof input === 'object' ? input as Record<string, unknown> : {}
    const { items } = await this.getState()
    if (raw.itemIds === undefined && raw.cropId === undefined) return exportDecisionsMarkdown(items, this.now())
    const ids = Array.isArray(raw.itemIds) ? new Set(raw.itemIds) : new Set()
    const selected = items.filter(item => ids.has(item.id))
    if (!ids.size || selected.length !== ids.size) throw new Error('请选择有效素材，已失效的条目请刷新后重选')
    if (raw.versionKey && selected.some(item => item.versionKey !== raw.versionKey)) throw new Error('素材已更新，请刷新后重选')
    if (raw.versions && selected.some(item => (raw.versions as Record<string, unknown>)[item.id] !== item.versionKey)) throw new Error('素材已更新，请刷新后重选')
    for (const item of selected) await this.checkFiles(item)
    if (raw.cropId !== undefined) {
      const item = selected[0]
      const crop = item.crops.find(c => c.id === raw.cropId)
      if (!crop || selected.length !== 1) throw new Error('批注已失效，请刷新后重选')
      return exportDecisionsMarkdown([{ ...item, note: '', historyNote: '', crops: [crop] }], this.now(), [item.id])
    }
    return exportDecisionsMarkdown(selected, this.now(), selected.map(i => i.id))
  }

  async exportAcceptanceStandards(): Promise<{ ok: true; mdPath: string; jsonPath: string; markdown: string; json: string; sampleCount: number }> {
    const state = await this.getState({ forceScan: false })
    const result = buildAcceptanceStandards(state.items, this.now())
    const stamp = new Date(this.now()).toISOString().replace(/[-:T]/g, '').slice(0, 14)
    const dir = this.feedbackRoot()
    await mkdir(dir, { recursive: true })
    const mdPath = join(dir, `ACCEPTANCE_CRITERIA_${stamp}.md`)
    const jsonPath = join(dir, `ACCEPTANCE_CRITERIA_${stamp}.json`)
    await Promise.all([writeFile(mdPath, result.markdown, 'utf8'), writeFile(jsonPath, result.json, 'utf8')])
    return { ok: true, mdPath, jsonPath, markdown: result.markdown, json: result.json, sampleCount: result.sampleCount }
  }

  // The HTML panel can only exchange bounded JSON messages with the worker.
  // Read the selected original in chunks, never a client-supplied path.
  async imageChunk(input: unknown) {
    const raw = input && typeof input === 'object' ? input as Record<string, unknown> : {}
    const item = this.lastScan.items.find(i => i.id === raw.id)
    const offset = raw.offset
    if (!item || item.mediaType !== 'ui' || item.versionKey !== raw.versionKey) throw new Error('请刷新后重选素材')
    const ref = raw.side === 'after' ? item.after : item.before
    if (!ref || typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0 || offset >= ref.size) throw new Error('无效的图片范围')
    const check = await validateSafeImagePath(ref.path, this.lastScan.roots)
    if (!check.ok) throw new Error('图片已不可用')
    const file = await open(check.realPath, 'r')
    try {
      const stat = await file.stat()
      if (!stat.isFile() || stat.size !== ref.size || stat.mtimeMs !== ref.mtimeMs) throw new Error('图片已更新，请刷新')
      const buf = Buffer.alloc(Math.min(384 * 1024, stat.size - offset))
      const { bytesRead } = await file.read(buf, 0, buf.length, offset)
      if (!bytesRead) throw new Error('读取中断，请刷新')
      return { data: buf.subarray(0, bytesRead).toString('base64'), size: stat.size, mime: mimeForExt(check.ext) }
    } finally {
      await file.close()
    }
  }

  async getThumbnail(itemId: string, side: 'before' | 'after' = 'before'): Promise<{ ok: true; url: string } | { ok: false; reason: string }> {
    if (!this.lastScan.scannedAt) await this.getState({ forceScan: true })
    const item = this.lastScan.items.find((x) => x.id === itemId)
    if (!item) return { ok: false, reason: 'not_found' }
    if (item.mediaType !== 'ui') return { ok: false, reason: 'media_not_image' }
    const ref = side === 'after' && item.after ? item.after : item.before
    const check = await validateSafeImagePath(ref.path, this.lastScan.roots)
    if (!check.ok) return { ok: false, reason: check.reason }

    const cacheKey = `thumb160:${itemId}:${side}:${check.realPath}:${check.mtimeMs}:${check.size}`
    const cached = this.thumbs.get(cacheKey)
    if (cached) return { ok: true, url: cached }

    // Generate compact <= 160px JPEG thumbnail on macOS so Orca IPC never drops 2.6MB+ full PNGs
    if (process.platform === 'darwin' && check.size > 48 * 1024) {
      let thumbDir: string | undefined
      try {
        thumbDir = await mkdtemp(join(tmpdir(), 'beta-hub-thumbs-'))
        const outPath = join(thumbDir, 'preview.jpg')
        await execFileAsync('sips', ['-Z', '160', '-s', 'format', 'jpeg', '-s', 'formatOptions', '72', check.realPath, '--out', outPath], { timeout: 4000 })
        const smallBuf = await readFile(outPath)
        if (smallBuf.length > 0 && smallBuf.length < 180 * 1024) {
          const url = `data:image/jpeg;base64,${smallBuf.toString('base64')}`
          this.thumbs.set(cacheKey, url)
          return { ok: true, url }
        }
      } catch {
        // Fallback below
      } finally {
        if (thumbDir) await rm(thumbDir, { recursive: true, force: true }).catch(() => {})
      }
    }

    if (check.size > 350 * 1024) {
      const { port } = await this.ensureServer()
      if (port) {
        const url = `${LOOPBACK_ORIGIN_PREFIX}:${port}/img/${encodeURIComponent(itemId)}/${side}?t=${encodeURIComponent(this.serverToken)}`
        this.thumbs.set(cacheKey, url)
        return { ok: true, url }
      }
    }

    const buf = await readFile(check.realPath)
    const url = `data:${mimeForExt(check.ext)};base64,${buf.toString('base64')}`
    this.thumbs.set(cacheKey, url)
    return { ok: true, url }
  }

  serverUrl(itemId?: string): string {
    if (!this.serverPort || !this.serverToken) return ''
    const base = `${LOOPBACK_ORIGIN_PREFIX}:${this.serverPort}/?t=${encodeURIComponent(this.serverToken)}`
    return itemId ? `${base}#${encodeURIComponent(itemId)}` : base
  }

  async ensureServer(): Promise<{ url: string; port: number }> {
    if (this.server && this.serverPort) return { url: this.serverUrl(), port: this.serverPort }
    if (!this.starting) this.starting = this.startServer().finally(() => { this.starting = undefined })
    return this.starting
  }

  private async startServer(): Promise<{ url: string; port: number }> {
    this.serverToken = randomBytes(18).toString('hex')
    const srv = createServer((req, res) => { void this.handleHttp(req, res) })
    await new Promise<void>((resolvePromise, rejectPromise) => {
      srv.once('error', rejectPromise)
      srv.listen(0, LOOPBACK_HOST, () => {
        const addr = srv.address()
        if (addr && typeof addr === 'object') {
          this.serverPort = addr.port
          resolvePromise()
        } else rejectPromise(new Error('Failed to bind review server'))
      })
    })
    this.server = srv
    return { url: this.serverUrl(), port: this.serverPort }
  }

  private streamWithRange(req: IncomingMessage, res: ServerResponse, filePath: string, size: number, contentType: string): void {
    const range = req.headers.range
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
      if (!m) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` })
        res.end()
        return
      }
      const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
      const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1
      if ((!m[1] && !m[2]) || Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` })
        res.end()
        return
      }
      res.writeHead(206, {
        'Content-Type': contentType,
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(end - start + 1),
        'Cache-Control': 'no-store'
      })
      const stream: ReadStream = createReadStream(filePath, { start, end })
      stream.on('error', () => { if (!res.headersSent) sendText(res, 500, 'Read failed'); else res.end() })
      res.once('close', () => stream.destroy())
      stream.pipe(res)
      return
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': String(size),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store'
    })
    const stream: ReadStream = createReadStream(filePath)
    stream.on('error', () => { if (!res.headersSent) sendText(res, 500, 'Read failed'); else res.end() })
    res.once('close', () => stream.destroy())
    stream.pipe(res)
  }

  private async handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const rawUrl = req.url ?? '/'
    const parsed = new URL(rawUrl, LOOPBACK_ORIGIN_PREFIX)
    const token = parsed.searchParams.get('t') || (req.headers['x-review-token'] as string | undefined) || ''
    if (!this.serverToken || token !== this.serverToken) {
      sendText(res, 403, 'Forbidden: invalid review session token')
      return
    }
    const path = parsed.pathname
    try {
      if (req.method === 'GET' && path === '/') {
        const theme = await this.loadTheme()
        sendText(res, 200, standaloneReviewHtml(this.serverToken, theme), 'text/html; charset=utf-8')
        return
      }
      if (req.method === 'GET' && path.startsWith('/panel/')) {
        const rel = path.slice('/panel/'.length)
        if (!['review.js', 'review.css', 'regia.css', 'beta.css', 'theme.css'].includes(rel)) {
          sendText(res, 404, 'Not found')
          return
        }
        const content = await readFile(join(this.deps.panelDir, rel), 'utf8')
        res.writeHead(200, {
          'Content-Type': rel.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8',
          'Cache-Control': 'no-store'
        })
        res.end(content)
        return
      }
      if (req.method === 'GET' && path === '/api/state') {
        sendJson(res, 200, await this.getState({ forceScan: false }))
        return
      }
      if (req.method === 'POST' && path === '/api/refresh') {
        sendJson(res, 200, await this.refresh())
        return
      }
      if (req.method === 'POST' && path === '/api/decision') {
        const state = await this.saveDecision(JSON.parse(await readBody(req)))
        sendJson(res, 200, { ok: true, state })
        return
      }
      if (req.method === 'POST' && path === '/api/batch') {
        const state = await this.saveBatchDecision(JSON.parse(await readBody(req)))
        sendJson(res, 200, { ok: true, state })
        return
      }
      if (req.method === 'POST' && path === '/api/crop') {
        const result = await this.saveAnnotationCrop(JSON.parse(await readBody(req)))
        sendJson(res, 200, result)
        return
      }
      if (req.method === 'POST' && path === '/api/crop-delete') {
        const result = await this.deleteAnnotationCrop(JSON.parse(await readBody(req)))
        sendJson(res, 200, result)
        return
      }
      if (req.method === 'POST' && path === '/api/autopass') {
        const state = await this.updateAutoPass(JSON.parse(await readBody(req)))
        sendJson(res, 200, { ok: true, state })
        return
      }
      if (req.method === 'POST' && path === '/api/optin') {
        const state = await this.updateOptIn(JSON.parse(await readBody(req)))
        sendJson(res, 200, { ok: true, state })
        return
      }
      if (req.method === 'POST' && path === '/api/send-feedback') {
        const result = await this.sendFeedbackBundle(JSON.parse(await readBody(req)))
        sendJson(res, 200, result)
        return
      }
      if (req.method === 'POST' && path === '/api/export-standards') {
        sendJson(res, 200, await this.exportAcceptanceStandards())
        return
      }
      if (req.method === 'POST' && path === '/api/theme') {
        const body = JSON.parse(await readBody(req))
        const id = typeof body?.theme === 'string' && /^[a-z0-9_-]{1,24}$/i.test(body.theme) ? body.theme : 'orca'
        await this.deps.storage.set(THEME_STORAGE_KEY, id)
        sendJson(res, 200, { ok: true, theme: id })
        return
      }
      if (req.method === 'POST' && path === '/api/move-window') {
        sendJson(res, 200, await this.moveReviewTabToWindow())
        return
      }
      if (req.method === 'POST' && path === '/api/export') {
        const markdown = await this.getExportMarkdown(JSON.parse(await readBody(req)))
        sendJson(res, 200, { markdown })
        return
      }
      if (req.method === 'GET' && path === '/api/export') {
        sendText(res, 200, await this.getExportMarkdown(), 'text/markdown; charset=utf-8')
        return
      }
      if (req.method === 'GET' && path.startsWith('/crop/')) {
        const cropId = decodeURIComponent(path.slice('/crop/'.length))
        if (!/^crop-[a-f0-9]{12}$/.test(cropId)) { sendText(res, 404, 'Not found'); return }
        const cropPath = join(this.feedbackRoot(), 'crops', `${cropId}.png`)
        try {
          const st = await lstat(cropPath)
          if (!st.isFile() || !isWithinRoot(await realpath(cropPath),await realpath(this.feedbackRoot()))) throw new Error('Invalid crop')
          this.streamWithRange(req, res, cropPath, st.size, 'image/png')
        } catch {
          sendText(res, 404, 'Crop not found')
        }
        return
      }
      if (req.method === 'GET' && (path.startsWith('/img/') || path.startsWith('/media/') || path.startsWith('/thumb/'))) {
        const [, kind, encodedId, requestedSide] = path.split('/')
        const itemId = decodeURIComponent(encodedId ?? '')
        const side = requestedSide === 'after' ? 'after' : 'before'
        const item = this.lastScan.items.find((x) => x.id === itemId)
        if (!item) { sendText(res, 404, 'Item not found'); return }
        if (kind === 'thumb') {
          const thumb = await this.getThumbnail(itemId, side)
          if (!thumb.ok) { sendText(res, 404, 'Thumbnail unavailable'); return }
          const data = /^data:(image\/[\w+.-]+);base64,/.exec(thumb.url)
          if (data) {
            res.writeHead(200, { 'Content-Type': data[1], 'Cache-Control': 'private, no-store' })
            res.end(Buffer.from(thumb.url.slice(data[0].length), 'base64'))
            return
          }
        }
        const ref = side === 'after' && item.after ? item.after : item.before
        const check = await validateSafeMediaPath(ref.path, this.lastScan.roots, { allowVideo: true, allowAudio: true })
        if (!check.ok) {
          sendText(res, check.reason === 'outside' ? 403 : 413, `Media blocked: ${check.reason}`)
          return
        }
        this.streamWithRange(req, res, check.realPath, check.size, mimeForExt(check.ext))
        return
      }
      sendText(res, 404, 'Not found')
    } catch (err) {
      sendJson(res, 500, { ok: false, error: String((err as Error)?.message ?? err) })
    }
  }

  async openReviewTab(itemId?: string): Promise<{ ok: boolean; mode: 'tab' | 'zoom'; url: string; pageId?: string | null; reason?: string }> {
    await this.getState({ forceScan: false })
    const { url: baseUrl } = await this.ensureServer()
    const targetUrl = itemId ? this.serverUrl(itemId) : baseUrl
    if (!this.deps.execCli) return { ok: false, mode: 'zoom', url: targetUrl, reason: 'cli_unavailable' }
    if (this.tabPageId && !itemId) {
      try {
        await this.deps.execCli(['tab', 'switch', this.tabPageId, '--json'])
        return { ok: true, mode: 'tab', url: targetUrl, pageId: this.tabPageId }
      } catch {
        this.tabPageId = null
      }
    }
    try {
      const out = await this.deps.execCli(['tab', 'create', '--url', targetUrl, '--focus', '--json'])
      const parsed = JSON.parse(out)
      const pageId = parsed?.result?.pageId ?? parsed?.result?.tabId ?? parsed?.pageId ?? parsed?.tabId ?? null
      if (parsed?.ok === false) return { ok: false, mode: 'zoom', url: targetUrl, reason: 'tab_create_rejected' }
      this.tabPageId = typeof pageId === 'string' && pageId ? pageId : this.tabPageId
      return { ok: true, mode: 'tab', url: targetUrl, pageId: this.tabPageId }
    } catch {
      return { ok: false, mode: 'zoom', url: targetUrl, reason: 'tab_create_unsupported' }
    }
  }

  async moveReviewTabToWindow(): Promise<{ ok: boolean; mode: 'window' | 'tab'; reason?: string }> {
    if (!this.tabPageId) return { ok: false, mode: 'tab', reason: 'no_open_tab' }
    if (!this.deps.execCli) return { ok: false, mode: 'tab', reason: 'cli_unavailable' }
    try {
      const out = await this.deps.execCli(['tab', 'move', '--tab', this.tabPageId, '--new-window', '--json'])
      const parsed = JSON.parse(out)
      if (parsed?.ok === false) return { ok: false, mode: 'tab', reason: 'tab_move_rejected' }
      return { ok: true, mode: 'window' }
    } catch {
      return { ok: false, mode: 'tab', reason: 'tab_move_unsupported' }
    }
  }

  async stop(): Promise<void> {
    this.thumbs.clear()
    await this.starting?.catch(() => {})
    const srv = this.server
    this.server = null
    this.serverPort = 0
    this.serverToken = ''
    this.tabPageId = null
    if (!srv) return
    await new Promise<void>((resolvePromise) => { srv.close(() => resolvePromise()) })
  }
}

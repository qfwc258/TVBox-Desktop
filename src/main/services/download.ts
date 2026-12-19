import { createDecipheriv } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rm, stat, appendFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  DownloadKind,
  DownloadProgress,
  DownloadSettings,
  DownloadStatus,
  DownloadTask
} from '@shared/types'
import { getSettings } from './settings'
import { downloadToFile, probeRange, matchHeaderRules, DEFAULT_UA } from './http'
import { resolvePlayUrl } from './parse'
import { getSite, resolveHeader } from './sites'
import { listSources, getParsed } from './sources'
import { readStore, writeStore } from './store'

/**
 * 下载服务（单例队列）。
 *
 * 设计要点：
 *  · m3u8 走「解析 master → 选最高码率 media → 并发拉分片 → AES 解密 → 顺序拼接」，
 *    产出标准 MPEG-TS（.ts），分片顺序拼接即合法文件，不依赖 ffmpeg；
 *  · 直链（mp4/mkv…）走流式下载 + Range 断点续传；
 *  · 每个任务一个 AbortController，暂停/取消能立刻掐断；
 *  · 已完成的分片落在临时目录，进程重启后按序号恢复，跳过已下分片。
 */

const STORE_NAME = 'downloads'
const TMP_PREFIX = '.dlpart-'

/** 入队参数：渲染进程从详情页集信息凑出来 */
export interface DownloadStartInput {
  siteKey: string
  siteName: string
  vodId: string
  vodName: string
  lineIndex: number
  lineName: string
  epIndex: number
  epName: string
  rawUrl: string
}

let tasks = new Map<string, DownloadTask>()
let controllers = new Map<string, AbortController>()
let paused = new Set<string>()
let queue: string[] = []
let running = 0
let emitProgress: (p: DownloadProgress) => void = () => undefined

function makeId(i: DownloadStartInput): string {
  return `${i.siteKey}::${i.vodId}::${i.lineIndex}::${i.epIndex}`
}

/** 注入进度推送函数（由 index.ts 用 webContents.send 接上） */
export function setDownloadEmitter(fn: (p: DownloadProgress) => void): void {
  emitProgress = fn
}

function safeName(s: string): string {
  return (s || 'unnamed')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

/**
 * 临时目录名必须安全化：task id 形如 "site::vod::line::ep"，含 Windows 禁用的冒号。
 * 直接拿 id 拼路径会在 Windows 上触发 `ENOENT: no such file or directory, mkdir`
 * （Linux/macOS 冒号合法，所以只有 Windows 用户会遇到）。
 * runTask 与 cleanupTemp 共用本函数，保证「创建」与「清理」指向同一路径。
 */
function tempDirName(id: string): string {
  return `${TMP_PREFIX}${safeName(id)}`
}

function snapshot(): DownloadTask[] {
  return [...tasks.values()]
}

function persist(): void {
  writeStore(STORE_NAME, snapshot())
}

function emit(t: DownloadTask): void {
  emitProgress({
    id: t.id,
    status: t.status,
    progress: t.progress,
    bytesDone: t.bytesDone,
    bytesTotal: t.bytesTotal,
    speed: t.speed,
    segmentsTotal: t.segmentsTotal,
    segmentsDone: t.segmentsDone,
    kind: t.kind,
    resolvedUrl: t.resolvedUrl,
    outPath: t.outPath,
    error: t.error
  })
}

function patch(id: string, part: Partial<DownloadTask>): void {
  const t = tasks.get(id)
  if (!t) return
  Object.assign(t, part, { updatedAt: Date.now() })
  persist()
  emit(t)
}

/** 启动：从磁盘恢复任务；把上次中断在中途的任务重置为 queued 重新排队 */
export async function initDownloads(): Promise<void> {
  const stored = await readStore<DownloadTask[]>(STORE_NAME, [])
  tasks = new Map()
  controllers = new Map()
  paused = new Set()
  queue = []
  running = 0
  for (const t of Array.isArray(stored) ? stored : []) {
    if (!t?.id) continue
    const resurrect = t.status === 'downloading' || t.status === 'resolving'
    tasks.set(t.id, {
      ...t,
      status: resurrect ? 'queued' : t.status,
      speed: 0,
      error: resurrect ? undefined : t.error
    })
    if (resurrect) queue.push(t.id)
  }
  persist()
}

export function listDownloads(): DownloadTask[] {
  return snapshot().sort((a, b) => b.createdAt - a.createdAt)
}

/** 批量入队；已存在同 id（未完成）的任务跳过 */
export async function startDownloads(inputs: DownloadStartInput[]): Promise<DownloadTask[]> {
  const settings = await getSettings()
  const dl: DownloadSettings = settings.download
  const added: DownloadTask[] = []
  for (const input of inputs) {
    const id = makeId(input)
    const existing = tasks.get(id)
    if (existing && existing.status !== 'error' && existing.status !== 'canceled') continue
    const t: DownloadTask = {
      id,
      siteKey: input.siteKey,
      siteName: input.siteName,
      vodId: input.vodId,
      vodName: input.vodName,
      dirName: safeName(input.vodName),
      lineIndex: input.lineIndex,
      lineName: input.lineName,
      epIndex: input.epIndex,
      epName: safeName(input.epName),
      rawUrl: input.rawUrl,
      kind: 'unknown',
      status: 'queued',
      progress: 0,
      bytesDone: 0,
      bytesTotal: 0,
      speed: 0,
      segmentsTotal: 0,
      segmentsDone: 0,
      outPath: '',
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
    tasks.set(id, t)
    queue.push(id)
    added.push(t)
  }
  persist()
  pump(dl.concurrency)
  for (const t of added) emit(t)
  return added
}

export function pauseDownload(id: string): void {
  const t = tasks.get(id)
  if (!t || (t.status !== 'queued' && t.status !== 'downloading' && t.status !== 'resolving')) return
  paused.add(id)
  controllers.get(id)?.abort()
  queue = queue.filter((x) => x !== id)
  patch(id, { status: 'paused', speed: 0 })
}

export function resumeDownload(id: string): void {
  const t = tasks.get(id)
  if (!t || t.status !== 'paused') return
  paused.delete(id)
  patch(id, { status: 'queued', error: undefined })
  queue.push(id)
  void getSettings().then((s) => pump(s.download.concurrency))
}

export function cancelDownload(id: string): void {
  const t = tasks.get(id)
  if (!t) return
  paused.delete(id)
  controllers.get(id)?.abort()
  queue = queue.filter((x) => x !== id)
  patch(id, { status: 'canceled', speed: 0 })
  // 清掉临时目录和半成品
  void cleanupTemp(id)
  if (t.outPath) void rm(t.outPath, { force: true }).catch(() => undefined)
}

export function removeDownload(id: string): void {
  controllers.get(id)?.abort()
  queue = queue.filter((x) => x !== id)
  tasks.delete(id)
  controllers.delete(id)
  paused.delete(id)
  persist()
  void cleanupTemp(id)
}

export async function clearDoneDownloads(): Promise<void> {
  const done = snapshot().filter((t) => t.status === 'done' || t.status === 'canceled' || t.status === 'error')
  for (const t of done) {
    tasks.delete(t.id)
    void cleanupTemp(t.id)
  }
  persist()
}

async function cleanupTemp(id: string): Promise<void> {
  const settings = await getSettings()
  const root = settings.download.dir
  if (!root) return
  await rm(join(root, tempDirName(id)), { recursive: true, force: true }).catch(() => undefined)
}

/* ---------- 队列调度 ---------- */

function pump(maxConcurrency: number): void {
  const limit = Math.max(1, Math.min(8, maxConcurrency || 2))
  while (running < limit) {
    const id = queue.shift()
    if (!id) break
    const t = tasks.get(id)
    if (!t || t.status !== 'queued' || paused.has(id)) continue
    running++
    void runTask(id, t).finally(() => {
      running--
      pump(limit)
    })
  }
}

/* ---------- 单任务执行 ---------- */

async function runTask(id: string, t: DownloadTask): Promise<void> {
  const controller = new AbortController()
  controllers.set(id, controller)
  const settings = await getSettings()
  const dl: DownloadSettings = settings.download

  try {
    // 没选过目录：不该走到这里（startDownloads 之前界面会先选），兜底报错
    if (!dl.dir) throw new Error('还没选择下载目录')

    patch(id, { status: 'resolving', progress: 0, error: undefined })

    // 1) 解析真地址（分享页 → m3u8）
    const raw = (t.rawUrl ?? '').trim()
    const resolved = await resolvePlayUrl(raw, { flag: t.lineName })
    if (controller.signal.aborted) throw new Error('已取消')
    if (!resolved.ok || !resolved.url) {
      throw new Error(`解析播放地址失败：${resolved.error ?? '未知原因'}`)
    }
    const finalUrl = resolved.url
    const kind: DownloadKind = /\.m3u8(\?|$)/i.test(finalUrl) ? 'hls' : 'file'
    patch(id, { resolvedUrl: finalUrl, kind })

    // 请求头：站点 header 规则 + 默认 UA；TS 分片强校验 Referer
    const header = await headersForTask(t, finalUrl)

    const tmpDir = join(dl.dir, tempDirName(id))
    await mkdir(tmpDir, { recursive: true })

    if (kind === 'hls') {
      await downloadHls(t, finalUrl, header, tmpDir, dl, controller.signal)
    } else {
      await downloadFile(t, finalUrl, header, controller.signal)
    }

    if (controller.signal.aborted) throw new Error('已取消')
    patch(id, {
      status: 'done',
      progress: 100,
      speed: 0,
      error: undefined
    })
    await rm(tmpDir, { recursive: true, force: true }).catch(() => undefined)
  } catch (err) {
    if (controller.signal.aborted || paused.has(id)) {
      // 暂停/取消已经把状态改过了，不覆盖
      return
    }
    patch(id, {
      status: 'error',
      speed: 0,
      error: (err as Error).message || '下载失败'
    })
  } finally {
    if (controllers.get(id) === controller) controllers.delete(id)
  }
}

/** 站点级 header 规则 + 解析出来的 Referer 统一合并 */
async function headersForTask(t: DownloadTask, url: string): Promise<Record<string, string>> {
  const out: Record<string, string> = { 'User-Agent': DEFAULT_UA }
  try {
    const site = await getSite(t.siteKey)
    if (site) {
      Object.assign(out, await resolveHeader(site, url))
      if (site.header) Object.assign(out, site.header)
    }
    const sources = await listSources()
    const headerRules = sources
      .filter((s) => s.enabled)
      .flatMap((s) => getParsed(s.id)?.headers ?? [])
    Object.assign(out, matchHeaderRules(url, headerRules))
  } catch {
    // 拿不到站点配置就裸请求，让 HTTP 层用默认 UA
  }
  // 很多 CDN 校验 Referer，缺失就 403：用站点自己的 origin 兜底
  if (!out['Referer']) {
    try {
      out['Referer'] = `${new URL(url).origin}/`
    } catch {
      // 忽略
    }
  }
  return out
}

/* ---------- HLS：解析播放列表 ---------- */

interface Variant {
  url: string
  bandwidth: number
}

interface KeyInfo {
  method: string
  uri: string
  iv?: string
}

interface MediaPlaylist {
  segments: string[]
  key?: KeyInfo
  mediaSequence: number
}

function absoluteUrl(base: string, ref: string): string {
  try {
    return new URL(ref, base).toString()
  } catch {
    return ref
  }
}

async function fetchText(url: string, header: Record<string, string>, signal: AbortSignal): Promise<string> {
  const res = await fetch(url, { headers: header, redirect: 'follow', signal })
  if (!res.ok) throw new Error(`HTTP ${res.status} 读取播放列表失败`)
  return res.text()
}

function parseVariant(text: string, base: string): Variant[] {
  const lines = text.split(/\r?\n/)
  const out: Variant[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line.startsWith('#EXT-X-STREAM-INF')) continue
    const bw = /BANDWIDTH=(\d+)/i.exec(line)?.[1]
    let uri = ''
    for (let j = i + 1; j < lines.length; j++) {
      const candidate = lines[j].trim()
      if (candidate && !candidate.startsWith('#')) {
        uri = candidate
        break
      }
    }
    if (uri) out.push({ url: absoluteUrl(base, uri), bandwidth: Number(bw ?? 0) })
  }
  return out
}

function parseMedia(text: string, base: string): MediaPlaylist {
  const lines = text.split(/\r?\n/)
  const segments: string[] = []
  let key: KeyInfo | undefined
  let mediaSequence = 0
  for (const raw of lines) {
    const line = raw.trim()
    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE')) {
      mediaSequence = Number(/(\d+)/.exec(line)?.[1] ?? 0)
    } else if (line.startsWith('#EXT-X-KEY')) {
      const method = /METHOD=([^,]+)/i.exec(line)?.[1]?.trim() ?? 'NONE'
      const uri = /URI="([^"]+)"/i.exec(line)?.[1] ?? ''
      const iv = /IV=(0x[0-9a-fA-F]+)/i.exec(line)?.[1]
      key = method.toUpperCase() === 'NONE' ? undefined : { method: method.toUpperCase(), uri, iv }
    } else if (line && !line.startsWith('#')) {
      segments.push(absoluteUrl(base, line))
    }
  }
  return { segments, key, mediaSequence }
}

/** 下载并解密一个分片到临时文件 */
async function fetchSegment(
  url: string,
  dest: string,
  header: Record<string, string>,
  key: { bytes: Buffer; iv: Buffer | null } | null,
  signal: AbortSignal
): Promise<number> {
  const res = await fetch(url, { headers: header, redirect: 'follow', signal })
  if (!res.ok) throw new Error(`分片 HTTP ${res.status}`)
  let buf = Buffer.from(await res.arrayBuffer())
  if (key && key.bytes.length === 16) {
    // HLS AES-128-CBC：显式 IV 优先，否则用分片序号的 128 位大端
    const iv = key.iv ?? Buffer.alloc(16)
    const decipher = createDecipheriv('aes-128-cbc', key.bytes, iv)
    buf = Buffer.concat([decipher.update(buf), decipher.final()])
  }
  await writeFile(dest, buf)
  return buf.byteLength
}

/** 并发池：对 items 跑 fn，最多 limit 个并发 */
async function mapLimit<T>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<void>
): Promise<void> {
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      await fn(items[i], i)
    }
  })
  await Promise.all(workers)
}

async function downloadHls(
  t: DownloadTask,
  url: string,
  header: Record<string, string>,
  tmpDir: string,
  dl: DownloadSettings,
  signal: AbortSignal
): Promise<void> {
  const masterText = await fetchText(url, header, signal)
  const variants = parseVariant(masterText, url)
  let mediaUrl = url
  let mediaText = masterText
  if (variants.length) {
    variants.sort((a, b) => b.bandwidth - a.bandwidth)
    mediaUrl = variants[0].url
    mediaText = await fetchText(mediaUrl, header, signal)
  }
  const media = parseMedia(mediaText, mediaUrl)
  if (!media.segments.length) throw new Error('m3u8 里没有找到分片')

  // 解密密钥：只在有 EXT-X-KEY 时取一次
  let key: { bytes: Buffer; iv: Buffer | null } | null = null
  if (media.key?.uri) {
    const keyUrl = absoluteUrl(mediaUrl, media.key.uri)
    const keyRes = await fetch(keyUrl, { headers: header, redirect: 'follow', signal })
    if (!keyRes.ok) throw new Error(`下载解密密钥失败：HTTP ${keyRes.status}`)
    const bytes = Buffer.from(await keyRes.arrayBuffer())
    let iv: Buffer | null = null
    if (media.key.iv) {
      iv = Buffer.from(media.key.iv.replace(/^0x/i, ''), 'hex')
    }
    key = { bytes, iv }
  }

  const total = media.segments.length
  patch(t.id, { segmentsTotal: total, segmentsDone: 0, bytesDone: 0, bytesTotal: 0 })

  // 断点续传：临时目录里已存在 seg-NNNNNN.ts 的视为已完成
  const doneSegments = new Set<number>()
  const existing = await readdir(tmpDir).catch(() => [])
  for (const name of existing) {
    const m = /^seg-(\d+)\.ts$/.exec(name)
    if (m) doneSegments.add(Number(m[1]))
  }

  let doneBytes = 0
  let liveDone = doneSegments.size
  let lastSpeedAt = Date.now()
  let lastSpeedBytes = 0
  await mapLimit(media.segments, Math.max(1, dl.segmentConcurrency || 8), async (segUrl, i) => {
    if (signal.aborted) throw new Error('已取消')
    if (doneSegments.has(i)) return
    const segPath = join(tmpDir, `seg-${String(i).padStart(6, '0')}.ts`)
    // 每个分片按自己的序号算 IV（HLS 规范：序列号 = MEDIA-SEQUENCE + 分片索引）
    let segKey: typeof key = null
    if (key) {
      if (key.iv) segKey = key
      else {
        const iv = Buffer.alloc(16)
        iv.writeUInt32BE(media.mediaSequence + i, 12)
        segKey = { bytes: key.bytes, iv }
      }
    }
    const bytes = await fetchSegment(segUrl, segPath, header, segKey, signal)
    doneBytes += bytes
    liveDone++
    const now = Date.now()
    const elapsed = (now - lastSpeedAt) / 1000
    const speed = elapsed > 0.3 ? Math.round((doneBytes - lastSpeedBytes) / elapsed) : t.speed
    if (elapsed > 0.3) {
      lastSpeedAt = now
      lastSpeedBytes = doneBytes
    }
    patch(t.id, {
      segmentsDone: liveDone,
      bytesDone: doneBytes,
      bytesTotal: doneBytes,
      speed,
      progress: Math.round((liveDone / total) * 100)
    })
  })

  // 顺序拼接：按序号读临时分片，追加写入最终 .ts
  const outPath = join(dl.dir, t.dirName, `${t.dirName}-${t.epName}.ts`)
  await mkdir(join(dl.dir, t.dirName), { recursive: true })
  await writeFile(outPath, Buffer.alloc(0))
  for (let i = 0; i < total; i++) {
    if (signal.aborted) throw new Error('已取消')
    const segPath = join(tmpDir, `seg-${String(i).padStart(6, '0')}.ts`)
    if (!existsSync(segPath)) throw new Error(`第 ${i + 1} 个分片缺失，可能下载不完整`)
    const buf = await readFile(segPath)
    await appendFile(outPath, buf)
  }

  const size = (await stat(outPath)).size
  patch(t.id, {
    outPath,
    kind: 'hls',
    bytesTotal: size,
    bytesDone: size,
    segmentsDone: total,
    progress: 100
  })
}

async function downloadFile(
  t: DownloadTask,
  url: string,
  header: Record<string, string>,
  signal: AbortSignal
): Promise<void> {
  const settings = await getSettings()
  const dir = join(settings.download.dir, t.dirName)
  const ext = /\.mp4(\?|$)/i.test(url) ? 'mp4' : /\.mkv(\?|$)/i.test(url) ? 'mkv' : 'ts'
  const outPath = join(dir, `${t.dirName}-${t.epName}.${ext}`)

  // 已有半成品：探测 Range 支持后续传，否则从头下
  let startAt = 0
  if (existsSync(outPath)) {
    const size = (await stat(outPath)).size
    if (size > 0 && (await probeRange(url, header, signal))) startAt = size
  }

  await downloadToFile(url, outPath, {
    header,
    signal,
    startAt,
    append: startAt > 0,
    onBytes: (done, total) => {
      const now = Date.now()
      const elapsed = (now - lastFileSpeedAt) / 1000
      let speed = t.speed
      if (elapsed > 0.3) {
        speed = Math.round((done - lastFileSpeedBytes) / elapsed)
        lastFileSpeedAt = now
        lastFileSpeedBytes = done
      }
      patch(t.id, {
        bytesDone: done,
        bytesTotal: total || done,
        speed,
        progress: total ? Math.min(99, Math.round((done / total) * 100)) : 0
      })
    }
  })

  const size = (await stat(outPath)).size
  patch(t.id, {
    outPath,
    kind: 'file',
    bytesDone: size,
    bytesTotal: size,
    progress: 100,
    speed: 0
  })
}

let lastFileSpeedAt = Date.now()
let lastFileSpeedBytes = 0

/** 供设置页/首次选目录时读取当前下载目录 */
export async function currentDownloadDir(): Promise<string> {
  return (await getSettings()).download.dir
}

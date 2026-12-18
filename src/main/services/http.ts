import iconv from 'iconv-lite'
import { createWriteStream } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'

/**
 * 统一网络层：所有对外请求都从这里走。
 * 放在主进程的好处：不受 CORS 限制、可自定义 UA/Referer、可处理 GBK 等非 UTF-8 编码。
 */

export const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

export interface RequestOptions {
  /** 站点级 / 全局规则合并后的请求头 */
  header?: Record<string, string>
  timeout?: number
  method?: string
  body?: string | URLSearchParams
  /** 强制指定编码，不传则自动嗅探 */
  encoding?: string
  /** 允许非 2xx 也当成功（部分站点返回 500 但带数据） */
  allowHttpError?: boolean
}

export interface RawResponse {
  ok: boolean
  status: number
  finalUrl: string
  headers: Record<string, string>
  buffer: Buffer
}

function detectEncoding(buffer: Buffer, contentType: string, forced?: string): string {
  if (forced) return forced
  const fromHeader = /charset=["']?([\w-]+)/i.exec(contentType)?.[1]
  if (fromHeader) return fromHeader.toLowerCase()
  // 嗅探前 4KB 里的 <meta charset>
  const head = buffer.subarray(0, 4096).toString('latin1')
  const meta =
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ??
    /<\?xml[^>]+encoding=["']([\w-]+)["']/i.exec(head)?.[1]
  return meta ? meta.toLowerCase() : 'utf-8'
}

export async function request(url: string, options: RequestOptions = {}): Promise<RawResponse> {
  const timeoutMs = (options.timeout ?? 20) * 1000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const headers: Record<string, string> = {
      'User-Agent': DEFAULT_UA,
      Accept: '*/*',
      ...(options.header ?? {})
    }
    const res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body,
      redirect: 'follow',
      signal: controller.signal
    })
    const buffer = Buffer.from(await res.arrayBuffer())
    const flatHeaders: Record<string, string> = {}
    res.headers.forEach((v, k) => {
      flatHeaders[k] = v
    })
    if (!res.ok && !options.allowHttpError) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`)
    }
    return { ok: res.ok, status: res.status, finalUrl: res.url || url, headers: flatHeaders, buffer }
  } catch (err) {
    const e = err as Error
    if (e.name === 'AbortError') throw new Error(`请求超时（${timeoutMs / 1000}s）`)
    throw new Error(e.message || '网络请求失败')
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchText(url: string, options: RequestOptions = {}): Promise<string> {
  const res = await request(url, options)
  return decodeResponse(res, options.encoding)
}

/** 已经拿到 RawResponse 时的解码版本：按响应头 / 内容嗅探编码再转成文本 */
export function decodeResponse(res: RawResponse, forced?: string): string {
  const contentType = res.headers['content-type'] ?? ''
  const encoding = detectEncoding(res.buffer, contentType, forced)
  if (encoding === 'utf-8' || encoding === 'utf8') return res.buffer.toString('utf-8')
  if (!iconv.encodingExists(encoding)) return res.buffer.toString('utf-8')
  return iconv.decode(res.buffer, encoding)
}

/** 带 JSON.parse 容错的文本接口：部分站点返回 BOM 或非标准 JSON */
export async function fetchJson<T = unknown>(url: string, options: RequestOptions = {}): Promise<T> {
  const text = await fetchText(url, options)
  return parseLooseJson<T>(text)
}

export function parseLooseJson<T = unknown>(text: string): T {
  const cleaned = text.replace(/^\uFEFF/, '').trim()
  try {
    return JSON.parse(cleaned) as T
  } catch {
    // 兜底：截取第一个 { 到最后一个 }
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1)) as T
    throw new Error('返回内容不是合法 JSON')
  }
}

/**
 * 下载到文件：流式写盘，不把整个文件读进内存（一集可能几百 MB）。
 *
 * 与 request() 的区别：
 *  · 支持外部 AbortSignal，暂停/取消时能立刻掐断；
 *  · 支持 Range（断点续传）与自定义请求头（Referer / UA，采集站强校验）；
 *  · 边下边回报字节数，速度由调用方按时间差算。
 *
 * 返回 { total, resumable }：total 是响应声称的总字节数（含已存在部分），
 * resumable=true 表示服务器接受了 Range、这次是接着写。
 */
export interface DownloadToFileOptions {
  header?: Record<string, string>
  timeoutMs?: number
  signal?: AbortSignal
  /** Range 起始字节；传了就带 Range: bytes=N- */
  startAt?: number
  /** 追加写（断点续传时 true，否则截断重写） */
  append?: boolean
  onBytes?: (done: number, total: number) => void
}

export async function downloadToFile(
  url: string,
  dest: string,
  options: DownloadToFileOptions = {}
): Promise<{ total: number; resumable: boolean; done: number }> {
  const controller = new AbortController()
  // 下载大文件不能套 20s 默认超时：只在外层显式给 timeoutMs 时才设看门狗
  const timer = options.timeoutMs
    ? setTimeout(() => controller.abort(), options.timeoutMs)
    : null
  // 外部 signal 触发时也 abort 内部 controller
  const onAbort = (): void => controller.abort()
  options.signal?.addEventListener('abort', onAbort, { once: true })

  try {
    await mkdir(dirname(dest), { recursive: true })
    const headers: Record<string, string> = {
      'User-Agent': options.header?.['User-Agent'] ?? DEFAULT_UA,
      Accept: '*/*',
      ...(options.header ?? {})
    }
    if (options.startAt && options.startAt > 0) {
      headers['Range'] = `bytes=${options.startAt}-`
    }
    const res = await fetch(url, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: controller.signal
    })
    if (!res.ok && res.status !== 206) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`)
    }
    const resumable = res.status === 206
    const contentLength = Number(res.headers.get('content-length') ?? 0) || 0
    const total = (options.startAt ?? 0) + contentLength
    if (!res.body) throw new Error('响应没有内容')

    let done = options.startAt ?? 0
    let lastReport = 0
    const nodeStream = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0])
    // 用 transform 统计字节：Node 18+ 的 fetch body 是 Web ReadableStream
    const counting = async function* (): AsyncGenerator<Uint8Array> {
      for await (const chunk of nodeStream) {
        const buf = chunk as Uint8Array
        done += buf.byteLength
        const now = Date.now()
        if (now - lastReport > 120) {
          lastReport = now
          options.onBytes?.(done, total)
        }
        yield buf
      }
    }
    await pipeline(
      Readable.from(counting()),
      createWriteStream(dest, { flags: options.append ? 'a' : 'w' })
    )
    options.onBytes?.(done, total)
    return { total, resumable, done }
  } finally {
    if (timer) clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
  }
}

/**
 * 探测直链是否支持 Range（用于 mp4 断点续传）。
 * 带 Range: bytes=0-0 请求一个字节，206 即支持。
 */
export async function probeRange(
  url: string,
  header: Record<string, string> = {},
  signal?: AbortSignal
): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'User-Agent': header['User-Agent'] ?? DEFAULT_UA, Range: 'bytes=0-0', ...header },
      redirect: 'follow',
      signal
    })
    return res.status === 206
  } catch {
    return false
  }
}

/** 按 host 通配规则匹配请求头，支持 *.example.com */
export function matchHeaderRules(
  url: string,
  rules: Array<{ host: string; header: Record<string, string> }>
): Record<string, string> {
  let host = ''
  try {
    host = new URL(url).host
  } catch {
    return {}
  }
  const merged: Record<string, string> = {}
  for (const rule of rules) {
    const pattern = rule.host?.trim()
    if (!pattern) continue
    const re = new RegExp(
      '^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$',
      'i'
    )
    if (re.test(host)) Object.assign(merged, rule.header ?? {})
  }
  return merged
}

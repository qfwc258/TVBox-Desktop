/**
 * JS 蜘蛛宿主层 —— 移植自 MisaTV (GPL-3.0) 的 kniephos bootstrap 方案。
 *
 * 原理：把 MisaTV 用 QuickJS 跑的 bootstrap.js 搬到 Node 的 vm 沙箱里。
 * bootstrap 通过同步的 sendMessage(name, payloadJson) 回调宿主，我们在 Node 侧实现：
 *   __net    → execFileSync('curl', ...)（同步 HTTP，Windows 10+ / macOS / Linux 自带）
 *   __module → 从 assets/spider/js_lib 读取模块源码（ESM 已预转 CJS）
 *   __local  → 内存 Map + 落盘（key-value 缓存）
 *   __md5/__sha1/__sha256/__b64e/__b64d → node:crypto
 *
 * 调用协议（与 MisaTV 一致）：
 *   1) eval(bootstrap.js) 注入宿主函数
 *   2) 加载 .js 脚本源码
 *   3) __kniephosInitSpider(source, apiUrl, extJson, isModule) → {ok, style, ...}
 *   4) __kniephosInvoke(action, argsJson) → JSON 字符串（结果或 {__error}）
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { app } from 'electron'
import vm from 'node:vm'
import type { Site } from '@shared/types'

/** spider 资源根目录：打包后在 exe 同级 spider/，开发态在项目 assets/spider/ */
function resourceRoot(): string {
  return app.isPackaged
    ? join(dirname(app.getPath('exe')), 'spider')
    : join(app.getAppPath(), 'assets', 'spider')
}

const JS_LIB_DIR = () => join(resourceRoot(), 'js_lib')
const CACHE_DIR = () => join(app.getPath('userData'), 'spider-cache')

let bootstrapSrc: string | null = null
function getBootstrap(): string {
  if (bootstrapSrc) return bootstrapSrc
  bootstrapSrc = readFileSync(join(resourceRoot(), 'bootstrap.js'), 'utf8')
  return bootstrapSrc
}

/** 把脚本请求名映射到已转 CJS 的文件名 */
function moduleFile(spec: string): string | null {
  const clean = spec.split('?')[0].split('#')[0]
  const base = basename(clean)
  const candidates: string[] = []
  // 优先 CJS 版本
  if (/\.js$/i.test(base)) candidates.push(base.replace(/\.js$/i, '.cjs.js'))
  candidates.push(base)
  for (const c of candidates) {
    const p = join(JS_LIB_DIR(), c)
    if (existsSync(p)) return p
  }
  return null
}

/** 内存 KV 缓存 + 落盘 */
const memStore = new Map<string, string>()
let memLoaded = false
function loadMem(): void {
  if (memLoaded) return
  memLoaded = true
  try {
    const p = join(CACHE_DIR(), 'local.json')
    if (existsSync(p)) {
      const obj = JSON.parse(readFileSync(p, 'utf8'))
      for (const [k, v] of Object.entries(obj)) memStore.set(k, String(v))
    }
  } catch {
    /* 缓存损坏就当空 */
  }
}
function persistMem(): void {
  try {
    mkdirSync(CACHE_DIR(), { recursive: true })
    const obj: Record<string, string> = {}
    for (const [k, v] of memStore) obj[k] = v
    writeFileSync(join(CACHE_DIR(), 'local.json'), JSON.stringify(obj), 'utf8')
  } catch {
    /* 落盘失败不影响本次 */
  }
}

/** 同步 HTTP —— 用系统 curl，对齐 MisaTV 的 Process.runSync(curl) */
function syncNet(payload: Record<string, any>): string {
  const url = String(payload.url ?? '')
  if (!url) return JSON.stringify({ headers: {}, content: '', status: 0, ok: false, url })

  // file:// 本地资源
  if (/^file:\/\//i.test(url)) {
    try {
      let p = url.replace(/^file:\/\//i, '')
      const q = p.indexOf('?')
      if (q >= 0) p = p.slice(0, q)
      const d = p.indexOf('$')
      if (d > 0) p = p.slice(0, d)
      const bytes = readFileSync(p)
      const charset = String(payload.charset ?? '').toLowerCase()
      const content = /gbk|gb2312/i.test(charset)
        ? decodeGbk(bytes)
        : bytes.toString('utf8')
      return JSON.stringify({ headers: {}, content, status: 200, ok: true, url })
    } catch {
      return JSON.stringify({ headers: {}, content: '', status: 404, ok: false, url })
    }
  }

  const args: string[] = ['-sS', '-L', '-i', '--compressed']
  const method = String(payload.method ?? 'get').toLowerCase()
  if (method !== 'get') args.push('-X', method.toUpperCase())
  const headers = (payload.headers && typeof payload.headers === 'object') ? payload.headers : {}
  for (const [k, v] of Object.entries(headers)) {
    if (v != null && String(v)) args.push('-H', `${k}: ${v}`)
  }
  if (payload.body) args.push('--data-binary', String(payload.body))
  const timeoutSec = Math.max(1, Math.round(Number(payload.timeout ?? 10000) / 1000))
  args.push('--max-time', String(timeoutSec))
  if (payload.redirect === 0) args.push('--max-redirs', '0')
  args.push(url)

  let raw = ''
  let status = 0
  try {
    const out = execFileSync('curl', args, {
      encoding: 'buffer',
      maxBuffer: 64 * 1024 * 1024,
      timeout: timeoutSec * 1000 + 2000,
      windowsHide: true
    }) as Buffer
    raw = out.toString('binary')
  } catch (err: any) {
    // curl 出错码非 0 时仍可能有 stdout（stderr 才是错误），尝试保留
    if (err?.stdout) raw = Buffer.from(err.stdout).toString('binary')
  }

  // 解析 status / headers / body（-i 输出：状态行 + 头 + 空行 + body）
  const respHeaders: Record<string, string> = {}
  let bodyBuf: Buffer
  const sep = raw.indexOf('\r\n\r\n')
  const sepLen = 4
  const lfSep = raw.indexOf('\n\n')
  let head = ''
  let bodyStart = 0
  if (sep >= 0) { head = raw.slice(0, sep); bodyStart = sep + sepLen }
  else if (lfSep >= 0) { head = raw.slice(0, lfSep); bodyStart = lfSep + 2 }
  if (head) {
    // 多次重定向会有多段头，取最后一段的状态
    const blocks = head.split(/\r?\n\r?\n/)
    const last = blocks[blocks.length - 1]
    const lines = last.split(/\r?\n/)
    const statusLine = lines.find((l) => /^HTTP\//i.test(l)) ?? ''
    const m = statusLine.match(/HTTP\/[\d.]+\s+(\d+)/)
    status = m ? Number(m[1]) : 0
    for (const line of lines.slice(1)) {
      const ci = line.indexOf(':')
      if (ci > 0) respHeaders[line.slice(0, ci).trim()] = line.slice(ci + 1).trim()
    }
  }
  bodyBuf = Buffer.from(raw.slice(bodyStart), 'binary')

  const buffer = Number(payload.buffer ?? 0)
  let content: string
  if (buffer === 1) {
    content = bodyBuf.toString('base64')
  } else {
    const charset = String(payload.charset ?? '').toLowerCase()
    if (/gbk|gb2312|gb18030/i.test(charset)) content = decodeGbk(bodyBuf)
    else content = bodyBuf.toString('utf8')
  }
  return JSON.stringify({
    headers: respHeaders,
    content,
    status,
    ok: status >= 200 && status < 400,
    url
  })
}

function decodeGbk(buf: Buffer): string {
  try {
    // Node 内置不支持 gbk 解码，用 js_lib 的 gbk.js 太重；这里用 iconv-lite（项目已有依赖）
    const iconv = require('iconv-lite')
    return iconv.decode(buf, 'gbk')
  } catch {
    return buf.toString('utf8')
  }
}

/** 构造沙箱里的同步 sendMessage */
function makeSendMessage(): (name: string, payload: string) => string {
  return (name: string, payload: string): string => {
    let p: Record<string, any> = {}
    try { p = payload ? JSON.parse(payload) : {} } catch { /* ignore */ }
    switch (name) {
      case '__net':
        return syncNet(p)
      case '__module': {
        const spec = String(p.spec ?? '')
        const file = moduleFile(spec)
        if (!file) return JSON.stringify({ ok: false })
        try {
          const source = readFileSync(file, 'utf8')
          return JSON.stringify({ ok: true, key: spec, source })
        } catch {
          return JSON.stringify({ ok: false })
        }
      }
      case '__local': {
        loadMem()
        const op = String(p.op ?? 'get')
        const key = String(p.key ?? '')
        if (op === 'get') return memStore.get(key) ?? ''
        if (op === 'set') { memStore.set(key, String(p.value ?? '')); persistMem(); return '' }
        if (op === 'del') { memStore.delete(key); persistMem(); return '' }
        return ''
      }
      case '__md5': return createHash('md5').update(String(p.s ?? ''), 'utf8').digest('hex')
      case '__sha1': return createHash('sha1').update(String(p.s ?? ''), 'utf8').digest('hex')
      case '__sha256': return createHash('sha256').update(String(p.s ?? ''), 'utf8').digest('hex')
      case '__b64e': return Buffer.from(String(p.s ?? ''), 'utf8').toString('base64')
      case '__b64d':
        try { return Buffer.from(String(p.s ?? ''), 'base64').toString('utf8') }
        catch { return '' }
      default:
        return ''
    }
  }
}

interface SiteRuntime {
  context: vm.Context
  hash: string
  api: string
}

/** 每个站点的 vm 沙箱缓存（key = site.api） */
const runtimes = new Map<string, SiteRuntime>()

function createContext(): vm.Context {
  const sandbox: Record<string, any> = {
    sendMessage: makeSendMessage(),
    console: { log: (...a: any[]) => {}, info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
    setTimeout: (fn: (...a: any[]) => void, ms?: number) => setTimeout(fn, ms ?? 0),
    clearTimeout: (id: any) => clearTimeout(id),
    setInterval: (fn: (...a: any[]) => void, ms?: number) => setInterval(fn, ms ?? 0),
    clearInterval: (id: any) => clearInterval(id),
    TextDecoder,
    TextEncoder,
    URL,
    URLSearchParams,
    Buffer,
    atob: (s: string) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s: string) => Buffer.from(s, 'binary').toString('base64')
  }
  sandbox.globalThis = sandbox
  const ctx = vm.createContext(sandbox, { codeGeneration: { strings: true, wasm: false } })
  vm.runInContext(getBootstrap(), ctx, { timeout: 10000 })
  return ctx
}

/** 载入脚本并初始化蜘蛛。返回运行时。__kniephosInitSpider 内部会 eval 脚本。 */
function ensureRuntime(site: Site, scriptSource: string): SiteRuntime {
  const cached = runtimes.get(site.api)
  if (cached) return cached

  const context = createContext()
  // 检测 ESM（有 import/export 语句）。bootstrap 对 ESM 走 __evalModule。
  const isModule = /^\s*(import|export)\s/m.test(scriptSource)

  const initFn = (context as any).__kniephosInitSpider
  if (typeof initFn !== 'function') throw new Error('JS 蜘蛛 bootstrap 未就绪')
  const ext = site.ext ?? ''
  const initRaw = initFn(scriptSource, site.api, ext, isModule)
  let init: any
  try { init = JSON.parse(initRaw) } catch { init = { ok: false, error: initRaw } }
  if (!init || init.ok !== true) {
    throw new Error(`JS 蜘蛛初始化失败：${init?.error ?? init?.initError ?? '未知错误'}`)
  }

  const hash = createHash('md5').update(scriptSource).digest('hex')
  const rt: SiteRuntime = { context, hash, api: site.api }
  runtimes.set(site.api, rt)
  return rt
}

/** 下载脚本源码（带 6 小时内存缓存） */
const scriptCache = new Map<string, { text: string; at: number; hash: string }>()
async function fetchScript(site: Site): Promise<{ text: string; hash: string }> {
  const api = site.api
  const cached = scriptCache.get(api)
  const now = Date.now()
  if (cached && now - cached.at < 6 * 3600 * 1000) return { text: cached.text, hash: cached.hash }

  let text = ''
  if (api.startsWith('file://')) {
    text = readFileSync(api.replace(/^file:\/\//i, '').split('?')[0], 'utf8')
  } else if (/^https?:\/\//i.test(api)) {
    // 异步下载，避免同步阻塞主线程（测试桩 / 本地服务与调用方同进程时尤其重要）
    const res = await fetch(api, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout((site.timeout ?? 20) * 1000)
    })
    if (!res.ok) throw new Error(`下载 JS 脚本失败：HTTP ${res.status}`)
    text = await res.text()
  } else {
    throw new Error(`不支持的 JS 脚本地址：${api}`)
  }
  text = text.replace(/^\uFEFF/, '').trim()
  if (!text) throw new Error('JS 蜘蛛脚本为空')
  if (text.startsWith('//bb')) throw new Error('该 JS 蜘蛛是 QuickJS 字节码（//bb），当前内核无法执行')
  if (text.startsWith('<') || /^not found/i.test(text)) throw new Error('JS 蜘蛛脚本返回了网页而不是脚本')
  const hash = createHash('md5').update(text).digest('hex')
  scriptCache.set(api, { text, hash, at: now })
  return { text, hash }
}

/** 调用蜘蛛方法。action ∈ init/home/category/detail/search/play */
export async function invokeJs(
  site: Site,
  action: string,
  args: unknown[]
): Promise<string> {
  const { text } = await fetchScript(site)
  const rt = ensureRuntime(site, text)
  const invokeFn = (rt.context as any).__kniephosInvoke
  if (typeof invokeFn !== 'function') throw new Error('JS 蜘蛛 invoke 未就绪')
  const raw = invokeFn(action, JSON.stringify(args))
  // invoke 可能返回 Promise
  const result = raw && typeof raw.then === 'function' ? await raw : raw
  const str = typeof result === 'string' ? result : JSON.stringify(result)
  return str
}

/** 重置某个站点的运行时（脚本更新后调用） */
export function resetJsRuntime(api: string): void {
  runtimes.delete(api)
  scriptCache.delete(api)
}

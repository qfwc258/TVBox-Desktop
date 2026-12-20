/**
 * 蜘蛛统一分发层 —— 把 JS / Python / JAR 三类蜘蛛归一到项目现有的 Vod/VodDetail 结构。
 * 运行时实现移植自 MisaTV (GPL-3.0)。
 *
 * 蜘蛛脚本遵循 TVBox/CMS 生态约定返回 JSON：
 *   home/category/search → { list: [{vod_id, vod_name, vod_pic, ...}], class?, total?, pagecount? }
 *   detail              → { list: [{vod_id, vod_name, vod_content, vod_play_from, vod_play_url, ...}] }
 */
import type { Category, Line, Site, Vod, VodDetail, VodPage } from '@shared/types'
import { cmsItemToVod } from './search'
import { parseLines } from './detail'
import { asArray } from './cms'
import { invokeJs, resetJsRuntime } from './spiderJs'
import { invokePy, detectPython } from './spiderPy'
import { invokeJar, jarRuntimeStatus } from './spiderJar'

/** 统一的蜘蛛调用入口：按 spiderKind 分发 */
async function invoke(site: Site, action: string, args: unknown[]): Promise<string> {
  const kind = site.spiderKind
  if (kind === 'js') return invokeJs(site, action, args)
  if (kind === 'py') {
    // MisaTV 的 Python 方法名与 CMS 略不同
    const pyMethod = PY_METHOD[action] ?? action
    const pyArgs = toPyArgs(action, args)
    return invokePy(site, pyMethod, site.ext ?? '', pyArgs)
  }
  if (kind === 'jar') return invokeJar(site, action, args)
  throw new Error('站点不是蜘蛛类型')
}

/**
 * Python runner 的 detail/player 参数约定：ids / vipFlags 必须是「JSON 数组的字符串」，
 * runner 会 json.loads 后再调用。JS 侧直接传数组即可，这里只针对 Python 调整。
 */
function toPyArgs(action: string, args: unknown[]): unknown[] {
  if (action === 'detail' && args.length) return [JSON.stringify(args[0])]
  if (action === 'play' && args.length >= 3) return [args[0], args[1], JSON.stringify(args[2])]
  return args
}

const PY_METHOD: Record<string, string> = {
  home: 'homeContent',
  category: 'categoryContent',
  detail: 'detailContent',
  search: 'searchContent',
  play: 'playerContent'
}

/** 解析蜘蛛返回的 JSON 字符串，容忍 {__error} 与裸字符串 */
function parseResult(raw: string): any {
  if (!raw) return null
  try {
    const obj = JSON.parse(raw)
    if (obj && typeof obj === 'object' && obj.__error) {
      throw new Error(`蜘蛛返回错误：${obj.__error}`)
    }
    return obj
  } catch (e) {
    if ((e as Error).message.startsWith('蜘蛛返回错误')) throw e
    // 不是 JSON：当作纯文本结果（某些 play 接口返回 m3u8 字符串）
    return raw
  }
}

/** 蜘蛛站点的分类树 */
export async function spiderCategories(site: Site): Promise<Category[]> {
  const raw = await invoke(site, 'home', [true])
  const obj = parseResult(raw)
  const classes = asArray<Record<string, unknown>>(obj?.class ?? obj?.classes ?? [])
  return classes
    .map((c) => ({
      type_id: String(c.type_id ?? c.id ?? ''),
      type_name: String(c.type_name ?? c.name ?? '')
    }))
    .filter((c) => c.type_id && c.type_name)
}

/** 蜘蛛站点的分类内容 */
export async function spiderCategoryVods(
  site: Site,
  tid: string,
  pg = 1,
  filter = ''
): Promise<VodPage> {
  const raw = await invoke(site, 'category', [tid, String(pg), filter])
  const obj = parseResult(raw)
  const list = asArray<Record<string, unknown>>(obj?.list ?? [])
    .map((item) => cmsItemToVod(item, site))
    .filter((v) => v.vod_name)
  return {
    page: Number(obj?.page ?? pg) || pg,
    pagecount: Number(obj?.pagecount ?? obj?.pageCount ?? 1) || 1,
    total: Number(obj?.total ?? list.length) || list.length,
    list
  }
}

/** 蜘蛛站点搜索 */
export async function spiderSearch(site: Site, wd: string, limit = 30): Promise<Vod[]> {
  const raw = await invoke(site, 'search', [wd, true, '1'])
  const obj = parseResult(raw)
  return asArray<Record<string, unknown>>(obj?.list ?? (Array.isArray(obj) ? obj : []))
    .slice(0, limit)
    .map((item) => cmsItemToVod(item, site))
    .filter((v) => v.vod_name && v.vod_id)
}

/** 蜘蛛站点详情 */
export async function spiderDetail(site: Site, vodId: string): Promise<VodDetail> {
  const raw = await invoke(site, 'detail', [vodId])
  const obj = parseResult(raw)
  const list = asArray<Record<string, unknown>>(obj?.list ?? (Array.isArray(obj) ? obj : []))
  if (!list.length) throw new Error('蜘蛛未返回详情数据')
  const item = list[0]
  const base = cmsItemToVod(item, site)
  const lines: Line[] = parseLines(
    String(item.vod_play_from ?? item.playFrom ?? ''),
    String(item.vod_play_url ?? item.playUrl ?? ''),
    String(item.vod_play_note ?? item.playNote ?? '')
  )
  return {
    ...base,
    vod_content: String(item.vod_content ?? item.content ?? item.vod_content_short ?? ''),
    lines
  }
}

/** 蜘蛛站点首页推荐（返回若干 Vod 作为一行） */
export async function spiderHome(site: Site): Promise<Vod[]> {
  const raw = await invoke(site, 'home', [true])
  const obj = parseResult(raw)
  const list = asArray<Record<string, unknown>>(obj?.list ?? [])
    .slice(0, 18)
    .map((item) => cmsItemToVod(item, site))
    .filter((v) => v.vod_name)
  return list
}

/** 蜘蛛站点播放地址解析（供播放器/下载复用） */
export async function spiderPlay(site: Site, flag: string, id: string): Promise<string> {
  const raw = await invoke(site, 'play', [flag, id, []])
  const obj = parseResult(raw)
  if (typeof obj === 'string') return obj
  // TVBox 播放接口常返回 {url, header, parse}
  return String(obj?.url ?? obj?.playUrl ?? obj?.url_parse ?? '')
}

/** 运行时自检：某站点是否可用（用于影视源页面的体检按钮） */
export async function spiderHealth(site: Site): Promise<{ ok: boolean; message: string }> {
  if (site.spiderKind === 'jar') {
    const st = jarRuntimeStatus()
    if (!st.ready) return { ok: false, message: st.reason }
  }
  if (site.spiderKind === 'py' && !detectPython()) {
    return { ok: false, message: '未检测到 Python 3.8+，请先安装并加入 PATH' }
  }
  try {
    const list = await spiderSearch(site, '测试', 1)
    return { ok: true, message: list.length ? `蜘蛛可用（返回 ${list.length} 条）` : '蜘蛛连通但无结果' }
  } catch (e) {
    return { ok: false, message: (e as Error).message }
  }
}

/** 脚本更新后重置运行时 */
export function resetSpiderRuntime(api: string): void {
  resetJsRuntime(api)
}

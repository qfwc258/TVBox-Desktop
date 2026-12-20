/**
 * Python 蜘蛛桥接层 —— 移植自 MisaTV (GPL-3.0) 的 runner.py + base/spider.py 协议。
 *
 * 协议：python runner.py <pyPath> <className> <method> <ext> [args...]
 *   stdout 输出 JSON 结果；stderr 是日志。className 默认 Spider。
 *
 * 依赖：本机 Python 3.8+（不随包分发，保持项目极简；未安装时给出明确提示）。
 * 脚本：api 是 .py URL → 下载到 userData/spider-cache/py/ 后交给 runner.py。
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { app } from 'electron'
import type { Site } from '@shared/types'

function resourceRoot(): string {
  return app.isPackaged
    ? join(dirname(app.getPath('exe')), 'spider')
    : join(app.getAppPath(), 'assets', 'spider')
}
const RUNNER = () => join(resourceRoot(), 'python', 'runner.py')
const PY_CACHE = () => join(app.getPath('userData'), 'spider-cache', 'py')

/** 探测本机 Python 命令 */
let pythonCmd: string | null | undefined
export function detectPython(): string | null {
  if (pythonCmd !== undefined) return pythonCmd
  for (const cmd of ['python', 'python3', 'py']) {
    try {
      execFileSync(cmd, ['--version'], { timeout: 5000, windowsHide: true, stdio: 'ignore' })
      pythonCmd = cmd
      return cmd
    } catch { /* try next */ }
  }
  pythonCmd = null
  return null
}

/** 下载并缓存 .py 脚本，返回本地路径 */
async function ensureScript(site: Site): Promise<string> {
  mkdirSync(PY_CACHE(), { recursive: true })
  const hash = createHash('md5').update(site.api).digest('hex')
  const local = join(PY_CACHE(), `${hash}.py`)
  if (existsSync(local)) return local
  if (/^file:\/\//i.test(site.api)) {
    return site.api.replace(/^file:\/\//i, '').split('?')[0]
  }
  if (!/^https?:\/\//i.test(site.api)) throw new Error(`不支持的 Python 脚本地址：${site.api}`)
  const res = await fetch(site.api, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout((site.timeout ?? 20) * 1000)
  })
  if (!res.ok) throw new Error(`下载 Python 脚本失败：HTTP ${res.status}`)
  const text = await res.text()
  if (!text.trim()) throw new Error('Python 蜘蛛脚本为空')
  writeFileSync(local, text, 'utf8')
  return local
}

/**
 * 调用 Python 蜘蛛方法。method 用 MisaTV 的命名：
 * homeContent / categoryContent / detailContent / searchContent / playerContent
 */
export async function invokePy(
  site: Site,
  method: string,
  ext: string,
  args: unknown[]
): Promise<string> {
  const py = detectPython()
  if (!py) throw new Error('未检测到 Python 3.8+。Python 蜘蛛需要本机安装 Python 并加入 PATH。')
  const pyPath = await ensureScript(site)
  const runner = RUNNER()
  if (!existsSync(runner)) throw new Error('Python 运行器 runner.py 缺失')

  // 从 ext / api 推断类名，默认 Spider
  let className = 'Spider'
  try {
    const obj = JSON.parse(ext || '{}')
    if (obj.className) className = String(obj.className)
    else if (obj.class_name) className = String(obj.class_name)
  } catch { /* ignore */ }

  const argv = [runner, pyPath, className, method, ext, ...args.map((a) => String(a))]
  const timeout = Math.max(5, (site.timeout ?? 20)) * 1000
  try {
    const out = execFileSync(py, argv, {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      timeout: timeout + 3000,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
    })
    return out.trim()
  } catch (err: any) {
    const stderr = String(err?.stderr ?? '').trim()
    const stdout = String(err?.stdout ?? '').trim()
    if (stdout) return stdout // 有些脚本正常结果也带非 0 退出码
    throw new Error(`Python 蜘蛛执行失败：${stderr || err?.message || '未知错误'}`)
  }
}

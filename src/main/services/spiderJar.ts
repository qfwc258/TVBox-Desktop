/**
 * JAR(dex) 蜘蛛桥接层 —— 参考 MisaTV (GPL-3.0) 的 spider-host.jar 方案。
 *
 * ⚠️ 重要限制：JAR 蜘蛛依赖外部运行时（JRE 17 + dex2jar + 加固壳 unidbg），
 * 这些二进制不随 MisaTV 源码分发（体积数百 MB），本项目也不随包捆绑。
 * 因此本模块只提供桥接框架 + 明确的能力检测：
 *   - 若检测到 JAVA_HOME / java 且用户已自行放置运行时资源 → 尝试调用
 *   - 否则给出清晰的「运行时未就绪」提示，并在影视源页灰显
 *
 * 这比静默失败更诚实：用户能明确知道这个源需要什么、为什么不可用。
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { app } from 'electron'
import type { Site } from '@shared/types'

function resourceRoot(): string {
  return app.isPackaged
    ? join(dirname(app.getPath('exe')), 'spider')
    : join(app.getAppPath(), 'assets', 'spider')
}
const HOST_JAR = () => join(resourceRoot(), 'jvm', 'spider-host.jar')

let javaCmd: string | null | undefined
function detectJava(): string | null {
  if (javaCmd !== undefined) return javaCmd
  const candidates = [process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : '', 'java']
  for (const cmd of candidates) {
    if (!cmd) continue
    try {
      execFileSync(cmd, ['-version'], { timeout: 5000, windowsHide: true, stdio: 'ignore' })
      javaCmd = cmd
      return cmd
    } catch { /* try next */ }
  }
  javaCmd = null
  return null
}

export function jarRuntimeStatus(): { ready: boolean; reason: string } {
  const java = detectJava()
  if (!java) {
    return {
      ready: false,
      reason: 'JAR/DEX 蜘蛛需要 Java 17 运行时（JRE）。请安装 JDK/JRE 17 并加入 PATH 或设置 JAVA_HOME。'
    }
  }
  if (!existsSync(HOST_JAR())) {
    return {
      ready: false,
      reason: 'JAR 蜘蛛宿主 spider-host.jar 缺失，且 dex2jar/unidbg 等运行时未随包分发。JAR 源在当前环境不可用，建议改用 JS 或 CMS 源。'
    }
  }
  return { ready: true, reason: '' }
}

/**
 * 调用 JAR 蜘蛛。当前为桥接框架：运行时就绪时通过 java -jar spider-host.jar 调用。
 * 由于运行时不随包分发，绝大多数情况下 jarRuntimeStatus().ready = false，
 * 会抛出明确提示而不会静默失败。
 */
export async function invokeJar(
  site: Site,
  action: string,
  args: unknown[]
): Promise<string> {
  const st = jarRuntimeStatus()
  if (!st.ready) throw new Error(st.reason)

  const java = detectJava()!
  const jar = site.jar ?? ''
  const argv = [
    '-jar', HOST_JAR(),
    '--jar', jar,
    '--api', site.api,
    '--action', action,
    '--args', JSON.stringify(args),
    '--ext', site.ext ?? ''
  ]
  try {
    const out = execFileSync(java, argv, {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      timeout: Math.max(10, (site.timeout ?? 30)) * 1000 + 3000,
      windowsHide: true
    })
    return out.trim()
  } catch (err: any) {
    throw new Error(`JAR 蜘蛛执行失败：${String(err?.stderr ?? err?.message ?? '未知错误').slice(0, 300)}`)
  }
}

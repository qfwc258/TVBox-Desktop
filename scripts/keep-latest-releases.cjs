/**
 * 发布后清理旧的 Release，保证远端只保留最近 KEEP 个版本（连同其 exe/zip 资产）。
 *
 * 为什么需要：每次云编译都会往同一个仓库 Release 里塞 exe/zip，时间一长资产越积越多。
 * 这个脚本在 action-gh-release 之后运行，按创建时间倒序，删除排名 KEEP 之后的 Release。
 * 删除 Release 时，其下所有 asset（exe/zip）会被 GitHub 一并删除，因此 exe 文件也只剩最近 KEEP 个。
 *
 * 只依赖 Node 20 内置的 fetch 与 GitHub 提供的 GITHUB_TOKEN，不引入任何第三方包。
 */
const KEEP = Number(process.env.KEEP_RELEASES || 3)

const owner = process.env.REPO_OWNER
const repo = process.env.REPO_NAME
const token = process.env.GITHUB_TOKEN

if (!owner || !repo || !token) {
  console.error('[cleanup] 缺少环境变量 REPO_OWNER / REPO_NAME / GITHUB_TOKEN')
  process.exit(1)
}

const API = 'https://api.github.com'
const headers = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'tvbox-release-cleanup'
}

async function request(path, options = {}) {
  const res = await fetch(`${API}${path}`, { ...options, headers: { ...headers, ...(options.headers || {}) } })
  if (res.status === 204) return null
  const text = await res.text()
  let body
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  if (!res.ok) {
    throw new Error(`${options.method || 'GET'} ${path} -> ${res.status}: ${typeof body === 'string' ? body : JSON.stringify(body)}`)
  }
  return body
}

async function listAllReleases() {
  const all = []
  let page = 1
  while (true) {
    const batch = await request(`/repos/${owner}/${repo}/releases?per_page=100&page=${page}`)
    if (!Array.isArray(batch) || batch.length === 0) break
    all.push(...batch)
    if (batch.length < 100) break
    page += 1
  }
  return all
}

;(async () => {
  const releases = await listAllReleases()
  // 按创建时间倒序（最新在前），draft 也纳入以免漏删
  releases.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))

  console.log(`[cleanup] 当前共有 ${releases.length} 个 Release，保留最近 ${KEEP} 个`)
  const toDelete = releases.slice(KEEP)
  if (toDelete.length === 0) {
    console.log('[cleanup] 无需清理')
    return
  }

  for (const rel of toDelete) {
    const tag = rel.tag_name
    process.stdout.write(`[cleanup] 删除 Release ${tag} (id=${rel.id}) ... `)
    try {
      await request(`/repos/${owner}/${repo}/releases/${rel.id}`, { method: 'DELETE' })
      // 顺手删掉对应的 git tag，避免 refs 里堆积旧版本
      try {
        await request(`/repos/${owner}/${repo}/git/refs/tags/${encodeURIComponent(tag)}`, { method: 'DELETE' })
      } catch {
        // tag 可能不存在或受保护，忽略即可（Release 已删，exe 资产已随之删除）
      }
      console.log('完成')
    } catch (err) {
      console.log(`失败: ${err.message}`)
      process.exitCode = 1
    }
  }
  console.log(`[cleanup] 完成，已删除 ${toDelete.length} 个旧 Release`)
})().catch((err) => {
  console.error('[cleanup] 未预期错误:', err.message)
  process.exit(1)
})

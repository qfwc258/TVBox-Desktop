import { Link } from 'react-router-dom'
import type { DownloadStatus, DownloadTask } from '@shared/types'
import { Icon } from '@/components/icons'
import { useApp } from '@/store/useApp'

const STATUS_LABEL: Record<DownloadStatus, string> = {
  queued: '排队中',
  resolving: '解析地址',
  downloading: '下载中',
  paused: '已暂停',
  done: '已完成',
  error: '失败',
  canceled: '已取消'
}

function fmtBytes(n: number): string {
  if (!n || n < 0) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let v = n
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

function fmtSpeed(n: number): string {
  return n > 0 ? `${fmtBytes(n)}/s` : '—'
}

export function Download(): JSX.Element {
  const downloads = useApp((s) => s.downloads)
  const settings = useApp((s) => s.settings)
  const pauseDownload = useApp((s) => s.pauseDownload)
  const resumeDownload = useApp((s) => s.resumeDownload)
  const cancelDownload = useApp((s) => s.cancelDownload)
  const removeDownload = useApp((s) => s.removeDownload)
  const clearDoneDownloads = useApp((s) => s.clearDoneDownloads)
  const pauseAllDownloads = useApp((s) => s.pauseAllDownloads)
  const resumeAllDownloads = useApp((s) => s.resumeAllDownloads)
  const removeAllDownloads = useApp((s) => s.removeAllDownloads)
  const updateSettings = useApp((s) => s.updateSettings)
  const notify = useApp((s) => s.notify)

  const active = downloads.filter((t) =>
    ['queued', 'resolving', 'downloading', 'paused'].includes(t.status)
  ).length
  const finished = downloads.filter((t) => t.status === 'done').length
  const pausable = downloads.some((t) => ['queued', 'resolving', 'downloading'].includes(t.status))
  const resumable = downloads.some((t) => t.status === 'paused')

  async function pickDir(): Promise<void> {
    const picked = await window.api.download.pickDir()
    if (!picked) return
    await updateSettings({ download: { ...(settings?.download ?? { dir: '', concurrency: 2, segmentConcurrency: 8 }), dir: picked } })
    notify(`下载目录已设为 ${picked}`, 'success')
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-title">下载管理</div>
          <div className="page-sub">
            {active ? `${active} 个任务进行中 · ` : ''}
            已完成 {finished} 集 · 纯本地下载，产出 .ts 文件
          </div>
        </div>
        <div className="hstack">
          <button
            type="button"
            className="btn btn-sm"
            disabled={!pausable}
            title="暂停所有进行中的任务"
            onClick={() => void pauseAllDownloads()}
          >
            <Icon name="close" size={14} /> 全部暂停
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!resumable}
            title="继续所有已暂停的任务"
            onClick={() => void resumeAllDownloads()}
          >
            <Icon name="play" size={14} /> 全部开始
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            disabled={!downloads.length}
            title="删除列表中的全部任务"
            onClick={() => {
              if (window.confirm(`确定删除全部 ${downloads.length} 个下载任务吗？已完成的文件不会被删除。`)) {
                void removeAllDownloads()
              }
            }}
          >
            <Icon name="trash" size={14} /> 全部删除
          </button>
          <span className="v-divider" />
          <button type="button" className="btn btn-sm" onClick={() => void pickDir()}>
            <Icon name="folder" size={14} /> 更换目录
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!downloads.some((t) => ['done', 'canceled', 'error'].includes(t.status))}
            onClick={() => void clearDoneDownloads()}
          >
            <Icon name="trash" size={14} /> 清空已结束
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!settings?.download?.dir}
            onClick={() => void window.api.download.openFolder(settings!.download.dir)}
          >
            打开下载文件夹
          </button>
        </div>
      </div>

      <div className="banner banner-info" style={{ marginBottom: 12 }}>
        下载目录：
        <span className="mono">{settings?.download?.dir || '还没选（首次下载时会让你选）'}</span>
        。同一部剧的所有集放在同一个文件夹里；m3u8 会拼成 .ts 文件，PotPlayer / VLC / mpv 都能直接播。
        仅下载你有权保存的内容。
      </div>

      {!downloads.length ? (
        <div className="empty">
          <div className="empty-icon">
            <Icon name="download" size={26} />
          </div>
          <div className="empty-title">还没有下载任务</div>
          <div className="empty-desc">
            在影片详情页点「一键下载全部」或勾选集数下载，任务会出现在这里。
          </div>
          <Link className="btn" to="/search">
            去分类浏览找片
          </Link>
        </div>
      ) : (
        <div className="panel">
          <div className="list">
            {downloads.map((t) => (
              <DownloadRow
                key={t.id}
                task={t}
                onPause={() => void pauseDownload(t.id)}
                onResume={() => void resumeDownload(t.id)}
                onCancel={() => void cancelDownload(t.id)}
                onRemove={() => void removeDownload(t.id)}
                onOpen={() => void window.api.download.openFolder(t.outPath || settings?.download?.dir || '')}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

interface RowProps {
  task: DownloadTask
  onPause: () => void
  onResume: () => void
  onCancel: () => void
  onRemove: () => void
  onOpen: () => void
}

function DownloadRow({ task, onPause, onResume, onCancel, onRemove, onOpen }: RowProps): JSX.Element {
  const busy = ['queued', 'resolving', 'downloading'].includes(task.status)
  const canPause = busy
  const canResume = task.status === 'paused'
  const canCancel = busy || task.status === 'paused'
  const done = task.status === 'done'

  return (
    <div className="list-row dl-row">
      <div className="list-row-main">
        <div className="list-row-title">
          <span className="truncate">{task.vodName}</span>
          <span className="tag tag-outline truncate" title={task.epName}>
            {task.epName}
          </span>
          <StatusTag status={task.status} />
        </div>
        <div className="list-row-sub truncate">
          {task.siteName} · {task.lineName} · {fmtBytes(task.bytesDone)} / {fmtBytes(task.bytesTotal)}
          {task.segmentsTotal ? ` · 分片 ${task.segmentsDone}/${task.segmentsTotal}` : ''}
          {busy ? ` · ${fmtSpeed(task.speed)}` : ''}
        </div>
        {task.error ? <div className="list-row-sub dl-error">{task.error}</div> : null}
        <div className="dl-track">
          <div className={`dl-fill${done ? ' done' : ''}`} style={{ width: `${Math.max(0, Math.min(100, task.progress))}%` }} />
        </div>
      </div>
      <div className="list-row-actions">
        <span className="fs-12 text-3 mono dl-pct">{task.progress}%</span>
        {canPause ? (
          <button type="button" className="btn btn-sm" title="暂停" onClick={onPause}>
            <Icon name="close" size={13} /> 暂停
          </button>
        ) : null}
        {canResume ? (
          <button type="button" className="btn btn-sm" onClick={onResume}>
            <Icon name="play" size={13} /> 继续
          </button>
        ) : null}
        {canCancel ? (
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            取消
          </button>
        ) : null}
        {done ? (
          <button type="button" className="btn btn-sm" title="打开所在文件夹" onClick={onOpen}>
            <Icon name="folder" size={13} />
          </button>
        ) : null}
        <button type="button" className="btn btn-sm btn-danger" title="从列表移除" onClick={onRemove}>
          <Icon name="trash" size={13} />
        </button>
      </div>
    </div>
  )
}

function StatusTag({ status }: { status: DownloadStatus }): JSX.Element {
  const cls =
    status === 'done'
      ? 'tag-success'
      : status === 'error'
        ? 'tag-danger'
        : status === 'downloading' || status === 'resolving'
          ? 'tag-accent'
          : status === 'paused'
            ? 'tag-warn'
            : 'tag-outline'
  return <span className={`tag ${cls}`}>{STATUS_LABEL[status]}</span>
}

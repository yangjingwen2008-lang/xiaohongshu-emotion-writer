import { useState } from 'react'
import { Save } from 'lucide-react'
import { ActionButton } from './ActionButton'
import { useModalDialog } from '../lib/useModalDialog'
import { request } from '../lib/api'
import type { StyleArchive } from '../types'

export function ArchiveDialog({ editing, onClose, onSave }: {
  editing?: StyleArchive; onClose: () => void; onSave: (item: StyleArchive) => void
}) {
  const { ref, close, cancel } = useModalDialog(onClose)
  const [name, setName] = useState(editing?.name || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true); setError('')
    try {
      const item = await request<StyleArchive>(editing ? `/style-archives/${editing.id}` : '/style-archives', {
        method: editing ? 'PATCH' : 'POST', body: JSON.stringify({ name: name.trim() }),
      })
      close(() => onSave(item))
    } catch (cause) { setError((cause as Error).message); setBusy(false) }
  }
  return <dialog ref={ref} className="archive-dialog" aria-labelledby="archive-title" onCancel={(event) => cancel(event, busy)}>
    <form onSubmit={save}>
      <h2 id="archive-title">{editing ? '重命名风格档案' : '新建风格档案'}</h2>
      <label>档案名称<input autoFocus required maxLength={60} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} /></label>
      {error && <p id="archive-error" className="error-banner" role="alert">{error}</p>}
      <div className="settings-actions"><button type="button" className="ghost" disabled={busy} onClick={() => close()}>取消</button><ActionButton busy={busy} busyLabel="保存中…" failed={!!error} aria-describedby={error ? 'archive-error' : undefined} icon={<Save size={16} />} disabled={!name.trim()}>{editing ? '保存名称' : '创建并切换'}</ActionButton></div>
    </form>
  </dialog>
}

import { useEffect, useRef, useState } from 'react'
import { request } from '../lib/api'
import type { StyleArchive } from '../types'

export function ArchiveDialog({ editing, onClose, onSave }: {
  editing?: StyleArchive; onClose: () => void; onSave: (item: StyleArchive) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(editing?.name || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { dialog.current?.showModal() }, [])
  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true); setError('')
    try {
      const item = await request<StyleArchive>(editing ? `/style-archives/${editing.id}` : '/style-archives', {
        method: editing ? 'PATCH' : 'POST', body: JSON.stringify({ name: name.trim() }),
      })
      onSave(item)
    } catch (cause) { setError((cause as Error).message); setBusy(false) }
  }
  return <dialog ref={dialog} className="archive-dialog" aria-labelledby="archive-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}>
    <form onSubmit={save}>
      <h2 id="archive-title">{editing ? '重命名风格档案' : '新建风格档案'}</h2>
      <label>档案名称<input autoFocus required maxLength={60} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} /></label>
      {error && <p className="error-banner" role="alert">{error}</p>}
      <div className="settings-actions"><button type="button" className="ghost" disabled={busy} onClick={onClose}>取消</button><button className="primary" disabled={busy || !name.trim()}>{busy ? '保存中…' : editing ? '保存名称' : '创建并切换'}</button></div>
    </form>
  </dialog>
}

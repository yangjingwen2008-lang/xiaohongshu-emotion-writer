import { useEffect, useState } from 'react'
import { ArrowUpRight, Plus } from 'lucide-react'
import { RainPrint } from './RainPrint'
import { ActionButton } from './ActionButton'
import type { Content } from '../types'
import { useArchive } from '../lib/archive'

function readIdea(ideaKey: string): { theme?: string; emotion?: string; extra?: string } {
  try { return JSON.parse(localStorage.getItem(ideaKey) ?? '{}') ?? {} }
  catch { return {} }
}

export function CreateCard({ onCreated, initiallyOpen = false }: { onCreated: (content: Content) => void; initiallyOpen?: boolean }) {
  const { request, storageKey } = useArchive()
  const ideaKey = storageKey('chaoshi-yuji.unfiled-idea.v1')
  const [idea] = useState(() => readIdea(ideaKey))
  const [theme, setTheme] = useState(idea.theme ?? '')
  const [emotion, setEmotion] = useState(idea.emotion ?? '')
  const [extra, setExtra] = useState(idea.extra ?? '')
  const [open, setOpen] = useState(initiallyOpen)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hasIdea = !!(theme.trim() || emotion.trim() || extra.trim())

  useEffect(() => {
    if (!open) return
    try {
      if (hasIdea) localStorage.setItem(ideaKey, JSON.stringify({ theme, emotion, extra }))
      else localStorage.removeItem(ideaKey)
    } catch { /* Local storage is optional. */ }
  }, [open, hasIdea, theme, emotion, extra, ideaKey])

  function discard() {
    try { localStorage.removeItem(ideaKey) } catch { /* Local storage is optional. */ }
    setTheme(''); setEmotion(''); setExtra(''); setError(''); setOpen(false)
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!theme.trim() || !emotion.trim()) { setError('请填写主题和主要情绪，不能只输入空格。'); return }
    setBusy(true); setError('')
    try {
      const content = await request<Content>('/contents', { method: 'POST', body: JSON.stringify({ theme: theme.trim(), emotion: emotion.trim(), extra_requirements: extra.trim() || null }) })
      discard()
      onCreated(content)
    } catch (cause) { setError((cause as Error).message) }
    finally { setBusy(false) }
  }

  if (!open) return (
    <button className="create-hero" data-has-idea={hasIdea || undefined} onClick={() => setOpen(true)}>
      <RainPrint />
      <span className="create-icon"><Plus size={22} /></span>
      <span className="create-title"><strong>{hasIdea ? '继续上次的念头' : '写下一个念头'}</strong>{hasIdea && <em>{theme || emotion || extra}</em>}</span>
      <ArrowUpRight className="create-arrow" size={24} />
    </button>
  )
  return (
    <form className="create-form" onSubmit={submit} aria-busy={busy}>
      {error && <p className="error-banner" role="alert">{error}</p>}
      <label>今日主题<input autoFocus required disabled={busy} maxLength={240} value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="例如：分开以后，我开始绕开那条街" /></label>
      <label>主要情绪<input required disabled={busy} maxLength={120} value={emotion} onChange={(e) => setEmotion(e.target.value)} placeholder="例如：延迟性痛感、依恋、羞耻" /></label>
      <label>补充要求（可选）<textarea disabled={busy} maxLength={2000} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="不想出现的意象、希望保留的语气……" /></label>
      <div className="row"><button type="button" className="ghost" disabled={busy || !hasIdea} onClick={discard}>清除暂存</button><button type="button" className="ghost" disabled={busy} onClick={() => setOpen(false)}>收起</button><ActionButton busy={busy} busyLabel="正在建立草稿…" icon={<ArrowUpRight size={16} />}>生成创作流程</ActionButton></div>
    </form>
  )
}

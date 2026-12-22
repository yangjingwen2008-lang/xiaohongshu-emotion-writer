import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, Plus } from 'lucide-react'
import { RainPrint } from './RainPrint'
import { ActionButton } from './ActionButton'
import type { Content } from '../types'
import { useArchive } from '../lib/archive'
import { IdeaFields } from './IdeaFields'

function readIdea(ideaKey: string): { theme?: string; emotion?: string; extra?: string } {
  try { return JSON.parse(localStorage.getItem(ideaKey) ?? '{}') ?? {} }
  catch { return {} }
}

export function CreateCard({ onCreated, initiallyOpen = false, reducedMotion = false }: {
  onCreated: (content: Content) => void; initiallyOpen?: boolean; reducedMotion?: boolean
}) {
  const { request, storageKey } = useArchive()
  const ideaKey = storageKey('chaoshi-yuji.unfiled-idea.v1')
  const [idea] = useState(() => readIdea(ideaKey))
  const [theme, setTheme] = useState(idea.theme ?? '')
  const [emotion, setEmotion] = useState(idea.emotion ?? '')
  const [extra, setExtra] = useState(idea.extra ?? '')
  const [open, setOpen] = useState(initiallyOpen)
  const sheet = useRef<HTMLElement>(null)
  const cover = useRef<HTMLButtonElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const [previousHeight, setPreviousHeight] = useState(0)
  const restoreFocus = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hasIdea = !!(theme.trim() || emotion.trim() || extra.trim())

  function turn(next: boolean) {
    const box = sheet.current
    setPreviousHeight(box && !reducedMotion && typeof box.animate === 'function' ? box.offsetHeight : 0)
    restoreFocus.current = !next
    setOpen(next)
  }

  useLayoutEffect(() => {
    const box = sheet.current
    const front = cover.current
    const inside = form.current
    if (!open && restoreFocus.current) {
      front?.focus({ preventScroll: true })
      restoreFocus.current = false
    }
    if (!previousHeight || !box || !front || !inside) return

    // Both faces pivot around the same moving edge, even with wrapped mobile fields.
    const target = box.offsetHeight
    const coverHeight = (open ? previousHeight : target) - (box.offsetHeight - box.clientHeight)
    const timing: KeyframeAnimationOptions = {
      duration: reducedMotion ? 0 : open ? 560 : 400, direction: open ? 'normal' : 'reverse',
      easing: 'cubic-bezier(.32, 0, .18, 1)', fill: 'both',
    }
    const height = box.animate([
      { height: `${open ? previousHeight : target}px` },
      { height: `${open ? target : previousHeight}px` },
    ], timing)
    const lid = front.animate([
      { height: `${coverHeight}px`, transform: 'translateY(0px) rotateX(0deg)', filter: 'brightness(1)' },
      { height: `${coverHeight}px`, transform: `translateY(-${coverHeight}px) rotateX(90deg)`, filter: 'brightness(.74)' },
    ], timing)
    const panel = inside.animate([
      { transform: `translateY(${coverHeight}px) rotateX(-90deg)`, filter: 'brightness(.78)' },
      { transform: 'translateY(0px) rotateX(0deg)', filter: 'brightness(1)' },
    ], timing)
    height.onfinish = () => setPreviousHeight(0)
    return () => {
      height.onfinish = null
      for (const animation of [height, lid, panel]) animation.cancel()
    }
  }, [open, previousHeight, reducedMotion])

  useEffect(() => {
    if (!open) return
    try {
      if (hasIdea) localStorage.setItem(ideaKey, JSON.stringify({ theme, emotion, extra }))
      else localStorage.removeItem(ideaKey)
    } catch { /* Local storage is optional. */ }
  }, [open, hasIdea, theme, emotion, extra, ideaKey])

  function discard() {
    try { localStorage.removeItem(ideaKey) } catch { /* Local storage is optional. */ }
    setTheme(''); setEmotion(''); setExtra(''); setError(''); turn(false)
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

  return <section ref={sheet} className="writing-sheet" aria-label="开始创作"
    data-turn={previousHeight ? (open ? 'opening' : 'closing') : undefined}>
    {(!open || !!previousHeight) && <button ref={cover} className="create-hero" inert={open} aria-hidden={open}
      data-paper-light="magnet" data-has-idea={hasIdea || undefined} onClick={() => turn(true)}>
      <RainPrint />
      <span className="create-icon"><Plus size={22} /></span>
      <span className="create-title"><strong>{hasIdea ? '继续上次的念头' : '写下一个念头'}</strong>{hasIdea && <em>{theme || emotion || extra}</em>}</span>
      <ArrowUpRight className="create-arrow" size={24} />
    </button>}
    {(open || !!previousHeight) && <form ref={form} className="create-form" inert={!open} aria-hidden={!open} onSubmit={submit} aria-busy={busy}>
      {error && <p className="error-banner" role="alert" id="create-error">{error}</p>}
      <IdeaFields busy={busy} theme={theme} setTheme={setTheme} emotion={emotion} setEmotion={setEmotion} extra={extra} setExtra={setExtra} />
      <div className="row"><button type="button" className="ghost" disabled={busy || !hasIdea} onClick={discard}>清除暂存</button><button type="button" className="ghost" disabled={busy} onClick={() => turn(false)}>收起</button><ActionButton busy={busy} busyLabel="正在建立草稿…" failed={!!error} aria-describedby={error ? 'create-error' : undefined} icon={<ArrowUpRight size={16} />}>生成创作流程</ActionButton></div>
    </form>}
  </section>
}

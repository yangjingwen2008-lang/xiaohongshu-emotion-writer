import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { ArrowRight } from 'lucide-react'
import { useModalDialog } from '../lib/useModalDialog'
import { RainFlower } from './RainFlower'
import { RainMark } from './RainMark'
import './folio.css'

export const openingDurationMs = 5000

function IssueDate() {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const year = date.getFullYear()
  return <time className="folio-date" dateTime={`${year}-${month}-${day}`}>
    <span>{year}.{month}.{day}</span>
    {date.toLocaleDateString('zh-CN', { weekday: 'long' })}
  </time>
}

type WelcomeActions = { onStart: () => void; onSkip: () => void }

export function WelcomeScene({ playing, onEnd, welcome, preview = false }: {
  preview?: boolean
  playing: boolean
  onEnd: () => void
  welcome?: WelcomeActions
}) {
  const title = useRef<HTMLHeadingElement>(null)
  const ended = useRef(false)
  const finish = useCallback(() => {
    if (ended.current) return
    ended.current = true
    onEnd()
  }, [onEnd])

  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(finish, openingDurationMs)
    function skip(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing) finish()
    }
    // The preview dialog handles Escape through its native cancel event.
    if (!preview) window.addEventListener('keydown', skip)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', skip)
    }
  }, [playing, finish, preview])
  useLayoutEffect(() => {
    if (!playing) {
      window.scrollTo({ top: 0 })
      title.current?.focus({ preventScroll: true })
    }
  }, [playing])

  return <main className="folio" aria-label={playing ? '开场动画' : '启动欢迎页'}
    data-page={playing ? (welcome ? 'arrival' : 'brand') : 'cover'}
    style={{ '--rain-duration': `${openingDurationMs}ms` } as CSSProperties}>
    <div className="folio-page">
      <header className="folio-header">
        <div className="folio-imprint"><RainMark />随笔工作台</div>
        <IssueDate />
      </header>

      <div className="folio-spread">
        <div className="folio-copy">
          <div className="folio-name" role="img" aria-label="字里行间">
            {Array.from('字里行间', (letter, i) => <span key={letter}
              style={{ '--letter': i } as CSSProperties}>{letter}</span>)}
          </div>
          <h1 ref={title} tabIndex={-1} className="folio-line" aria-hidden={playing} aria-label="把说不清的，先写下来。">
            把说不清的，<span>先写下来<svg className="folio-pencil" aria-hidden="true" viewBox="0 0 155 18" fill="none">
              <path pathLength="1" d="M3 12C33 6 112 0 152 6C141 7 109 9 101 13" />
            </svg></span>。
          </h1>
        </div>
        <RainFlower />
      </div>

      <footer className="folio-footer">
        <span className="folio-signature" lang="en">Between the Lines</span>
        <span className="folio-rule" aria-hidden="true" />
        {playing && <button className="paper-link animation-skip" onClick={finish}>跳过动画<ArrowRight size={16} /></button>}
        {welcome && !playing && <div className="cover-invitation">
          <button className="paper-link" onClick={welcome.onSkip}>跳过引导</button>
          <button className="primary" onClick={welcome.onStart}>开始使用<ArrowRight size={17} /></button>
        </div>}
      </footer>
    </div>
  </main>
}

export function OpeningPreview({ onEnd }: { onEnd: () => void }) {
  const { ref, cancel } = useModalDialog(onEnd)
  return <dialog ref={ref} className="notebook-preview" aria-label="重播欢迎动画" onCancel={cancel}>
    <WelcomeScene playing preview onEnd={onEnd} />
  </dialog>
}

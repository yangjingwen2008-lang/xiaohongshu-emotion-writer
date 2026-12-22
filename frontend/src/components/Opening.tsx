import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import type { SetupStatus } from '../types'
import { WritingConnection } from './WritingConnection'
import { RainMark } from './RainMark'

const chapters = ['起笔', '成篇', '连接写作服务'] as const

export function Opening({ status, error, onReload, onBack, onDone }: {
  status: SetupStatus | null
  error: string
  onReload: () => void
  onBack: () => void
  onDone: () => void
}) {
  const [step, setStep] = useState(0)
  const [direction, setDirection] = useState('forward')
  const title = useRef<HTMLHeadingElement>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)

  useLayoutEffect(() => {
    window.scrollTo({ top: 0 })
    title.current?.focus({ preventScroll: true })
  }, [step])

  function turn(next: number) {
    if (next < 0) { onBack(); return }
    if (next === step || next >= chapters.length) return
    setDirection(next < step ? 'backward' : 'forward')
    setStep(next)
  }

  return <main className="notebook" aria-label="首次使用引导" data-page="guide">
    <div className="notebook-sheet">
      <header className="notebook-head">
        <div className="notebook-brand"><RainMark />字里行间</div>
        <button className="paper-link" onClick={onDone}>跳过引导<ArrowRight size={15} /></button>
      </header>
      <div className="guide-leaf" key={step} data-direction={direction}
        onTouchStart={(event) => {
          const touch = event.touches[0]
          touchStart.current = event.touches.length === 1 && !(event.target as Element).closest('form, button')
            ? { x: touch.clientX, y: touch.clientY } : null
        }}
        onTouchCancel={() => { touchStart.current = null }}
        onTouchEnd={(event) => {
          const start = touchStart.current
          touchStart.current = null
          if (!start || event.touches.length || window.getSelection()?.toString()) return
          const dx = event.changedTouches[0].clientX - start.x
          const dy = event.changedTouches[0].clientY - start.y
          if (Math.abs(dx) > 65 && Math.abs(dx) > 1.5 * Math.abs(dy)) turn(step + (dx < 0 ? 1 : -1))
        }}>
        <div className="guide-copy">
          <h1 className="folio-heading" tabIndex={-1} ref={title}>{chapters[step]}<span className="ink-period" aria-hidden="true">。</span></h1>
          {step === 0 ? <p>写下一件惦记的事，再写下想到它时的心情。</p>
            : step === 1 ? <>
              <p>添一个具体的细节，开头就有了落笔的地方。</p>
              <dl className="guide-detail"><dt>具体细节</dt><dd>打了四个字‘最近好吗’，又删掉了</dd></dl>
            </> : <p>选择供应商，填入它的 API Key。密钥保存在本机，稍后也可以在设置里连接。</p>}
        </div>
        {step === 0 ? <figure className="guide-manuscript">
          <figcaption>起笔示例</figcaption>
          <dl className="guide-seeds">
            <dt>主题</dt><dd>想给很久没联系的人发消息</dd>
            <dt>情绪</dt><dd>想念，也有点犹豫</dd>
          </dl>
        </figure> : step === 1 ? <figure className="guide-manuscript">
          <figcaption>示例开头</figcaption>
          <blockquote>“最近好吗”在对话框里待了好一会儿。我把四个字一个个删掉，手指却还搁在那儿。往上翻，最后一句是你说的：“明天见。”</blockquote>
        </figure> : <div className="guide-connection">
          {status ? <WritingConnection status={status} onboarding onSaved={(stillOpen) => {
            onReload()
            if (stillOpen) onDone()
          }} /> : error ? <>
            <p className="error-banner" role="alert">{error}</p>
            <button className="ghost" onClick={onReload}>重试连接</button>
          </> : <p role="status">正在读取写作服务…</p>}
        </div>}
      </div>
      <footer className="guide-footer">
        <nav className="guide-index" aria-label="引导页码">
          {chapters.map((chapter, index) => <button key={chapter}
            aria-label={`第 ${index + 1} 步，共 3 步，${chapter}`} aria-current={index === step ? 'step' : undefined}
            onClick={() => turn(index)}>0{index + 1}</button>)}
        </nav>
        <div className="guide-actions">
          <button className="paper-link" onClick={(event) => { if (event.detail <= 1) turn(step - 1) }}><ArrowLeft size={16} />上一步</button>
          {step < 2 ? <button className="primary" onClick={(event) => { if (event.detail <= 1) turn(step + 1) }}>继续<ArrowRight size={16} /></button>
            : <button className="ghost" onClick={(event) => { if (event.detail <= 1) onDone() }}>稍后配置<ArrowRight size={16} /></button>}
        </div>
      </footer>
    </div>
  </main>
}

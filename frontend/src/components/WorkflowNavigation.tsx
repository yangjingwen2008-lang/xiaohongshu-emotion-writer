import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, LayoutDashboard } from 'lucide-react'
import type { Content } from '../types'
import { useModalDialog } from '../lib/useModalDialog'
import { ActionButton } from './ActionButton'
import { IdeaFields } from './IdeaFields'

const labels = ['生成方案', '选择入口', '补充细节', '编辑与检查', '导出与记录']
const stepName = (index: number) => labels[index] ?? '主题与情绪'

export function WorkflowNavigation({ content, steps, stage, busy, go, goHome }: {
  content: Content; steps: number[]; stage: number; busy: boolean; go: (step: number) => void; goHome: () => void
}) {
  const index = steps.indexOf(stage)
  const previous = steps[index - 1]
  const next = steps[index + 1]
  return <>
    <nav className="workflow-nav" aria-label="创作导航">
      {previous !== undefined && <button type="button" className="ghost" disabled={busy} title={`返回「${stepName(previous)}」`}
        onClick={e => { if (e.detail <= 1) go(previous) }}><ArrowLeft size={16} />上一步</button>}
      {stage >= 0 && next !== undefined && <button type="button" className="ghost" disabled={busy} title={`继续「${stepName(next)}」`}
        onClick={e => { if (e.detail <= 1) go(next) }}>下一步<ArrowRight size={16} /></button>}
      <button type="button" className="back" onClick={goHome}><LayoutDashboard size={15} />返回工作台</button>
    </nav>
    <header className="composer-head"><div>
      <h1>{stage < 0 ? '主题与情绪' : stage < 3 ? content.theme : content.title || content.theme}</h1>
      {stage >= 0 && <p>{content.emotion}{content.extra_requirements ? ` · ${content.extra_requirements}` : ''}</p>}
    </div></header>
    <span className="visually-hidden" role="status">{stepName(stage)}</span>
    {stage >= 0 && <ol className="workflow-steps" aria-label="创作步骤">{labels.map((label, i) =>
      <li key={label} aria-current={i === stage ? 'step' : undefined} className={i < stage ? 'done' : i === stage ? 'current' : ''}>
        <span>{i + 1}</span>{label}
      </li>
    )}</ol>}
  </>
}

export type Idea = { theme: string; emotion: string; extra_requirements: string | null }

export function ReviseIdea({ content, busy, locked, hasDraft, onCancel, onSave }: {
  content: Content; busy: boolean; locked: boolean; hasDraft: boolean; onCancel: () => void; onSave: (idea: Idea) => void
}) {
  const [theme, setTheme] = useState(content.theme)
  const [emotion, setEmotion] = useState(content.emotion)
  const [extra, setExtra] = useState(content.extra_requirements ?? '')
  const idea = { theme: theme.trim(), emotion: emotion.trim(), extra_requirements: extra.trim() || null }
  const changed = idea.theme !== content.theme || idea.emotion !== content.emotion || idea.extra_requirements !== (content.extra_requirements || null)
  const valid = !!(idea.theme && idea.emotion)
  return <form className="create-form revise-idea" onSubmit={event => {
    event.preventDefault()
    if (!valid || busy || locked) return
    if (changed) onSave(idea)
    else onCancel()
  }}>
    <IdeaFields busy={busy || locked} theme={theme} setTheme={setTheme} emotion={emotion} setEmotion={setEmotion} extra={extra} setExtra={setExtra} />
    {changed && !hasDraft && content.current_step !== 'idea_intake' && <p>保存后，需要根据新的主题和情绪重新生成方案。</p>}
    <div className="row">
      {(changed || locked) && <button type="button" className="ghost" onClick={onCancel} disabled={busy}>取消修改</button>}
      {!locked && <ActionButton busy={busy} busyLabel="正在保存…" disabled={!valid} type="submit">
        {changed ? hasDraft ? '另起一稿' : '保存并继续' : '下一步'}
      </ActionButton>}
    </div>
  </form>
}

export function BranchDialog({ description, onConfirm, onCancel }: {
  description: string; onConfirm: () => void; onCancel: () => void
}) {
  const dismiss = useRef<HTMLButtonElement>(null)
  const { ref, close, cancel } = useModalDialog(onCancel, dismiss)
  return <dialog className="leave-dialog" ref={ref} aria-labelledby="branch-title" aria-describedby="branch-description" onCancel={cancel}>
    <h2 id="branch-title">另起一稿？</h2>
    <p id="branch-description">{description}原稿和版本记录会保留在内容库。</p>
    <div className="settings-actions">
      <button ref={dismiss} className="ghost" onClick={() => close()}>取消</button>
      <button className="primary" onClick={() => close(onConfirm)}>另起一稿</button>
    </div>
  </dialog>
}

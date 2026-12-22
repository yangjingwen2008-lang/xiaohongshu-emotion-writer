import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronRight, FileText, LoaderCircle, ShieldCheck, Sparkles } from 'lucide-react'
import type { Artifact, Content } from '../types'
import { useArchive } from '../lib/archive'
import { ActionButton } from '../components/ActionButton'
import { RichEditor } from '../components/RichEditor'
import { MemoryDisclosure, OriginalityDisclosure, CitationDisclosure, ManualOriginalityPanel } from '../components/QualityDetails'
import { CoverStudio } from '../components/CoverStudio'
import { VersionHistory, type ArticleVersion } from '../components/VersionHistory'
import { BranchDialog, ReviseIdea, WorkflowNavigation, type Idea } from '../components/WorkflowNavigation'

type Branch = { name: string; data: object; next?: 'detail-question' | 'draft'; description: string }

export function Composer({ content, refresh, goHome, goSettings, writingConfigured = true, goWritingSettings, onDirtyChange, onBranch }: {
  content: Content; refresh: () => Promise<void>; goHome: () => void; goSettings?: () => void
  writingConfigured?: boolean; goWritingSettings?: () => void; onDirtyChange?: (dirty: boolean) => void
  onBranch?: (created: Content, generationError?: string) => Promise<void>
}) {
  const { request } = useArchive()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState<{ source: string; message: string } | null>(null)
  const [view, setView] = useState<number | null>(null)
  const [branch, setBranch] = useState<Branch | null>(null)
  const [dirty, setDirty] = useState(false)
  const trackChanges = useCallback((changed: boolean) => {
    setDirty(changed)
    onDirtyChange?.(changed)
  }, [onDirtyChange])
  const [detailInputs, setDetailInputs] = useState<Record<string, string>>({})
  const [versions, setVersions] = useState<ArticleVersion[] | null>(null)
  const [exportPath, setExportPath] = useState('')
  const [publishUrl, setPublishUrl] = useState('')
  const [publishedAt, setPublishedAt] = useState('')
  const [publishConfirmed, setPublishConfirmed] = useState(false)
  // API order is chronological. Each new attempt supersedes only its own type.
  const artifacts = useMemo(() => {
    const latest = new Map<string, Artifact['payload']>()
    for (const item of content.artifacts ?? []) latest.set(item.artifact_type, item.payload)
    return latest
  }, [content.artifacts])
  const plans = artifacts.get('NarrativePlanSet')?.plans || []
  const detail = artifacts.get('DetailQuestion')
  const selectedDetail = artifacts.get('SelectedDetail')
  const selectedMode = selectedDetail?.mode ?? (detail?.virtual_details?.includes(content.selected_detail) ? 'fictional' : 'real')
  const planId = content.selected_plan_id ?? ''
  const customDetail = detailInputs[planId] ?? (selectedMode === 'real' ? content.selected_detail ?? '' : '')
  const draft = artifacts.get('EssayDraft')
  const styleReview = artifacts.get('StyleReview')
  const aiToneReview = artifacts.get('AIToneReview')
  const originality = artifacts.get('OriginalityReport')
  const citationReport = artifacts.get('CitationVerificationReport')
  const citationBlocks = (citationReport?.items || []).some((item: any) => item.status !== 'verified')
  const riskReport = artifacts.get('RiskReport')
  const memoryReport = artifacts.get('GenerationMemoryReport')
  const hasDraft = !!draft
  // Browsing never rewinds the saved workflow. Keep the editor mounted, including its undo stack.
  const steps = [-1, 0]
  if (plans.length) steps.push(1)
  if (planId && (!hasDraft || detail)) steps.push(2)
  if (hasDraft) steps.push(3)
  if (content.status !== 'draft') steps.push(4)
  const stage = view !== null && steps.includes(view) ? view : steps[steps.length - 1]
  const locked = hasDraft && dirty
  const missingPlans = !busy && content.current_step === 'plan_selection' && !content.selected_plan_id && !plans.length
  const feedback = error ?? (missingPlans ? {
    source: 'plans', message: '生成的方案没有保存在这篇草稿中。可以到内容库查看同一主题的其他草稿。',
  } : null)

  useEffect(() => {
    if (!hasDraft) return
    let current = true
    request<ArticleVersion[]>(`/contents/${content.id}/versions`)
      .then(items => { if (current) setVersions(items) })
      .catch((cause: Error) => {
        if (!current) return
        setVersions(previous => previous ?? [])
        setError({ source: 'versions', message: cause.message })
      })
    return () => { current = false }
  }, [content.id, content.current_step, content.updated_at, hasDraft, request])
  const activeVersion = versions?.[0]

  function go(step: number) {
    if (busy) return
    setView(step === steps[steps.length - 1] ? null : step)
    setError(null)
    window.scrollTo?.({ top: 0 })
  }

  function buttonError(source: string) {
    const failed = feedback?.source === source
    return { failed, 'aria-describedby': failed ? 'workflow-error' : undefined }
  }

  async function action(name: string, path: string, body?: object, next?: 'detail-question' | 'draft', method = 'POST') {
    if (busy) return
    setBusy(name); setError(null)
    let committed = false
    try {
      await request(path, { method, body: body ? JSON.stringify(body) : undefined })
      committed = true
      if (next) await request(`/contents/${content.id}/workflow/${next}`, { method: 'POST' })
      await refresh()
    } catch (cause) {
      setError({ source: name, message: (cause as Error).message })
      // The selection may already be committed. Recover it without repeating either request.
      if (next) await refresh().catch(() => undefined)
    } finally {
      if (committed && (next || name === 'idea')) {
        setView(null)
        if (name === 'idea') setDetailInputs({})
        window.scrollTo?.({ top: 0 })
      }
      setBusy('')
    }
  }

  async function startBranch() {
    if (!branch || !onBranch || busy || locked) return
    setBranch(null)
    setBusy(branch.name); setError(null)
    try {
      const path = branch.next ? `/contents/${content.id}/workflow/branch` : '/contents'
      const created = await request<Content>(path, { method: 'POST', body: JSON.stringify(branch.data) })
      let generationError: string | undefined
      if (branch.next) {
        try { await request(`/contents/${created.id}/workflow/${branch.next}`, { method: 'POST' }) }
        catch (cause) { generationError = (cause as Error).message }
      }
      // Even a failed generation has a saved selection. Retry on the new article, never the original.
      await onBranch(created, generationError)
    } catch (cause) { setError({ source: branch.name, message: (cause as Error).message }) }
    finally { setBusy('') }
  }

  function reviseIdea(idea: Idea) {
    if (hasDraft) return setBranch({ name: 'idea', data: idea, description: '新稿会使用修改后的主题和情绪。' })
    return action('idea', `/contents/${content.id}/idea`, idea, undefined, 'PATCH')
  }

  function choosePlan(id: string) {
    if (id === planId) return go(2)
    const data = { plan_id: id }
    if (hasDraft) return setBranch({ name: id, data, next: 'detail-question', description: '将按新方案生成细节问题。' })
    return action(id, `/contents/${content.id}/workflow/select-plan`, data, 'detail-question')
  }

  function chooseDetail(value: string, mode: 'real' | 'fictional') {
    if (value === content.selected_detail && mode === selectedMode) {
      if (hasDraft) return go(3)
      return action('draft-retry', `/contents/${content.id}/workflow/draft`)
    }
    const data = { mode, detail: value }
    if (hasDraft) return setBranch({ name: value, data, next: 'draft', description: '将根据这个细节写出一篇新初稿。' })
    return action(value, `/contents/${content.id}/workflow/select-detail`, data, 'draft')
  }

  function runQuality() {
    return action('quality', `/contents/${content.id}/quality`)
  }

  async function saveDraft(title: string, body_html: string, body_text: string) {
    await request(`/contents/${content.id}/draft`, {
      method: 'PATCH', body: JSON.stringify({ title, body_html, body_text }),
    })
    await refresh()
  }

  async function makeExport() {
    if (busy) return
    setBusy('export'); setError(null); setExportPath('')
    try {
      if (!artifacts.has('CoverPNG')) await request(`/contents/${content.id}/cover/render`, { method: 'POST', body: JSON.stringify({ template: 'whitespace', copy: draft?.cover_copy }) })
      const result = await request<{ folder: string }>(`/contents/${content.id}/export`, { method: 'POST' })
      setExportPath(result.folder)
      await refresh()
    } catch (e) { setError({ source: 'export', message: (e as Error).message }) } finally { setBusy('') }
  }

  async function recordPublished(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy('publish'); setError(null)
    try {
      await request(`/contents/${content.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({ note_url: publishUrl, published_at: publishedAt ? new Date(publishedAt).toISOString() : null, confirm: publishConfirmed }),
      })
      setPublishUrl(''); setPublishConfirmed(false); await refresh()
    } catch (e) { setError({ source: 'publish', message: (e as Error).message }) } finally { setBusy('') }
  }

  return (
    <main className="page composer">
      <WorkflowNavigation content={content} steps={content.status === 'published' ? [4] : steps} stage={stage}
        busy={!!busy} go={go} goHome={goHome} />
      {branch && <BranchDialog description={branch.description} onConfirm={startBranch} onCancel={() => setBranch(null)} />}
      {stage < 3 && locked && <div className="workflow-note" role="status">
        <span>文稿还有未保存的修改。可以先回看，保存后再另起一稿。</span>
        <button type="button" className="ghost" onClick={() => go(3)}>继续编辑<ChevronRight size={16} /></button>
      </div>}
      {!writingConfigured && content.status === 'draft' && <div className="desk-connection">
        <p>写作服务未连接</p>
        <button className="ghost" onClick={goWritingSettings}>配置 API Key <ChevronRight size={16} /></button>
      </div>}
      {feedback && <div className="error-banner" id="workflow-error" role="alert">{feedback.message}</div>}
      {stage === -1 && <ReviseIdea content={content} busy={!!busy} locked={locked} hasDraft={hasDraft}
        onCancel={() => go(0)} onSave={reviseIdea} />}
      {stage === 0 && <section className="focus-card"><div>
        <h2>创作方案</h2>
        {plans.length > 0
          ? <button type="button" className="primary" disabled={!!busy} onClick={() => go(1)}>查看已有方案<ChevronRight size={16} /></button>
          : <ActionButton busy={busy === 'plans'} {...buttonError('plans')} busyLabel="正在构思方案…" icon={<Sparkles size={17} />}
              disabled={!!busy} onClick={() => action('plans', `/contents/${content.id}/workflow/plans`)}>生成三个方案</ActionButton>}
      </div></section>}
      {stage === 1 && <section>
        <h2 className="workflow-section-title">选择思想入口</h2>
        <div className="plans-grid">{plans.map((plan: any, index: number) => {
          const selected = plan.plan_id === planId
          return <article className="plan-card" key={plan.plan_id} data-selected={selected || undefined}>
            <span>0{index + 1}</span><small>{plan.angle}</small><h3>{plan.title}</h3>
            <blockquote>{plan.opening_example}</blockquote><p>{plan.core_view}</p>
            <div className="plan-meta"><b>场景</b>{plan.scenes.join(' · ')}</div>
            <ActionButton type="button" icon={selected ? <Check size={16} /> : <ChevronRight size={15} />}
              busy={busy === plan.plan_id} busyLabel="正在准备细节…" {...buttonError(plan.plan_id)}
              onClick={() => choosePlan(plan.plan_id)} disabled={!!busy || (locked && !selected)}>
              {selected ? '沿用这个方案' : '选择这个方案'}
            </ActionButton>
          </article>
        })}</div>
      </section>}
      {stage === 2 && !detail && !content.selected_detail && <section className="focus-card recovery-card"><div>
        <h2>方案已保存，继续补充细节</h2>
        <ActionButton busy={busy === 'detail-retry'} {...buttonError('detail-retry')} busyLabel="正在生成问题…" disabled={!!busy}
          onClick={() => action('detail-retry', `/contents/${content.id}/workflow/detail-question`)}>重新生成细节问题</ActionButton>
      </div></section>}
      {stage === 2 && content.selected_detail && !draft && <section className="focus-card recovery-card"><div>
        <h2>细节已确认，继续写出初稿</h2>
        <ActionButton busy={busy === 'draft-retry'} {...buttonError('draft-retry')} busyLabel="正在写出初稿…" disabled={!!busy}
          onClick={() => action('draft-retry', `/contents/${content.id}/workflow/draft`)}>重新生成初稿</ActionButton>
      </div></section>}
      {stage === 2 && detail && <section className="detail-card">
        <h2>{detail.question}</h2>
        <div className="detail-options">{detail.virtual_details.map((item: string) => {
          const selected = selectedMode === 'fictional' && content.selected_detail === item
          return <button key={item} type="button" disabled={!!busy || (locked && !selected)} aria-busy={busy === item}
            data-selected={selected || undefined} onClick={() => chooseDetail(item, 'fictional')}>
            {busy === item ? <><LoaderCircle className="spin" size={16} />正在写出初稿…</>
              : <>{item}{selected ? <Check size={16} aria-label="已选择" /> : <ChevronRight size={15} />}</>}
          </button>
        })}</div>
        <div className="custom-detail">
          <textarea aria-label="真实细节" value={customDetail} maxLength={1200} disabled={!!busy || locked}
            onChange={e => setDetailInputs({ ...detailInputs, [planId]: e.target.value })} placeholder="或者写下你自己的真实细节……" />
          <ActionButton {...buttonError(customDetail)} busy={!!busy && busy === customDetail} busyLabel="正在写出初稿…"
            disabled={!customDetail.trim() || !!busy || locked} onClick={() => chooseDetail(customDetail, 'real')}>
            {hasDraft && selectedMode === 'real' && customDetail === content.selected_detail ? '继续编辑原稿' : '确认这个细节'}
          </ActionButton>
        </div>
      </section>}
      <div className="workflow-manuscript" hidden={stage < 3}>
        {memoryReport && <details className="writing-context"><summary>写作依据与历史避重</summary><MemoryDisclosure report={memoryReport} /></details>}
        {originality && <details className="writing-context"><summary>原创度检查详情</summary><OriginalityDisclosure report={originality} /></details>}
        {citationReport && <details className="writing-context"><summary>文化引用核验详情</summary><CitationDisclosure report={citationReport} /></details>}
        {citationBlocks && <div className="error-banner">存在未核实或仅部分核实的文化引用，提交时会被阻止。请按核验建议改写后重新运行质量门禁。</div>}
        {(content.current_step === 'human_edit' || content.current_step === 'review_submission') && draft && <>
          <section className="draft-section">
            <div className="draft-aside">
              <h2>初稿已经保存</h2>
              <dl>
                <dt>备用标题</dt><dd>{draft.alternate_titles?.join(' / ')}</dd>
                <dt>封面短句</dt><dd>{draft.cover_copy}</dd>
                <dt>置顶评论</dt><dd>{draft.pinned_comment}</dd>
                <dt>发布时间</dt><dd>{draft.recommended_publish_time} · {draft.recommendation_confidence}可信度</dd>
              </dl>
              {!styleReview && content.status === 'draft' &&
                <ActionButton className="quality-button" busy={busy === 'quality'} {...buttonError('quality')}
                  busyLabel="正在检查文稿…" icon={<ShieldCheck size={16} />} disabled={!!busy}
                  onClick={runQuality}>运行五项质量门禁</ActionButton>}
              {styleReview && <div className="quality-summary">
                <div className="section-kicker">质量门禁</div>
                <p><b>风格</b>{styleReview.summary}</p>
                <p><b>AI 味</b>{aiToneReview?.summary}</p>
                <p><b>原创度</b>{originality?.passes_gate ? '当前检测范围通过' : '需要重构'}</p>
                <p><b>文化引用</b>{citationReport?.check_status === 'not_needed' ? '本稿无需核验'
                  : citationReport?.check_status === 'completed' ? '已完成有限公开来源核验' : '存在未核实引用，请查看上方说明'}</p>
                <p><b>风险</b>{riskReport?.blocks_submission ? '存在阻止项' : '无阻止提交项'}</p>
                {content.status === 'draft' &&
                  <ActionButton busy={busy === 'submit'} {...buttonError('submit')} busyLabel="正在提交…"
                    disabled={!originality?.passes_gate || riskReport?.blocks_submission || !!busy}
                    onClick={() => action('submit', `/contents/${content.id}/submit-review`, { confirm: true })}>
                    人工确认提交审核
                  </ActionButton>}
                {stage === 4 && content.status === 'pending_review' && <>
                  <div className="submitted"><Check size={15} />已进入待审核</div>
                  <ActionButton className="export-button" busy={busy === 'export'} {...buttonError('export')}
                    busyLabel="正在整理发布包…" success={!!exportPath} successLabel="发布包已生成"
                    icon={<FileText size={15} />} disabled={!!busy} onClick={makeExport}>生成封面与发布包</ActionButton>
                  {exportPath && <div className="export-path">已导出到<br />{exportPath}</div>}
                </>}
              </div>}
            </div>
            {versions === null
              ? <div className="editor-shell paper-surface editor-loading" role="status">
                  <span><LoaderCircle className="spin" size={16} />正在读取已保存的文稿…</span>
                </div>
              : <RichEditor contentId={content.id} onDirtyChange={trackChanges} active={stage >= 3}
                  title={activeVersion?.title || draft.title}
                  html={activeVersion?.body_html || draft.body.split('\n').map((p: string) => `<p>${p}</p>`).join('')}
                  onSave={saveDraft} />}
          </section>
          <VersionHistory versions={versions ?? []} />
          <details className="writing-context">
            <summary>手工补充比对来源</summary>
            <ManualOriginalityPanel contentId={content.id} onSaved={refresh} onRerun={runQuality} busy={!!busy} />
          </details>
        </>}
        {(content.status === 'draft' || content.status === 'pending_review') && draft &&
          <CoverStudio content={content} suggestedCopy={draft.cover_copy || content.title || content.theme}
            onChanged={refresh} onSettings={goSettings} />}
        {stage === 4 && content.status === 'pending_review' &&
          <form className="publication-form" onSubmit={recordPublished}>
            <h2>粘贴公开笔记链接</h2>
            <label>小红书笔记链接<input type="url" required value={publishUrl}
              onChange={(e) => setPublishUrl(e.target.value)} placeholder="https://www.xiaohongshu.com/explore/..." /></label>
            <label>实际发布时间（留空则使用当前时间）<input type="datetime-local" value={publishedAt}
              onChange={(e) => setPublishedAt(e.target.value)} /></label>
            <label className="confirm-line"><input type="checkbox" checked={publishConfirmed}
              onChange={(e) => setPublishConfirmed(e.target.checked)} />我确认这篇文章已经由我手动发布</label>
            <ActionButton busy={busy === 'publish'} {...buttonError('publish')} busyLabel="正在记录…"
              icon={<Check size={16} />} disabled={!publishUrl || !publishConfirmed || !!busy}>标记为已发布</ActionButton>
          </form>}
        {content.status === 'published' && <section className="published-confirmation"><Check size={22} /><div><h2>已记录为手动发布</h2></div></section>}
      </div>
    </main>
  )
}

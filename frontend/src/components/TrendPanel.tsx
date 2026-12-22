import { Select } from './Select'
import { useCallback, useEffect, useId, useState } from 'react'
import { CalendarClock, Check, ChevronRight, ExternalLink, LoaderCircle, Plus, RotateCcw, Save, Sparkles } from 'lucide-react'
import type { Content, SetupStatus, TrendCandidate, TrendRun, TrendSections, ManualTrendSource, TrendSchedule, OcrStatus, OcrRun } from '../types'
import { API } from '../lib/api'
import { useArchive } from '../lib/archive'
import { FileButton } from './FileButton'

function engineName(name: string) {
  return name === 'deepseek' ? 'DeepSeek' : name === 'tavily' ? 'Tavily' : name
}

export function TrendPanel({ status, onCreated, onSettings }: {
  status: SetupStatus | null; onCreated: (content: Content) => void; onSettings: () => void
}) {
  const { request, uploadRequest, url } = useArchive()
  const [candidates, setCandidates] = useState<TrendCandidate[]>([])
  const [runs, setRuns] = useState<TrendRun[]>([])
  const [sections, setSections] = useState<TrendSections | null>(null)
  const [scopeError, setScopeError] = useState('')
  const [selection, setSelection] = useState<string[] | null>(null)
  const selected = selection ?? sections?.selected ?? []
  const platforms = sections?.deepseek_platforms ?? []
  const [manualSources, setManualSources] = useState<ManualTrendSource[]>([])
  const [schedule, setSchedule] = useState<TrendSchedule | null>(null)
  const [ocrStatus, setOcrStatus] = useState<OcrStatus | null>(null)
  const [pendingOcr, setPendingOcr] = useState<OcrRun | null>(null)
  const [ocrLabel, setOcrLabel] = useState('截图讨论')
  const [ocrText, setOcrText] = useState('')
  const [ocrConfirmed, setOcrConfirmed] = useState(false)
  const [sourceType, setSourceType] = useState<'topic' | 'url'>('topic')
  const [sourceLabel, setSourceLabel] = useState('')
  const [sourceValue, setSourceValue] = useState('')
  const [sourceConfirmed, setSourceConfirmed] = useState(false)
  const manualId = useId()
  const [showManual, setShowManual] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [candidateRows, runRows, manualRows, scheduleValue, ocrValue, ocrRows, scope] = await Promise.all([
      request<TrendCandidate[]>('/trends/candidates'),
      request<TrendRun[]>('/trends/runs?limit=1'),
      request<ManualTrendSource[]>('/trends/manual-sources'),
      request<TrendSchedule>('/trends/schedule/status'),
      request<OcrStatus>('/ocr/status'),
      request<OcrRun[]>('/ocr/runs?purpose=trend'),
      request<TrendSections>('/trends/sections').catch((cause: Error) => {
        setScopeError(cause.message.includes('接口不存在') ? '请停止并重新启动字里行间，再刷新页面以启用分板块搜索。' : cause.message)
        return null
      }),
    ])
    if (scope) setScopeError('')
    setSections(scope)
    setCandidates(candidateRows); setRuns(runRows); setManualSources(manualRows); setSchedule(scheduleValue)
    setOcrStatus(ocrValue)
    const pending = ocrRows.find((item) => item.status === 'pending_confirmation') || null
    setPendingOcr(pending); if (pending) setOcrText(pending.corrected_text || pending.recognized_text || '')
  }, [request])
  useEffect(() => { void Promise.resolve().then(load).catch((e) => setError((e as Error).message)) }, [load])

  async function run(name: string, task: () => Promise<void>) {
    if (busy) return
    setBusy(name); setError('')
    try { await task() }
    catch (cause) {
      setError((cause as Error).message)
      if (name === 'refresh') await load().catch(() => undefined)
    } finally { setBusy('') }
  }

  function refresh() {
    return run('refresh', async () => {
      await request('/trends/refresh', {
        method: 'POST', body: JSON.stringify({ sections: selected }),
      })
      await load()
      setSelection(null)
    })
  }

  function saveManual(event: React.FormEvent) {
    event.preventDefault()
    return run('manual', async () => {
      await request('/trends/manual-sources', { method: 'POST', body: JSON.stringify({
        source_type: sourceType, label: sourceLabel, source_value: sourceValue, confirm: sourceConfirmed,
      }) })
      setSourceLabel(''); setSourceValue(''); setSourceConfirmed(false)
      await load()
    })
  }

  function uploadScreenshot(file?: File) {
    if (!file) return
    return run('ocr-upload', async () => {
      const body = new FormData()
      body.append('file', file)
      const result = await uploadRequest<OcrRun>('/ocr/trends', body)
      setPendingOcr(result); setOcrText(result.corrected_text || result.recognized_text || ''); setOcrConfirmed(false)
    })
  }

  function finishOcr(action: 'confirm' | 'discard') {
    if (!pendingOcr) return
    if (action === 'discard' && !window.confirm('永久删除这张截图并清除识别文字？此操作不能撤销。')) return
    return run(`ocr-${action}`, async () => {
      const body = action === 'confirm' ? { label: ocrLabel, corrected_text: ocrText, confirm: ocrConfirmed } : { confirm: true }
      await request(`/ocr/runs/${pendingOcr.id}/${action}`, { method: 'POST', body: JSON.stringify(body) })
      setPendingOcr(null); setOcrText(''); setOcrConfirmed(false)
      if (action === 'confirm') await load()
    })
  }

  function startFromCandidate(candidate: TrendCandidate) {
    if (!window.confirm(`用“${candidate.title}”创建新文章？`)) return
    return run(`use-${candidate.id}`, async () => {
      const content = await request<Content>(`/trends/candidates/${candidate.id}/use`, { method: 'POST', body: JSON.stringify({ confirm: true }) })
      onCreated(content)
    })
  }

  function toggleSchedule(action: 'install' | 'uninstall') {
    const wording = action === 'install' ? '创建每天 09:00 和 20:00 两个 Windows 计划任务' : '删除两个热点计划任务'
    if (!window.confirm(`确认${wording}？`)) return
    return run(`schedule-${action}`, async () => {
      const result = await request<TrendSchedule>(`/trends/schedule/${action}`, { method: 'POST', body: JSON.stringify({ confirm: true }) })
      setSchedule(result)
    })
  }

  const latestRun = runs[0]
  return <div className="panel wide trend-panel">
    <div className="panel-title trend-toolbar"><h2>今日热点候选</h2>
      <div><button className="ghost manual-toggle" aria-expanded={showManual} aria-controls={manualId} disabled={!!busy} onClick={() => setShowManual((open) => !open)}><Plus size={14} />补充话题或链接</button>
        <button className="primary" disabled={!!busy || !status?.deepseek_configured || !selected.length || !platforms.length} onClick={refresh}>
          {busy === 'refresh' ? <><LoaderCircle className="spin" size={15} />正在筛选热点</> : <><RotateCcw size={15} />手动刷新</>}
        </button>
      </div>
    </div>
    <div id={manualId} className="manual-fold" inert={!showManual} aria-hidden={!showManual}>
      <div className="manual-clip">
        <form className="trend-manual-form" onSubmit={saveManual}>
          <label>补充类型<Select value={sourceType} onChange={value => setSourceType(value as 'topic' | 'url')}
        options={[{ value: 'topic', label: '手工话题' }, { value: 'url', label: '公开链接' }]} /></label>
          <label>来源标签<input required maxLength={240} value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} placeholder="例如：最近反复看到的讨论" /></label>
          <label>{sourceType === 'url' ? '公开链接' : '话题或讨论摘要'}<textarea required maxLength={4000} value={sourceValue} onChange={(e) => setSourceValue(e.target.value)} /></label>
          <label className="confirm-line"><input type="checkbox" checked={sourceConfirmed} onChange={(e) => setSourceConfirmed(e.target.checked)} />确认保存这条来源</label>
          <button className="primary" disabled={!sourceConfirmed || !!busy}>{busy === 'manual' ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}保存手工来源</button>
          <section className="ocr-fallback">
            <header>
              <strong>截图识别</strong>
              {!pendingOcr && <FileButton kind="screenshot" label="选择热点截图" disabled={!ocrStatus?.available || !!busy}
                busy={busy === 'ocr-upload'} onFiles={([file]) => uploadScreenshot(file)} />}
            </header>
            {ocrStatus && !ocrStatus.available && <p role="status">{ocrStatus.reason || '识别工具暂不可用'}</p>}
            {pendingOcr && <div className="ocr-review">
              <img src={url(`${API}/ocr/runs/${pendingOcr.id}/image`)} alt="待确认的热点截图" />
              <label>来源标签<input required maxLength={240} value={ocrLabel} onChange={(e) => setOcrLabel(e.target.value)} /></label>
              <label>识别文字（请人工核对和修改）<textarea required maxLength={12000} value={ocrText} onChange={(e) => setOcrText(e.target.value)} /></label>
              <label className="confirm-line"><input type="checkbox" checked={ocrConfirmed} onChange={(e) => setOcrConfirmed(e.target.checked)} />已核对文字，保存后删除原图</label>
              <div className="ocr-actions"><button type="button" className="primary" disabled={!ocrConfirmed || !ocrText.trim() || !ocrLabel.trim() || !!busy} onClick={() => finishOcr('confirm')}>{busy === 'ocr-confirm' && <LoaderCircle className="spin" size={14} />}确认并保存</button><button type="button" className="ghost" disabled={!!busy} onClick={() => finishOcr('discard')}>放弃并永久删除</button></div>
            </div>}
          </section>
          {manualSources.length > 0 && <div className="trend-manual-list">已保存：{manualSources.slice(0, 3).map((item) => item.label).join('、')}</div>}
        </form>
      </div>
    </div>
    {scopeError && <p className="error-banner" role="alert">{scopeError}</p>}
    {sections?.options && <section className="trend-scope" aria-label="热点搜索设置">
      <div className="trend-scope-heading">
        <strong>搜索板块</strong><span>已选 {selected.length} / {sections.limit}</span>
        <button className="text-button" disabled={!!busy || !selected.length} onClick={() => setSelection([])}>清空选择</button>
      </div>
      <div className="trend-options" role="group" aria-label="搜索板块">
        {sections.options.map((name) => {
          const active = selected.includes(name)
          return <button key={name} type="button" aria-pressed={active}
            disabled={!!busy || (!active && selected.length >= sections.limit)}
            onClick={() => setSelection(active ? selected.filter((value) => value !== name) : [...selected, name])}>
            {active && <Check size={13} />}{name}
          </button>
        })}
      </div>
      {status && !status.deepseek_configured
        ? <p role="status">请先配置 DeepSeek。<button className="text-button" onClick={onSettings}>连接设置</button></p>
        : !platforms.length && <p role="alert">请停止并重新启动字里行间，再刷新页面以启用四站搜索。</p>}
    </section>}
    {error && <div className="error-banner">{error}</div>}
    {latestRun?.error_summary && !error && (latestRun.status === 'failed' || latestRun.candidate_count > 0
      ? <p className="error-banner" role="alert">{latestRun.error_summary}</p>
      : <details className="source-details"><summary>刷新详情</summary><p>{latestRun.error_summary}</p></details>)}
    {latestRun?.status === 'failed' && candidates.length > 0 && <p className="trend-note">以下保留上次成功刷新的选题。</p>}
    {candidates.length ? <div className="trend-cards">{candidates.map((candidate) => <article key={candidate.id}>
      <div className="trend-byline">{[...new Set(candidate.source_links.flatMap((link) => link.sections ?? [])), candidate.trend_signal].join(' · ')}</div>
      <h3>{candidate.title}</h3><p className="trend-angle">{candidate.female_emotional_angle}</p>
      <details className="source-details"><summary>选题依据</summary>
      <p>{candidate.source_platforms.join(' · ')} · {candidate.confidence}可信度</p>
      <dl><dt>趋势依据</dt><dd>{candidate.trend_basis}</dd><dt>账号匹配</dt><dd>{candidate.account_fit}</dd><dt>同质化风险</dt><dd>{candidate.homogeneity_risk}</dd>{candidate.cultural_association && <><dt>文化联想</dt><dd>{candidate.cultural_association}</dd></>}<dt>数据边界</dt><dd>{candidate.data_limitations}</dd></dl>
      {candidate.source_links.length > 0 && <div className="trend-links">{candidate.source_links.map((link) =>
        <a key={link.url} href={link.url} target="_blank" rel="noreferrer">
          <ExternalLink size={12} /><span>{link.platform}来源 · {link.title}
            {link.engines?.length ? <small>{link.engines.map(engineName).join(' + ')}{link.published_at && ` · ${new Date(link.published_at).toLocaleString('zh-CN')}`}</small> : null}
          </span>
        </a>)}</div>}
      </details>
      <button className="quality-button" disabled={!!busy} onClick={() => startFromCandidate(candidate)}>{busy === `use-${candidate.id}` ? <LoaderCircle className="spin" size={14} /> : <ChevronRight size={14} />}用这个选题开始写作</button>
    </article>)}</div> : <div className="empty-note"><Sparkles size={22} /><p>{latestRun ? '本次暂无候选' : '暂无热点候选'}</p></div>}
    <div className="trend-schedule"><CalendarClock size={18} /><div><strong>定时刷新 · 09:00 / 20:00</strong></div>{schedule?.supported ? (schedule.installed ? <button className="ghost" disabled={!!busy} onClick={() => toggleSchedule('uninstall')}>卸载计划任务</button> : <button className="ghost" disabled={!!busy} onClick={() => toggleSchedule('install')}>安装计划任务</button>) : <span>{schedule ? '仅支持 Windows' : '读取中…'}</span>}</div>
  </div>
}

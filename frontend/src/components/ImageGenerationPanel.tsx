import { Select } from './Select'
import { useRef, useState } from 'react'
import { Download, Sparkles, Trash2, X } from 'lucide-react'
import type { CoverCandidate, CoverState } from '../types'
import { useArchive } from '../lib/archive'
import { useModalDialog } from '../lib/useModalDialog'
import { ActionButton } from './ActionButton'

type Props = {
  contentId: string; state: CoverState | null; busy: string
  setBusy: (value: string) => void; reload: () => Promise<void>
  onGenerated: (candidate: CoverCandidate) => void; onSettings?: () => void
}

// Local image requests must stay inside the authenticated desktop WebView.
function CandidatePreview({ image, onClose }: { image: CoverCandidate; onClose: () => void }) {
  const { url } = useArchive()
  const { ref, close, cancel } = useModalDialog(onClose)
  const [zoom, setZoom] = useState(false)
  return <dialog ref={ref} className="candidate-preview" aria-label="候选图片预览" onCancel={cancel}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <header><span>{image.width} × {image.height}</span>
      <button type="button" className="icon-button" aria-label="关闭图片预览" onClick={() => close()}><X size={18} /></button>
    </header>
    <div><button type="button" aria-label="原始尺寸" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
      <img src={url(image.preview_url)} alt={image.prompt} />
    </button></div>
  </dialog>
}

export function ImageGenerationPanel({ contentId, state, busy, setBusy, reload, onGenerated, onSettings }: Props) {
  const { request, url } = useArchive()
  const [prompt, setPrompt] = useState('')
  const [sizeMode, setSizeMode] = useState('default')
  const [size, setSize] = useState('1024x1536')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [generateFailed, setGenerateFailed] = useState(false)
  const [preview, setPreview] = useState<CoverCandidate | null>(null)
  const pending = useRef(false)
  const waiting = busy === 'generate' || !!state?.image_generation_busy
  const disabled = !!busy || !!state?.image_generation_busy
  const root = `/contents/${contentId}/cover`

  async function generate(event: React.FormEvent) {
    event.preventDefault()
    if (pending.current || disabled || !prompt.trim() || !state?.auto_image_generation) return
    pending.current = true; setBusy('generate'); setError(''); setMessage(''); setGenerateFailed(false)
    try {
      const result = await request<CoverCandidate>(`${root}/generate`, { method: 'POST', body: JSON.stringify({ prompt: prompt.trim(), size: sizeMode === 'default' ? null : size }) })
      onGenerated(result)
      setMessage('图片已保存。')
    } catch (cause) { setGenerateFailed(true); setError((cause as Error).message) }
    finally {
      // Reload even after a lost response, without repeating the paid request.
      await reload().catch(() => setError('结果暂时无法刷新，请点击“重新载入图片”；不要重复提交生成。'))
      pending.current = false; setBusy('')
    }
  }

  async function candidateAction(id: string, action: 'use' | 'delete') {
    if (pending.current || disabled) return
    if (action === 'delete' && !window.confirm('删除这张候选图片？已选作封面的副本和历史发布包会保留。')) return
    pending.current = true; setBusy(`${action}:${id}`); setError(''); setMessage(''); setGenerateFailed(false)
    try {
      await request(`${root}/candidates/${id}${action === 'use' ? '/use' : ''}`, {
        method: action === 'use' ? 'POST' : 'DELETE', body: action === 'delete' ? JSON.stringify({ confirm: true }) : undefined,
      })
      setMessage(action === 'use' ? '已用作封面。' : '候选图片已删除。')
      await reload()
    } catch (cause) { setError((cause as Error).message) }
    finally { pending.current = false; setBusy('') }
  }

  return <div className="image-generation">
    <div className="panel-title"><span><Sparkles size={16} /> 描述生成图片</span></div>
    {!state ? <p className="cover-note">正在读取图像配置……</p> : !state.auto_image_generation && <div className="image-empty"><p>图像服务未配置</p>{onSettings && <button type="button" className="ghost" onClick={onSettings}>前往图像设置</button>}</div>}
    <form onSubmit={generate} onChange={() => { setMessage(''); setError(''); setGenerateFailed(false) }}>
      <label>画面描述<textarea rows={4} maxLength={4000} required value={prompt} disabled={disabled} onChange={(e) => setPrompt(e.target.value)} placeholder="例如：雨后的窗边，一杯咖啡，暖灰色调，胶片质感；上方留出标题空间，不添加文字。" /></label>
      <div className="image-size-row"><label>生成尺寸<Select value={sizeMode} disabled={disabled} onChange={setSizeMode}
        options={[{ value: 'default', label: '服务默认' }, { value: 'custom', label: '自定义尺寸' }]} /></label>{sizeMode === 'custom' && <label>宽 × 高<input aria-label="自定义生成尺寸" required pattern="[1-9][0-9]{1,4}x[1-9][0-9]{1,4}" value={size} disabled={disabled} onChange={(e) => setSize(e.target.value)} placeholder="1024x1536" /></label>}</div>
      <ActionButton busy={waiting} busyLabel="正在生成图片……" success={message === '图片已保存。'} failed={generateFailed && !!error}
        aria-describedby={generateFailed && error ? 'image-generation-error' : undefined} icon={<Sparkles size={16} />}
        disabled={!state?.auto_image_generation || !prompt.trim() || disabled}>生成图片</ActionButton>
    </form>
    {waiting && <p className="message" role="status">正在生成候选图片……</p>}
    {error && <p id="image-generation-error" className="error-banner" role="alert">{error}</p>}
    {message && <p className="message" role="status">{message}</p>}
    <div className="image-candidate-heading"><span>候选图片 · {state?.candidates?.length || 0}</span><button className="ghost" type="button" disabled={!!busy} onClick={() => { setError(''); void reload().catch((cause) => setError((cause as Error).message)) }}>重新载入图片</button></div>
    {!!state?.candidates?.length && <div className="image-candidates">{state.candidates.map((candidate) => <article className="image-candidate" key={candidate.id}>
      {import.meta.env.MODE === 'desktop'
        ? <button type="button" aria-label="查看生成图片大图" onClick={() => setPreview(candidate)}><img src={url(candidate.preview_url)} alt={candidate.prompt} loading="lazy" /></button>
        : <a href={url(candidate.preview_url)} target="_blank" rel="noreferrer" aria-label="查看生成图片大图"><img src={url(candidate.preview_url)} alt={candidate.prompt} loading="lazy" /></a>}
      <div className="image-candidate-body"><p>{candidate.prompt}</p><details className="source-details"><summary>图片信息</summary><p>{candidate.model} · {candidate.width}×{candidate.height}<br />{new Date(candidate.created_at).toLocaleString('zh-CN')}</p></details><div className="image-candidate-actions">
        <button className="primary" type="button" disabled={disabled} onClick={() => void candidateAction(candidate.id, 'use')}>用作封面</button>
        <a className="ghost" href={url(candidate.download_url)} download><Download size={14} />下载</a>
        <button className="ghost" type="button" aria-label="删除候选图片" disabled={disabled} onClick={() => void candidateAction(candidate.id, 'delete')}><Trash2 size={14} /></button>
      </div></div>
    </article>)}</div>}
    {preview && <CandidatePreview image={preview} onClose={() => setPreview(null)} />}
  </div>
}

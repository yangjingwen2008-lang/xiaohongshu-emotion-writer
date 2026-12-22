import { Select } from './Select'
import { useEffect, useState } from 'react'
import { Check, ScanText } from 'lucide-react'
import { request } from '../lib/api'
import { ApiKeyInput } from './ApiKeyInput'
import type { OcrMode, OcrProfile, OcrSetup } from '../types'

const endpointExamples = {
  windows: '', paddle: 'http://127.0.0.1:8080/ocr',
  openai: 'https://api.openai.com/v1', anthropic: 'https://api.anthropic.com/v1',
}

export function OcrSettingsPanel() {
  const [saved, setSaved] = useState<OcrSetup | null>(null)
  const [draft, setDraft] = useState<OcrProfile | null>(null)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  function show(setup: OcrSetup) {
    setSaved(setup); setDraft(setup); setKey(''); setError(setup.configuration_error || '')
  }
  function load() {
    return request<OcrSetup>('/setup/ocr').then(show).catch((e) => setError((e as Error).message))
  }
  useEffect(() => { void load() }, [])

  function select(mode: OcrMode) {
    const profile = saved?.mode === mode ? saved : saved?.profiles?.[mode]
    setDraft(profile || { mode, base_url: '', model: '', key_configured: false })
    setKey(''); setMessage(''); setError('')
  }
  async function apply(action: 'save' | 'test') {
    if (!draft || busy) return
    setBusy(action); setMessage(''); setError('')
    const body = JSON.stringify({ mode: draft.mode, base_url: draft.base_url, model: draft.model, api_key: key.trim() || null })
    try {
      if (action === 'save') {
        show(await request<OcrSetup>('/setup/ocr', { method: 'POST', body }))
        setMessage('识别配置已保存。')
      } else {
        const result = await request<{ text: string }>('/setup/ocr/test', { method: 'POST', body })
        setMessage('样图识别成功 · ' + result.text)
      }
    } catch (cause) { setError((cause as Error).message) }
    finally { setBusy('') }
  }
  const remembered = saved?.mode === draft?.mode ? saved : draft && saved?.profiles?.[draft.mode]
  const hasKey = remembered?.key_configured && remembered.base_url === draft?.base_url
  return <form className="setup-card ocr-settings" onSubmit={(event) => { event.preventDefault(); void apply('save') }}>
    <div className="panel-title"><h2>图片识别</h2></div>
    {error && <p role="alert" className="error-banner">{error}</p>}
    {draft ? <>
      <fieldset disabled={!!busy}>
        <label>识别工具<Select value={draft.mode} onChange={value => select(value as OcrMode)}
        options={[{ value: 'windows', label: 'Windows 本地 OCR' }, { value: 'paddle', label: 'PaddleOCR' }, { value: 'openai', label: 'OpenAI 兼容视觉模型' }, { value: 'anthropic', label: 'Anthropic / Claude 视觉模型' }]} /></label>
        {draft.mode !== 'windows' && <>
          <label>识别服务地址<input type="url" required maxLength={1000} value={draft.base_url} placeholder={endpointExamples[draft.mode]}
            onChange={(e) => { setDraft({ ...draft, base_url: e.target.value }); setKey(''); setMessage('') }} /></label>
          {draft.mode !== 'paddle' && <label>视觉模型名称<input required maxLength={200} value={draft.model}
            onChange={(e) => { setDraft({ ...draft, model: e.target.value }); setMessage('') }} /></label>}
          <label>识别 API 密钥<ApiKeyInput value={key}
            onChange={(value) => { setKey(value); setMessage(''); setError('') }} placeholder={hasKey ? '已配置 · 留空沿用' : '无鉴权的服务可留空'} /></label>
        </>}
      </fieldset>
      <div className="settings-actions">
        <button className="primary" disabled={!!busy}><Check size={16} />{busy === 'save' ? '正在保存…' : '保存识别配置'}</button>
        <button className="ghost" type="button" disabled={!!busy} onClick={(event) => {
          if (event.currentTarget.form?.reportValidity()) void apply('test')
        }}><ScanText size={16} />{busy === 'test' ? '正在识别样图…' : '测试图片识别'}</button>
      </div>
    </> : error ? <button type="button" className="ghost" onClick={() => void load()}>重新读取识别配置</button> : <p role="status">正在读取…</p>}
    {message && <p role="status" className="message">{message}</p>}
  </form>
}

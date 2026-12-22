import { Select } from './Select'
import { useState } from 'react'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import { ActionButton } from './ActionButton'
import { ApiKeyInput } from './ApiKeyInput'
import { request } from '../lib/api'
import type { SetupStatus } from '../types'

export function WritingConnection({ status, onSaved, onboarding = false }: {
  status: SetupStatus
  onSaved: (stillOpen: boolean) => void
  onboarding?: boolean
}) {
  const active = status.writing_provider ?? 'deepseek'
  const presets = status.writing_providers ?? [
    { id: 'deepseek', label: 'DeepSeek', model: status.deepseek_model, configured: status.deepseek_configured },
  ]
  const [provider, setProvider] = useState(active)
  const [key, setKey] = useState('')
  const [pending, setPending] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState<{ action: 'save' | 'test'; message: string } | null>(null)
  const preset = presets.find((item) => item.id === provider) ?? presets[0]

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || (!preset.configured && !key.trim())) return
    const form = event.currentTarget
    setPending('save'); setMessage(''); setError(null)
    try {
      await request('/setup/writing', { method: 'POST', body: JSON.stringify({ provider, api_key: key.trim() || null }) })
      setKey('')
      setMessage('写作服务已保存。')
      onSaved(form.isConnected)
    } catch (cause) { setError({ action: 'save', message: (cause as Error).message }) }
    finally { setPending('') }
  }

  async function test() {
    if (pending) return
    setPending('test'); setError(null); setMessage('')
    try {
      const result = await request<{ ok: boolean }>('/setup/test/writing', { method: 'POST' })
      if (!result.ok) throw new Error('服务已响应，但未通过连通性测试。')
      setMessage('连通性测试通过。')
    } catch (cause) { setError({ action: 'test', message: (cause as Error).message }) }
    finally { setPending('') }
  }

  return <form className="writing-connection" onSubmit={save} aria-busy={!!pending}>
    <label>写作服务<Select value={provider} disabled={!!pending} onChange={value => {
      setProvider(value); setKey(''); setError(null); setMessage('')
    }} options={presets.map(item => ({ value: item.id, label: `${item.label} · ${item.model}` }))} /></label>
    <label>API Key<ApiKeyInput
      disabled={!!pending} required={!preset.configured} value={key} onChange={(value) => { setKey(value); setMessage(''); setError(null) }}
      placeholder={preset.configured ? '已保存，留空沿用' : '粘贴所选服务的 API Key'} /></label>

    <div className="connection-actions">
      <ActionButton busy={pending === 'save'} busyLabel="正在保存…" success={message === '写作服务已保存。'} successLabel="已保存"
        failed={error?.action === 'save'} aria-describedby={error?.action === 'save' ? 'writing-error' : undefined}
        icon={<ArrowRight size={16} />} disabled={!!pending || (!preset.configured && !key.trim())}>
        {onboarding ? '保存并继续' : '保存写作服务'}
      </ActionButton>
      {!onboarding && <ActionButton type="button" className="ghost" busy={pending === 'test'} busyLabel="正在连接…"
        failed={error?.action === 'test'} aria-describedby={error?.action === 'test' ? 'writing-error' : undefined}
        success={message === '连通性测试通过。'} successLabel="连接正常" icon={<ShieldCheck size={16} />}
        disabled={!!pending || provider !== active || !preset.configured || !!key.trim()} onClick={() => void test()}>测试连接</ActionButton>}
    </div>
    {message && <p className="connection-success" role="status">{message}</p>}
    {error && <p id="writing-error" className="error-banner" role="alert">{error.message}</p>}
  </form>
}

import { Select } from '../components/Select'
import { useState } from 'react'
import { Check, LoaderCircle, Search, Palette, Plug, Image, ScanText, ArrowUpRight, BookOpen, Puzzle, Keyboard } from 'lucide-react'
import type { SetupStatus } from '../types'
import { request } from '../lib/api'
import { ApiKeyInput } from '../components/ApiKeyInput'
import { UserManual } from '../components/UserManual'
import { PluginSecurityPanel } from '../components/PluginSecurityPanel'
import { ImageSettingsPanel } from '../components/ImageSettingsPanel'
import { OcrSettingsPanel } from '../components/OcrSettingsPanel'
import { WritingConnection } from '../components/WritingConnection'
import { ReadingPreferences } from '../components/ReadingPreferences'
import { usePreferences } from '../lib/preferences'

const groups = [['connection', '模型与连接', Plug], ['appearance', '阅读与外观', Palette], ['image', '图像生成', Image], ['ocr', '图片识别', ScanText], ['plugins', '高级插件设置', Puzzle], ['shortcuts', '快捷键与引导', Keyboard], ['manual', '使用说明书', BookOpen]] as const

export function SetupPage({ status, onSaved, focusImageSettings = false, onReplay, onResetOpening, onBoundary }: { status: SetupStatus | null; onSaved: () => void; focusImageSettings?: boolean; onReplay?: () => void; onResetOpening?: () => void; onBoundary?: () => void }) {
  const [group, setGroup] = useState(focusImageSettings ? 'image' : 'connection')
  const [visited, setVisited] = useState<string[]>([focusImageSettings ? 'image' : 'connection'])
  const [prefs, setPrefs] = usePreferences()
  function selectGroup(id: string) { setGroup(id); setVisited((old) => old.includes(id) ? old : [...old, id]) }

  return (
    <main className="page setup-page">
      <h1>设置</h1>
      <div className="settings-layout">
      <div className="settings-index"><nav className="settings-nav" role="tablist" aria-label="设置分组" aria-orientation="vertical">{groups.map(([id, label, Icon], index) => <button key={id} id={`settings-tab-${id}`} role="tab" aria-selected={group === id} aria-controls={`settings-panel-${id}`} tabIndex={group === id ? 0 : -1} onClick={() => selectGroup(id)} onKeyDown={(event) => {
        let next = index
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % groups.length
        else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index + groups.length - 1) % groups.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = groups.length - 1
        else return
        event.preventDefault(); selectGroup(groups[next][0]); document.getElementById(`settings-tab-${groups[next][0]}`)?.focus()
      }}><Icon size={17} /><span>{label}</span></button>)}</nav>{onBoundary && <button className="settings-boundary-link" onClick={onBoundary}>风格训练与写作边界<ArrowUpRight size={15} /></button>}</div>
      <div className="settings-content">
      <div role="tabpanel" id="settings-panel-connection" aria-labelledby="settings-tab-connection" hidden={group !== 'connection'}>
      {visited.includes('connection') && <>
      <section id="provider-settings" className="setup-card">
        <div className="panel-title"><h2>模型与连接</h2></div>
        {status && <WritingConnection status={status} onSaved={onSaved} />}
      </section>
      <AdvancedConnection status={status} onSaved={onSaved} />
      </>}
      </div>
      <div role="tabpanel" id="settings-panel-appearance" aria-labelledby="settings-tab-appearance" hidden={group !== 'appearance'}>
        {visited.includes('appearance') && <section className="setup-card"><h2>阅读排版</h2><ReadingPreferences /><label>界面动态效果<Select value={prefs.motion} onChange={value => setPrefs((p) => ({ ...p, motion: value === 'reduce' ? 'reduce' : 'system' }))}
        options={[{ value: 'system', label: '跟随系统' }, { value: 'reduce', label: '减少动态效果' }]} /></label></section>}
      </div>
      <div role="tabpanel" id="settings-panel-image" aria-labelledby="settings-tab-image" hidden={group !== 'image'}>{visited.includes('image') && <ImageSettingsPanel />}</div>
      <div role="tabpanel" id="settings-panel-manual" aria-labelledby="settings-tab-manual" hidden={group !== 'manual'}>{visited.includes('manual') && <UserManual />}</div>
      <div role="tabpanel" id="settings-panel-ocr" aria-labelledby="settings-tab-ocr" hidden={group !== 'ocr'}>{visited.includes('ocr') && <OcrSettingsPanel />}</div>
      <div role="tabpanel" id="settings-panel-plugins" aria-labelledby="settings-tab-plugins" hidden={group !== 'plugins'}>{visited.includes('plugins') && <PluginSecurityPanel />}</div>
      <div role="tabpanel" id="settings-panel-shortcuts" aria-labelledby="settings-tab-shortcuts" hidden={group !== 'shortcuts'}>
        <section className="setup-card"><h2>快捷键</h2><dl className="shortcut-list"><div><dt>搜索与跳转</dt><dd><kbd>Ctrl / ⌘ K</kbd></dd></div><div><dt>展开 / 收起侧栏</dt><dd><kbd>Ctrl / ⌘ Shift P</kbd></dd></div><div><dt>保存文章新版本</dt><dd><kbd>Ctrl / ⌘ S</kbd></dd></div><div><dt>退出专注 / 关闭搜索</dt><dd><kbd>Esc</kbd></dd></div></dl>
        <label>启动动画<Select value={prefs.opening} onChange={value => setPrefs((p) => ({ ...p, opening: value as typeof p.opening }))}
        options={[{ value: 'first', label: '首次打开时播放' }, { value: 'always', label: '每次打开时播放' }, { value: 'never', label: '不自动播放' }]} /></label><div className="settings-actions"><button className="ghost" onClick={onReplay} disabled={!onReplay}>重播欢迎动画</button><button className="ghost" onClick={onResetOpening} disabled={!onResetOpening}>重新查看首次引导</button></div></section>
      </div>
      </div></div>
    </main>
  )
}

function AdvancedConnection({ status, onSaved }: { status: SetupStatus | null; onSaved: () => void }) {
  const [model, setModel] = useState<string | null>(null)
  const [tavily, setTavily] = useState('')
  const [pending, setPending] = useState<'save' | 'test' | null>(null)
  const [message, setMessage] = useState('')
  const [testMessage, setTestMessage] = useState('')
  const modelName = model ?? (status?.deepseek_model || 'deepseek-v4-flash')
  const canTest = !!status?.tavily_configured && !pending && !tavily.trim()

  async function testTavily() {
    if (!canTest) return
    setPending('test'); setTestMessage('')
    try {
      const result = await request<{ ok: boolean }>('/setup/test/tavily', { method: 'POST' })
      if (!result.ok) throw new Error('服务已响应，但连通性验证未通过，请检查模型配置。')
      setTestMessage('连通性测试通过')
    } catch (error) { setTestMessage((error as Error).message) }
    finally { setPending(null) }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (pending || !modelName.trim()) return
    setPending('save'); setMessage(''); setTestMessage('')
    try {
      await request('/setup', {
        method: 'POST',
        body: JSON.stringify({ tavily_api_key: tavily.trim() || null, deepseek_model: modelName.trim() }),
      })
      setModel(modelName.trim()); setTavily(''); setMessage('配置已安全保存。')
      onSaved()
    } catch (error) { setMessage((error as Error).message) }
    finally { setPending(null) }
  }

  return <details className="setup-card connection-advanced"><summary>检索服务与 DeepSeek 高级设置</summary>
    <form onSubmit={save}>
      <label>Tavily API Key<ApiKeyInput value={tavily} disabled={!!pending}
        onChange={(value) => { setTavily(value); setMessage(''); setTestMessage('') }}
        placeholder={status?.tavily_configured ? '已配置 · 留空不修改' : '本地输入'} /></label>
      <label>全局 DeepSeek 模型<input value={modelName} disabled={!!pending} onChange={(e) => { setModel(e.target.value); setMessage('') }} /></label>
      <button className="primary" disabled={!!pending || !modelName.trim()}>{pending === 'save' ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />}保存配置</button>
      {message && <p className="message" role="status">{message}</p>}
      <div className="provider-tests">
        <button type="button" className="ghost" disabled={!canTest} onClick={testTavily}>{pending === 'test' ? <LoaderCircle className="spin" size={15} /> : <Search size={15} />}测试 Tavily</button>
      </div>
      {testMessage && <p role="status">Tavily：{testMessage}</p>}
    </form>
  </details>
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, Check, FileUp, LoaderCircle, Pencil, Plus, RotateCcw, Save, Sparkles } from 'lucide-react'
import type { StyleProposal, StyleProfile, DiffMemoryCandidate } from '../types'
import { useArchive } from '../lib/archive'
import { EditorialConstitutionPanel } from '../components/EditorialConstitutionPanel'
import { RuleDiff } from '../components/RuleDiff'

const sections = [['profile', '档案规则'], ['training', '文章训练'], ['boundary', '写作边界'], ['patterns', '修改规律'], ['history', '版本历史']]

function styleRuleGroups(rules: StyleProfile['rules'] = {}): Record<string, string[]> {
  const training = rules.confirmed_training || []
  const phrases = (key: 'preferred_patterns' | 'avoid_patterns' | 'imagery_tendencies' | 'rhythm_summary' | 'ending_summary') =>
    Array.from(new Set(training.flatMap((sample) => sample[key] || []).filter(Boolean)))
  return {
    '核心规则': rules.core_rules || [],
    '偏好表达': rules.manual_preferences || [],
    '明确避开': rules.manual_avoid_patterns || [],
    '训练偏好': phrases('preferred_patterns'),
    '训练避开项': phrases('avoid_patterns'),
    '意象偏好': phrases('imagery_tendencies'),
    '叙述节奏': phrases('rhythm_summary'),
    '结尾写法': phrases('ending_summary'),
    '已确认的修改规律': (rules.confirmed_diff_memory || []).map((item) => item.rule_text),
  }
}

export function StyleTrainingPage({ section, onSection, archiveName, onRename, onCreate }: {
  section: string; onSection: (id: string) => void; archiveName?: string; onRename: () => void; onCreate: () => void
}) {
  const { request, uploadRequest } = useArchive()
  const fileInput = useRef<HTMLInputElement>(null)
  const importController = useRef<AbortController | null>(null)
  const [importStatus, setImportStatus] = useState('')
  const [importErrors, setImportErrors] = useState<string[]>([])
  const [visitedBoundary, setVisitedBoundary] = useState(section === 'boundary')
  const [article, setArticle] = useState('')
  const [sourceType, setSourceType] = useState('我认可的参考文章')
  const [proposals, setProposals] = useState<StyleProposal[]>([])
  const [profile, setProfile] = useState<StyleProfile | null>(null)
  const [profileVersions, setProfileVersions] = useState<StyleProfile[]>([])
  const [diffCandidates, setDiffCandidates] = useState<DiffMemoryCandidate[]>([])
  const [editingProfile, setEditingProfile] = useState(false)
  const [coreRules, setCoreRules] = useState('')
  const [manualPreferences, setManualPreferences] = useState('')
  const [manualAvoid, setManualAvoid] = useState('')
  const [profileConfirmed, setProfileConfirmed] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const loadStyle = useCallback(async () => {
    setError('')
    const [nextProposals, nextProfile, nextVersions, nextDiffCandidates] = await Promise.all([
      request<StyleProposal[]>('/style-training/proposals'),
      request<StyleProfile>('/style-training/profile'),
      request<StyleProfile[]>('/style-training/profile/versions'),
      request<DiffMemoryCandidate[]>('/style-training/diff-candidates'),
    ])
    setProposals(nextProposals); setProfile(nextProfile); setProfileVersions(nextVersions); setDiffCandidates(nextDiffCandidates)
    setCoreRules((nextProfile.rules.core_rules || []).join('\n'))
    setManualPreferences((nextProfile.rules.manual_preferences || []).join('\n'))
    setManualAvoid((nextProfile.rules.manual_avoid_patterns || []).join('\n'))
  }, [request])
  useEffect(() => { void Promise.resolve().then(loadStyle).catch((e) => setError((e as Error).message)) }, [loadStyle])
  useEffect(() => () => importController.current?.abort(), [])

  async function importFiles(files: File[]) {
    if (!files.length || busy || importController.current) return
    const controller = new AbortController()
    importController.current = controller
    let imported = 0
    setBusy('import'); setError(''); setImportErrors([])
    try {
      for (const file of files) {
        setImportStatus('正在解析 ' + file.name)
        try {
          if (file.size > 15 * 1024 * 1024) throw new Error('单个文件不能超过 15 MB。')
          const body = new FormData()
          body.append('file', file)
          const result = await uploadRequest<{ text: string }>('/style-training/import', body, controller.signal)
          if (controller.signal.aborted) return
          setArticle((previous) => previous.trim() ? previous.trimEnd() + '\n\n' + result.text : result.text)
          imported++
        } catch (cause) {
          if (controller.signal.aborted) return
          setImportErrors((old) => [...old, file.name + '：' + (cause as Error).message])
        }
      }
      setImportStatus(imported ? '已导入 ' + imported + ' 个文件' : '')
    } finally {
      importController.current = null
      if (!controller.signal.aborted) setBusy('')
    }
  }

  async function analyze(event: React.FormEvent) {
    event.preventDefault(); setBusy('analyze'); setError('')
    try {
      await request('/style-training/analyze', { method: 'POST', body: JSON.stringify({ article, source_type: sourceType }) })
      setArticle(''); setImportStatus(''); setImportErrors([])
      await loadStyle()
    } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  async function decide(id: string, choice: 'confirm' | 'reject') {
    setBusy(choice); setError('')
    try { await request(`/style-training/proposals/${id}/${choice}`, { method: 'POST' }); await loadStyle() }
    catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const lines = (value: string) => value.split('\n').map((item) => item.trim()).filter(Boolean)
  async function saveProfile(event: React.FormEvent) {
    event.preventDefault(); setBusy('profile'); setError('')
    try {
      await request('/style-training/profile', {
        method: 'POST',
        body: JSON.stringify({
          core_rules: lines(coreRules),
          manual_preferences: lines(manualPreferences),
          manual_avoid_patterns: lines(manualAvoid),
          confirm: profileConfirmed,
        }),
      })
      setEditingProfile(false); setProfileConfirmed(false); await loadStyle()
    } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  async function rollback(version: number) {
    if (!window.confirm(`确认把风格档案回滚到 V${version}？系统会创建一个新的回滚版本，不会删除历史。`)) return
    setBusy(`rollback-${version}`); setError('')
    try {
      await request(`/style-training/profile/rollback/${version}`, { method: 'POST', body: JSON.stringify({ confirm: true }) })
      await loadStyle()
    } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  async function decideDiff(id: string, choice: 'confirm' | 'reject') {
    setBusy(`diff-${choice}-${id}`); setError('')
    try {
      await request(`/style-training/diff-candidates/${id}/${choice}`, { method: 'POST', body: JSON.stringify({ confirm: true }) })
      await loadStyle()
    } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const pending = proposals.find((item) => item.status === 'pending')
  const articleLength = Array.from(article).length
  const pendingDiff = diffCandidates.filter((item) => item.status === 'pending')
  const groups = styleRuleGroups(profile?.rules)
  const voiceDetails = ['意象偏好', '叙述节奏', '结尾写法']
  return (
    <main className="page style-page">
      <header className="style-head"><h1>风格训练</h1><button className="primary" onClick={onCreate}><Plus size={16} />新建风格档案</button></header>
      {error && <div className="error-banner" role="alert">{error}{!profile && <button className="ghost" onClick={() => loadStyle().catch((e) => setError((e as Error).message))}>重新读取风格档案</button>}</div>}
      <nav className="style-sections" aria-label="风格管理分组">{sections.map(([id, name]) => <button key={id} aria-pressed={id === section} onClick={() => { if (id === 'boundary') setVisitedBoundary(true); onSection(id) }}>{name}</button>)}</nav>
      <div hidden={section !== 'boundary'}>{(visitedBoundary || section === 'boundary') && <EditorialConstitutionPanel />}</div>
      <section hidden={section !== 'profile'} id="style-profile" className="profile-manager">
        <div className="panel-title"><h2>{archiveName || '当前风格档案'}</h2><button className="ghost" onClick={onRename}><Pencil size={15} />重命名</button></div>
        {!editingProfile ? <>
          <div className="profile-columns">
            {Object.entries(groups).filter(([name, rules]) => rules.length && !voiceDetails.includes(name)).map(([name, rules]) => <div key={name}><h3>{name}</h3>{rules.map((rule) => <p key={rule}>{rule}</p>)}</div>)}
          </div>
          {voiceDetails.some((name) => groups[name].length) && <details className="source-details"><summary>意象、节奏与结尾</summary>
            <div className="profile-columns">{voiceDetails.filter((name) => groups[name].length).map((name) => <div key={name}><h3>{name}</h3>{groups[name].map((rule) => <p key={rule}>{rule}</p>)}</div>)}</div>
          </details>}
          <div className="profile-actions"><span>V{profile?.version ?? 0} · 已训练 {profile?.rules.confirmed_training?.length || 0} 次</span><button className="ghost" disabled={!profile} onClick={() => { setCoreRules((profile?.rules.core_rules || []).join('\n')); setManualPreferences((profile?.rules.manual_preferences || []).join('\n')); setManualAvoid((profile?.rules.manual_avoid_patterns || []).join('\n')); setProfileConfirmed(false); setEditingProfile(true) }}>编辑风格档案</button></div>
        </> : <form className="profile-editor" onSubmit={saveProfile}>
          <label>核心规则（每行一条）<textarea required value={coreRules} onChange={(e) => setCoreRules(e.target.value)} /></label>
          <label>偏好表达（每行一条）<textarea value={manualPreferences} onChange={(e) => setManualPreferences(e.target.value)} /></label>
          <label>明确避开（每行一条）<textarea value={manualAvoid} onChange={(e) => setManualAvoid(e.target.value)} /></label>
          <label className="confirm-line"><input type="checkbox" checked={profileConfirmed} onChange={(e) => setProfileConfirmed(e.target.checked)} />确认保存本次修改</label>
          <div className="proposal-actions"><button type="button" className="ghost" onClick={() => setEditingProfile(false)}>取消</button><button className="primary" disabled={!profileConfirmed || !lines(coreRules).length || !!busy}>{busy === 'profile' ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}确认并保存新版本</button></div>
        </form>}
      </section>
      {!pending && <form hidden={section !== 'training'} id="style-learning" className="training-form" onSubmit={analyze}>
        <label>来源类型<input value={sourceType} onChange={(e) => setSourceType(e.target.value)} /></label>
        <div className="article-input-bar"><label htmlFor="training-article">参考文章</label>
          <input hidden ref={fileInput} type="file" multiple aria-label="选择文章文件" accept=".doc,.docx,.txt,.md,.pdf,.png,.jpg,.jpeg,.jepg" onChange={(event) => {
            const files = Array.from(event.target.files || [])
            event.target.value = ''
            void importFiles(files)
          }} />
          <button type="button" className="ghost" disabled={!!busy} onClick={() => fileInput.current?.click()}>
            {busy === 'import' ? <LoaderCircle className="spin" size={16} /> : <FileUp size={16} />}导入文件
          </button>
        </div>
        <textarea id="training-article" required minLength={200} value={article} onChange={(e) => setArticle(e.target.value)} placeholder="在这里粘贴一篇你认可的文章，至少 200 字……" />
        {importStatus && <p className="article-import-status" role="status">{importStatus}</p>}
        {importErrors.length > 0 && <div className="error-banner" role="alert">{importErrors.map((message, index) => <p key={index}>{message}</p>)}</div>}
        {articleLength > 20000 && <p className="error-banner" role="alert">已保留全文。请选择要训练的段落，把正文缩至 20,000 字以内。</p>}
        <div className="training-actions"><small>{articleLength} / 20000 字</small><button className="primary" disabled={Array.from(article.trim()).length < 200 || articleLength > 20000 || !!busy}>{busy === 'analyze' ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />}提取风格特征</button></div>
      </form>}
      {pending && <section hidden={section !== 'training'} className="proposal-card"><div className="proposal-top"><h2>待确认的风格提案</h2></div><div className="features-grid">{pending.analysis.features.map((feature) => <article key={feature.dimension}><span>{feature.dimension}</span><p>{feature.observation}</p><strong>{feature.preference}</strong><details className="source-details"><summary>模仿风险</summary><p>{feature.imitation_risk}</p></details></article>)}</div><div className="test-text"><div className="section-kicker">原创测试短文</div><p>{pending.analysis.test_text}</p></div><div className="proposal-actions"><button className="ghost" disabled={!!busy} onClick={() => decide(pending.id, 'reject')}>拒绝并丢弃</button><button className="primary" disabled={!!busy} onClick={() => decide(pending.id, 'confirm')}>{busy === 'confirm' ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}确认并加入风格档案</button></div></section>}
      <section hidden={section !== 'patterns'} id="style-candidates" className="diff-memory-panel">
        <div className="panel-title"><span>人工修改差异记忆</span><small>{pendingDiff.length} 条待确认</small></div>
        {pendingDiff.length ? pendingDiff.map((item) => <article className="diff-candidate" key={item.id}><header><h3>{item.rule_text}</h3></header><details className="source-details"><summary>修改证据</summary><p>出现在 {item.occurrence_count} 篇稿件中</p><div className="diff-evidence">{item.evidence.slice(0, 3).map((evidence) => <div key={evidence.content_id}><b>{evidence.content_title}</b><p><span>AI 稿</span>{evidence.before_excerpt}</p><p><span>人工稿</span>{evidence.after_excerpt}</p></div>)}</div></details><div className="proposal-actions"><button className="ghost" disabled={!!busy} onClick={() => decideDiff(item.id, 'reject')}>拒绝这条规律</button><button className="primary" disabled={!!busy} onClick={() => decideDiff(item.id, 'confirm')}>{busy === `diff-confirm-${item.id}` ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}确认并写入风格档案</button></div></article>) : <div className="empty-note"><BookOpen size={22} /><p>暂无待确认规律</p></div>}
        {diffCandidates.some((item) => item.status !== 'pending') && <div className="diff-history"><h3>已处理候选</h3>{diffCandidates.filter((item) => item.status !== 'pending').map((item) => <p key={item.id}><span className={`history-status ${item.status}`}>{item.status === 'confirmed' ? '已确认' : '已拒绝'}</span><strong>{item.rule_text}</strong></p>)}</div>}
      </section>
      <section hidden={section !== 'training'} className="training-history">
        <div className="panel-title"><h2>训练记录</h2></div>
        {proposals.length ? proposals.map((item) => <article className="history-row" key={item.id}>
          <span className={`history-status ${item.status}`}>{item.status === 'confirmed' ? '已确认' : item.status === 'rejected' ? '已拒绝' : '待确认'}</span>
          <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('zh-CN')}</time>
          <details className="source-details record-details"><summary>训练详情</summary><p>{item.source_type} · {item.source_char_count} 字</p></details>
        </article>) : <div className="empty-note"><BookOpen size={22} /><p>暂无训练记录</p></div>}
      </section>
      <section hidden={section !== 'history'} id="style-history" className="profile-history">
        <div className="panel-title"><h2>风格档案版本</h2></div>
        {profileVersions.length ? profileVersions.map((item) => <article className="profile-version-row" key={item.id}>
          <span>V{item.version}</span>
          <strong>{item.change_type === 'training' ? '文章训练确认' : item.change_type === 'manual_edit' ? '人工编辑' : item.change_type === 'diff_memory' ? '修改差异确认' : item.change_type === 'language_repair' ? '中文反馈修复' : '回滚恢复'}</strong>
          <details className="source-details record-details"><summary>版本详情</summary>
            {item.created_at && <p><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('zh-CN')}</time></p>}
            {item.source_version != null && <p>来源 V{item.source_version}</p>}
            {item.version !== profile?.version && <RuleDiff current={groups} previous={styleRuleGroups(item.rules)} />}
          </details>
          {item.version !== profile?.version && <button className="ghost" disabled={!!busy} onClick={() => rollback(item.version)}>{busy === `rollback-${item.version}` ? <LoaderCircle className="spin" size={14} /> : <RotateCcw size={14} />}回滚到此版本</button>}
        </article>) : <div className="empty-note"><BookOpen size={22} /><p>暂无历史版本</p></div>}
      </section>
    </main>
  )
}

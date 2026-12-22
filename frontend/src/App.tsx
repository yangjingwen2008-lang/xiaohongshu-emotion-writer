import { Select } from './components/Select'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { ChevronDown, Layers, LoaderCircle, Menu, RotateCcw, PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react'
import type { Content, SetupStatus, StyleArchive } from './types'
import { request as globalRequest } from './lib/api'
import { ArchiveContext, defaultArchive, lastArchive, rememberArchive, useArchive } from './lib/archive'
import { ArchiveDialog } from './components/ArchiveDialog'
import { MobileMenu, Sidebar } from './components/Sidebar'
import { pageTitles } from './lib/navigation'
import { PageBoundary } from './components/PageBoundary'
import { Dashboard } from './pages/Dashboard'
import { Opening } from './components/Opening'
import { OpeningPreview, WelcomeScene } from './components/WelcomeScene'
import { QuickOpen } from './components/QuickOpen'
import { LeaveEditorDialog } from './components/LeaveEditorDialog'
import { booleanValue, stringValue, usePreferences, useStoredState } from './lib/preferences'
import { useReducedMotion } from './lib/motion'
import './editorial.css'
import './motion.css'
import './notebook.css'
import './controls.css'

const SetupPage = lazy(() => import('./pages/SetupPage').then((m) => ({ default: m.SetupPage })))
const Composer = lazy(() => import('./pages/Composer').then((m) => ({ default: m.Composer })))
const ContentLibrary = lazy(() => import('./pages/ContentLibrary').then((m) => ({ default: m.ContentLibrary })))
const StyleTrainingPage = lazy(() => import('./pages/StyleTrainingPage').then((m) => ({ default: m.StyleTrainingPage })))
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })))
const openingKey = 'chaoshi-yuji.opening.v1'
type LaunchPhase = 'first-opening' | 'return-opening' | 'welcome' | 'guide' | 'desk' | 'preview'

function hasSeenOpening() {
  try { return localStorage.getItem(openingKey) === 'seen' }
  catch { return false }
}

export default function App() {
  const [desk, setDesk] = useState(() => ({ id: lastArchive(), page: 'home' }))
  const [prefs] = usePreferences()
  const reducedMotion = useReducedMotion(prefs.motion)
  const [phase, setPhase] = useState<LaunchPhase>(() => {
    const seen = hasSeenOpening()
    if (!reducedMotion && (prefs.opening === 'always' || (prefs.opening === 'first' && !seen))) {
      return seen ? 'return-opening' : 'first-opening'
    }
    return seen ? 'desk' : 'welcome'
  })
  const [styleSection, setStyleSection] = useState('profile')
  const switchDesk = useCallback((id: string, page: string) => {
    rememberArchive(id)
    setDesk({ id, page: page === 'composer' ? 'home' : page })
    window.scrollTo?.({ top: 0 })
  }, [])
  return <ArchiveContext.Provider value={desk.id}>
    <Workspace key={desk.id} initialPage={desk.page} phase={phase} setPhase={setPhase} reducedMotion={reducedMotion}
      switchDesk={switchDesk} styleSection={styleSection} setStyleSection={setStyleSection} />
  </ArchiveContext.Provider>
}

function Workspace({ initialPage, phase, setPhase, reducedMotion, switchDesk, styleSection, setStyleSection }: {
  initialPage: string
  phase: LaunchPhase
  setPhase: Dispatch<SetStateAction<LaunchPhase>>
  reducedMotion: boolean
  switchDesk: (id: string, page: string) => void
  styleSection: string
  setStyleSection: (section: string) => void
}) {
  const { id: archiveId, request, storageKey } = useArchive()
  const [archiveDialog, setArchiveDialog] = useState<'create' | 'rename' | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useStoredState('chaoshi-yuji.sidebar.v1', false, booleanValue)
  const [, setLastContent] = useStoredState(storageKey('chaoshi-yuji.last-content.v1'), '', stringValue)
  const [quickOpen, setQuickOpen] = useState(false)
  const [page, setPage] = useState(initialPage)
  const [pagePending, switchPage] = useTransition()
  const [startWriting, setStartWriting] = useState(false)
  const [focusImageSettings, setFocusImageSettings] = useState(false)
  const [status, setStatus] = useState<SetupStatus | null>(null)
  const [archives, setArchives] = useState<StyleArchive[]>([defaultArchive])
  const [contents, setContents] = useState<Content[]>([])
  const [selected, setSelected] = useState<Content | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [opening, setOpening] = useState(false)
  const focusDesk = useRef(false)
  const editorDirty = useRef(false)
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null)
  const onDirtyChange = useCallback((dirty: boolean) => { editorDirty.current = dirty }, [])
  const navigation = useRef(0)
  const refreshVersion = useRef(0)
  const selectedId = useRef<string | null>(null)
  const loadVersion = useRef(0)

  const load = useCallback(async () => {
    const current = ++loadVersion.current
    setError('')
    try {
      const [nextStatus, catalog] = await Promise.all([
        globalRequest<SetupStatus>('/setup/status'), globalRequest<StyleArchive[]>('/style-archives'),
      ])
      if (current !== loadVersion.current) return
      setArchives(catalog.length ? catalog : [defaultArchive])
      if (archiveId !== defaultArchive.id && !catalog.some((item) => item.id === archiveId)) {
        switchDesk(defaultArchive.id, 'home')
        return
      }
      setStatus(nextStatus)
      const nextContents = await request<Content[]>('/contents')
      if (current !== loadVersion.current) return
      setContents(nextContents)
    } catch (cause) { if (current === loadVersion.current) setError((cause as Error).message) }
    finally { if (current === loadVersion.current) setLoading(false) }
  }, [archiveId, request, switchDesk])
  useEffect(() => {
    let mounted = true
    void Promise.resolve().then(() => { if (mounted) void load() })
    return () => {
      mounted = false
      loadVersion.current += 1
      navigation.current += 1
      selectedId.current = null
    }
  }, [load])
  useLayoutEffect(() => {
    document.documentElement.dataset.motion = reducedMotion ? 'reduce' : 'system'
    return () => { delete document.documentElement.dataset.motion }
  }, [reducedMotion])
  const finishAnimation = useCallback(() => {
    setPhase(current => {
      if (current === 'first-opening') return 'welcome'
      if (current === 'return-opening' || current === 'preview') return 'desk'
      return current
    })
  }, [setPhase])
  useLayoutEffect(() => {
    if (reducedMotion && (phase === 'first-opening' || phase === 'return-opening')) finishAnimation()
    if (phase === 'desk' && !loading && focusDesk.current) {
      focusDesk.current = false
      const destination = document.getElementById('desk-title') ?? document.getElementById('workspace-content')
      destination?.focus({ preventScroll: true })
    }
  }, [phase, reducedMotion, finishAnimation, loading])
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (phase !== 'desk' || event.isComposing || event.repeat) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setQuickOpen(true)
      }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'p') { event.preventDefault(); setCollapsed((v) => !v) }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [phase, setCollapsed])

  function finishOpening() {
    try { localStorage.setItem(openingKey, 'seen') } catch { /* Storage may be disabled. */ }
    focusDesk.current = true
    setPage('home')
    setStartWriting(false)
    setPhase('desk')
    window.scrollTo({ top: 0 })
  }

  function afterEditorCheck(next: () => void | Promise<void>) {
    if (editorDirty.current) setPendingNavigation(() => next)
    else return next()
  }

  function navigate(next: string) {
    setMenuOpen(false)
    afterEditorCheck(() => performNavigate(next))
  }

  function selectArchive(id: string) {
    afterEditorCheck(() => id === 'new' ? setArchiveDialog('create') : switchDesk(id, page))
  }

  function archiveSaved(item: StyleArchive) {
    setArchiveDialog(null)
    if (item.id !== archiveId) switchDesk(item.id, page)
    else void load()
  }
  function performNavigate(next: string) {
    editorDirty.current = false
    navigation.current += 1
    selectedId.current = null
    setOpening(false)
    setFocusImageSettings(false)
    setError('')
    switchPage(() => {
      setSelected(null)
      setStartWriting(next === 'create')
      setPage(next === 'create' ? 'home' : next)
    })
    window.scrollTo?.({ top: 0 })
  }

  function openContent(id: string) {
    return afterEditorCheck(() => readContent(id))
  }

  async function readContent(id: string) {
    const current = ++navigation.current
    selectedId.current = id
    setOpening(true)
    setError('')
    try {
      const detail = await request<Content>(`/contents/${id}`)
      if (current !== navigation.current) return
      setLastContent(id)
      switchPage(() => {
        setSelected(detail)
        setPage('composer')
      })
      window.scrollTo?.({ top: 0 })
    } catch (cause) {
      if (current === navigation.current) {
        // A failed quick-open leaves the previous editor mounted and refreshable.
        selectedId.current = selected?.id ?? null
        setError((cause as Error).message)
      }
    } finally { if (current === navigation.current) setOpening(false) }
  }

  function openCreated(content: Content) {
    setContents((current) => [content, ...current.filter((item) => item.id !== content.id)])
    return openContent(content.id)
  }

  async function openBranch(created: Content, generationError?: string) {
    if (!selected || selectedId.current !== selected.id) return
    await openCreated(created)
    if (selectedId.current !== created.id) return
    await load()
    if (generationError && selectedId.current === created.id) setError(generationError)
  }

  async function refreshSelected() {
    if (!selected || selectedId.current !== selected.id) return
    // Saves and cover changes may refresh the same editor in parallel.
    const current = navigation.current
    const refresh = ++refreshVersion.current
    const detail = await request<Content>(`/contents/${selected.id}`)
    if (current !== navigation.current || refresh !== refreshVersion.current || selectedId.current !== selected.id) return
    setSelected(detail)
    await load()
  }

  const loadingView = <main className="page loading-page" role="status"><LoaderCircle className="spin" size={22} /><p>正在打开工作台……</p></main>
  const currentArchive = archives.find((item) => item.id === archiveId)
  if (phase === 'first-opening' || phase === 'return-opening' || phase === 'welcome') {
    return <WelcomeScene playing={phase !== 'welcome'} onEnd={finishAnimation}
      welcome={phase === 'return-opening' ? undefined : { onStart: () => setPhase('guide'), onSkip: finishOpening }} />
  }
  if (phase === 'guide') return <Opening status={status} error={error} onReload={load}
    onBack={() => setPhase('welcome')} onDone={finishOpening} />
  return (
    <div className={`app-shell${collapsed ? ' sidebar-collapsed' : ''}`}>
      <a className="skip-link" href="#workspace-content">跳到主要内容</a>
      <Sidebar page={page} setPage={navigate} collapsed={collapsed} />
      {menuOpen && <MobileMenu page={page} setPage={navigate} onDismiss={() => setMenuOpen(false)} />}
      <div className="workspace" aria-busy={loading || opening || pagePending}>
        <header className="workspace-bar">
          <button className="icon-button mobile-menu-toggle" aria-label="打开导航" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={20} /></button>
          <button className="icon-button sidebar-toggle" aria-label={collapsed ? '展开侧栏' : '收起侧栏'} aria-expanded={!collapsed} title="切换侧栏 · Ctrl+Shift+P" onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button>
          <span className="current-section">{pageTitles[page]}</span>
          <div className="bar-actions">
            {currentArchive && <label className="archive-picker"><Layers size={16} />
              <span aria-hidden="true">{currentArchive.name}</span>
              <Select aria-label="切换风格档案" title={currentArchive.name} value={archiveId} onChange={selectArchive}
                options={[...archives.map(item => ({ value: item.id, label: item.name })), { value: 'new', label: '＋ 新建风格档案' }]} /><ChevronDown size={14} /></label>}
            <button className="quick-trigger" aria-label="搜索与跳转" onClick={() => setQuickOpen(true)}><Search size={16} /><span>搜索与跳转</span><kbd>Ctrl K</kbd></button>
          </div>
        </header>
        {error && <div className="error-banner app-feedback" role="alert"><span>{error}</span><button className="ghost" onClick={() => void load()}><RotateCcw size={15} />重新连接</button></div>}
        <Suspense fallback={loadingView}>
          <PageBoundary key={page}>
            <div className="page-arrival" id="workspace-content" tabIndex={-1} inert={pagePending}>
            {loading ? loadingView : !status ? <main className="page"><h1>暂时无法连接工作台</h1><p>请确认启动脚本已运行，然后点击上方“重新连接”。</p></main>
              : page === 'settings' ? <SetupPage status={status} onSaved={load} focusImageSettings={focusImageSettings} onBoundary={() => { setStyleSection('boundary'); navigate('style') }} onReplay={() => setPhase('preview')} onResetOpening={() => setPhase('welcome')} />
              : page === 'composer' && selected ? <Composer onDirtyChange={onDirtyChange} key={selected.id} content={selected} refresh={refreshSelected} onBranch={openBranch} goHome={() => navigate('home')} goSettings={() => { navigate('settings'); setFocusImageSettings(true) }} writingConfigured={status.writing_configured ?? status.deepseek_configured} goWritingSettings={() => navigate('settings')} />
              : page === 'drafts' ? <ContentLibrary contents={contents} onOpen={openContent} goHome={() => navigate('create')} />
              : page === 'style' ? <StyleTrainingPage section={styleSection} onSection={setStyleSection} archiveName={currentArchive?.name} onRename={() => setArchiveDialog('rename')} onCreate={() => selectArchive('new')} />
              : page === 'analytics' ? <AnalyticsPage />
              : <Dashboard startWriting={startWriting} reducedMotion={reducedMotion} contents={contents} status={status} onCreated={openCreated} onOpen={openContent} onAnalytics={() => navigate('analytics')} onSettings={() => navigate('settings')} />}
            </div>
          </PageBoundary>
        </Suspense>
      </div>
      {opening && <div className="app-feedback" role="status"><LoaderCircle className="spin" size={16} />正在读取文章……</div>}
      {quickOpen && <QuickOpen contents={contents} onClose={() => setQuickOpen(false)} onOpen={(id) => void openContent(id)} navigate={navigate} />}
      {archiveDialog && <ArchiveDialog editing={archiveDialog === 'rename' ? currentArchive : undefined} onClose={() => setArchiveDialog(null)} onSave={archiveSaved} />}
      {pendingNavigation && <LeaveEditorDialog onStay={() => setPendingNavigation(null)} onLeave={() => { const next = pendingNavigation; setPendingNavigation(null); next() }} />}
      {phase === 'preview' && <OpeningPreview onEnd={finishAnimation} />}
    </div>
  )
}

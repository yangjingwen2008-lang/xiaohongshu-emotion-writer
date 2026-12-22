import { useEffect, useState } from 'react'
import { ArrowRight, BarChart3, CalendarDays, ChevronRight, FileText, Plug } from 'lucide-react'
import type { Content, SetupStatus, Publication, DueSnapshot } from '../types'
import { useArchive } from '../lib/archive'
import { stringValue, useStoredState } from '../lib/preferences'
import { CreateCard } from '../components/CreateCard'
import { TrendPanel } from '../components/TrendPanel'
import { usePaperPointer } from '../lib/usePaperPointer'

export function Dashboard({ startWriting, reducedMotion, contents, status, onCreated, onOpen, onAnalytics, onSettings }: { startWriting?: boolean; reducedMotion: boolean; contents: Content[]; status: SetupStatus | null; onCreated: (c: Content) => void; onOpen: (id: string) => void; onAnalytics: () => void; onSettings: () => void }) {
  const { request, storageKey } = useArchive()
  const desk = usePaperPointer(reducedMotion)
  const drafts = contents.filter((item) => item.status === 'draft' || item.status === 'pending_review').sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
  const [lastId] = useStoredState(storageKey('chaoshi-yuji.last-content.v1'), '', stringValue)
  const resume = contents.find((item) => item.id === lastId)
  const today = new Date()
  const [recentPublications, setRecentPublications] = useState<Publication[]>([])
  const [dueItems, setDueItems] = useState<DueSnapshot[]>([])
  useEffect(() => {
    Promise.all([request<Publication[]>('/publications'), request<DueSnapshot[]>('/publications/due')])
      .then(([publications, due]) => { setRecentPublications(publications); setDueItems(due) })
      .catch(() => undefined)
  }, [contents, request])
  return (
    <main className="page dashboard">
      <header className="desk-heading">
        <h1 id="desk-title" tabIndex={-1}>今天想写什么？</h1>
        <time className="desk-date" dateTime={`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`}>
          <CalendarDays size={17} /><span>{today.getMonth() + 1} 月 {today.getDate()} 日</span>
        </time>
      </header>
      {resume && <div className="resume-strip"><FileText size={18} /><div><strong>{resume.title || resume.theme}</strong></div><button className="ghost" onClick={() => onOpen(resume.id)}>继续查看<ChevronRight size={16} /></button></div>}
      <div className="desk-layout" ref={desk}>
        <CreateCard initiallyOpen={startWriting} onCreated={onCreated} reducedMotion={reducedMotion} />
        <section className="draft-shelf" data-paper-light="warm">
          <div className="panel-title"><h2>草稿与待审核</h2><small>{drafts.length} 篇</small></div>
          {drafts.length ? <div className="content-list">{drafts.slice(0, 3).map((item) => <button key={item.id} onClick={() => onOpen(item.id)}>
            <strong>{item.title || item.theme}</strong>
            {item.status === 'pending_review' && <small className="review-label">待审核</small>}
            <ChevronRight size={17} />
          </button>)}</div> : <div className="draft-empty"><FileText size={26} strokeWidth={1.3} /><p>还没有草稿</p></div>}
        </section>
      </div>
      {!(status?.writing_configured ?? status?.deepseek_configured) && <div className="desk-connection">
        <Plug size={17} /><p>写作服务未连接</p><button className="ghost" onClick={onSettings}>配置 API Key <ChevronRight size={15} /></button>
      </div>}
      <section className="dashboard-grid">
        <TrendPanel status={status} onCreated={onCreated} onSettings={onSettings} />
        <div className="publication-strip"><div className="panel-title"><h2>发布后的回声</h2><button className="text-button" onClick={onAnalytics}>查看复盘<ArrowRight size={15} /></button></div>
          {dueItems.length ? <div className="content-list">{dueItems.slice(0, 3).map((item) => <button key={`${item.publication_id}-${item.day_offset}`} onClick={onAnalytics}><span><strong>{item.final_title}</strong><small>第 {item.day_offset} 天数据待录入{item.overdue_days ? ` · 已逾期 ${item.overdue_days} 天` : ''}</small></span><BarChart3 size={17} /></button>)}</div>
            : <div className="publication-note"><BarChart3 size={22} strokeWidth={1.4} /><p>{recentPublications.length ? <><b>{recentPublications[0].final_title}</b> · {recentPublications[0].snapshots.length} 个快照</> : '还没有发布记录'}</p></div>}
        </div>
      </section>
    </main>
  )
}

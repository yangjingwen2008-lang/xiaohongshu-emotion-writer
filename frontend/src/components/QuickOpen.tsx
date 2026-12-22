import { useEffect, useRef, useState } from 'react'
import { Search, X, FileText, ArrowUpRight, LayoutDashboard } from 'lucide-react'
import type { Content } from '../types'
import { navigationItems } from '../lib/navigation'
import { useModalDialog } from '../lib/useModalDialog'

export function QuickOpen({ contents, onClose, onOpen, navigate }: { contents: Content[]; onClose: () => void; onOpen: (id: string) => void; navigate: (page: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const { ref, close, cancel } = useModalDialog(onClose, input)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const needle = query.trim().toLocaleLowerCase()
  const results: { id: string; title: string; icon: typeof FileText; run: () => void }[] = navigationItems
    .filter(([, , title]) => title.includes(needle))
    .map(([id, , title]) => ({ id: `page-${id}`, title, icon: LayoutDashboard, run: () => navigate(id) }))
  const limit = results.length + 30
  for (const article of contents) {
    if (needle && !`${article.title ?? ''} ${article.theme} ${article.emotion}`.toLocaleLowerCase().includes(needle)) continue
    results.push({ id: article.id, title: article.title || article.theme, icon: FileText, run: () => onOpen(article.id) })
    if (results.length === limit) break
  }
  useEffect(() => { document.getElementById(`quick-result-${index}`)?.scrollIntoView?.({ block: 'nearest' }) }, [index])
  function choose(position: number) { if (results[position]) close(() => { onClose(); results[position].run() }) }
  return <dialog ref={ref} className="quick-dialog" aria-labelledby="quick-title" onCancel={cancel}
    onClick={(e) => { if (e.target === e.currentTarget) close() }}
    onKeyDown={(e) => {
      if (!e.nativeEvent.isComposing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault(); e.stopPropagation()
        if (!e.repeat) close()
      }
    }}>
    <header><h2 id="quick-title">快速跳转</h2><button className="icon-button" aria-label="关闭快速跳转" onClick={() => close()}><X size={18} /></button></header>
    <label className="quick-search"><Search size={18} /><input ref={input} autoFocus aria-label="搜索页面与文章" placeholder="搜索页面、标题、主题或情绪" value={query} onChange={(e) => { setQuery(e.target.value); setIndex(0) }} onKeyDown={(e) => {
      if (e.nativeEvent.isComposing) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setIndex((old) => Math.max(0, Math.min(results.length - 1, old + (e.key === 'ArrowDown' ? 1 : -1)))) }
      if (e.key === 'Enter') { e.preventDefault(); choose(index) }
    }} role="combobox" aria-autocomplete="list" aria-controls="quick-results" aria-expanded="true" aria-activedescendant={results[index] ? `quick-result-${index}` : undefined} /></label>
    <div id="quick-results" role="listbox" aria-label="跳转结果" className="quick-results">{results.map((result, i) => <button role="option" aria-selected={i === index} id={`quick-result-${i}`} className={i === index ? 'selected' : ''} key={result.id} onClick={() => choose(i)}><result.icon size={16} /><strong>{result.title}</strong><ArrowUpRight size={16} /></button>)}</div>
    {!results.length && <p className="quick-empty">没有找到相关页面或文章，试试更短的关键词。</p>}
  </dialog>
}

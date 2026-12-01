import { useState } from 'react'
import { BookOpen, ChevronDown, Search, X } from 'lucide-react'
import { manualChapters } from '../lib/user-manual'

const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase()

export function UserManual() {
  const [query, setQuery] = useState('')
  const needle = normalize(query.trim())
  const words = needle.split(/[\s、，,]+/u).filter(Boolean)
  const filter = (titlesOnly: boolean) => manualChapters.map((chapter) => ({
    ...chapter, entries: chapter.entries.filter(([action, description]) => {
      const text = normalize(titlesOnly ? action : [chapter.title, action, description].join(' '))
      return words.every((word) => text.includes(word))
    }),
  })).filter((chapter) => chapter.entries.length)
  const actions = filter(true)
  const matches = actions.length ? actions : filter(false)
  return <section className="user-manual">
    <h2><BookOpen size={22} />使用说明书</h2>
    <label className="manual-search"><Search size={18} /><input aria-label="搜索说明" placeholder="搜索按钮或功能" value={query} onChange={(e) => setQuery(e.target.value)} />{query && <button className="icon-button" aria-label="清空说明搜索" onClick={() => setQuery('')}><X size={16} /></button>}</label>
    <div key={needle}>{matches.map((chapter) => <details className="manual-chapter" key={chapter.title} open={needle ? true : undefined}>
      <summary>{chapter.title}<ChevronDown size={17} /></summary>
      <dl>{chapter.entries.map(([action, description]) => <div key={action}><dt>{action}</dt><dd>{description}</dd></div>)}</dl>
    </details>)}</div>
    {!matches.length && <p role="status">没有找到相关说明</p>}
  </section>
}

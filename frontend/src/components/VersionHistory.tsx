import { Select } from './Select'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { getSchema } from '@tiptap/core'
import { DOMParser, DOMSerializer } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import { ChevronDown, History } from 'lucide-react'
import { paperStyle, usePreferences } from '../lib/preferences'

export type ArticleVersion = {
  id: string; version: number; title: string; body_text: string; body_html: string
}

function SavedPreview({ version }: { version: ArticleVersion }) {
  const body = useRef<HTMLDivElement>(null)
  const schema = useMemo(() => getSchema([StarterKit]), [])
  useLayoutEffect(() => {
    if (!body.current || !version.body_html) return
    // Parse in an inert template. Only the editor's supported document
    // structure is copied onto the reading surface, without an editor instance.
    const source = document.createElement('template')
    source.innerHTML = version.body_html
    const saved = DOMParser.fromSchema(schema).parse(source.content)
    body.current.replaceChildren(DOMSerializer.fromSchema(schema).serializeFragment(saved.content))
  }, [schema, version.id, version.body_html])
  return <div key={version.id}><h3>{version.title}</h3>
    {version.body_html ? <div className="version-body" ref={body} /> : <p>{version.body_text}</p>}
  </div>
}

export function VersionHistory({ versions }: { versions: ArticleVersion[] }) {
  const [selectedId, setSelectedId] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [prefs] = usePreferences()
  const version = versions.find(item => item.id === selectedId) ?? versions[0]
  if (!version) return null
  return <details className="writing-context version-history" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary><History size={16} />版本历史<ChevronDown size={16} /></summary>
    <label>预览已保存版本<Select value={version.id} onChange={setSelectedId}
      options={versions.map((item, index) => ({ value: item.id, label: `第 ${item.version} 版${index === 0 ? ' · 最新' : ''}` }))} /></label>
    <article aria-label={`第 ${version.version} 版文稿预览`} className="version-preview paper-surface" data-paper={prefs.paper} style={paperStyle(prefs)}>
      {expanded && <SavedPreview version={version} />}
    </article>
  </details>
}

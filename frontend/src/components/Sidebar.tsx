import { BarChart3, BookOpen, Compass, FileText, Settings } from 'lucide-react'
import { RainMark } from './RainMark'

export function Sidebar({ page, setPage, collapsed = false }: { page: string; setPage: (page: string) => void; collapsed?: boolean }) {
  const items = [
    ['home', Compass, '工作台'],
    ['drafts', FileText, '内容库'],
    ['style', BookOpen, '风格训练'],
    ['analytics', BarChart3, '复盘'],
    ['settings', Settings, '设置'],
  ] as const
  return (
    <aside className="sidebar">
      <button className="brand" aria-label="潮湿雨季工作台" title={collapsed ? '潮湿雨季工作台' : undefined} onClick={() => setPage('home')}>
        <span className="brand-mark"><RainMark /></span>
        <span><strong>潮湿雨季</strong></span>
      </button>
      <nav aria-label="主导航">
        {items.map(([key, Icon, label]) => (
          <button key={key} aria-label={label} title={collapsed ? label : undefined} aria-current={page === key ? 'page' : undefined} className={page === key ? 'active' : ''} onClick={() => setPage(key)}>
            <Icon size={18} /><span>{label}</span>
          </button>
        ))}
      </nav>
    </aside>
  )
}

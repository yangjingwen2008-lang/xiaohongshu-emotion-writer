import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { navigationItems } from '../lib/navigation'
import { RainMark } from './RainMark'
import { useModalDialog } from '../lib/useModalDialog'

export function Sidebar({ page, setPage, collapsed = false }: { page: string; setPage: (page: string) => void; collapsed?: boolean }) {
  return (
    <aside className="sidebar">
      <button className="brand" aria-label="字里行间工作台" title={collapsed ? '字里行间工作台' : undefined} onClick={() => setPage('home')}>
        <span className="brand-mark"><RainMark /></span>
        <span><strong>字里行间</strong></span>
      </button>
      <nav aria-label="主导航">
        {navigationItems.map(([key, Icon, label]) => (
          <button key={key} aria-label={label} title={collapsed ? label : undefined} aria-current={page === key ? 'page' : undefined} className={page === key ? 'active' : ''} onClick={() => setPage(key)}>
            <Icon size={18} /><span>{label}</span>
          </button>
        ))}
      </nav>
    </aside>
  )
}

export function MobileMenu({ page, setPage, onDismiss }: {
  page: string; setPage: (page: string) => void; onDismiss: () => void
}) {
  const dismiss = useRef<HTMLButtonElement>(null)
  const { ref, close, cancel } = useModalDialog(onDismiss, dismiss)
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)')
    function resize() { if (desktop.matches) onDismiss() }
    desktop.addEventListener?.('change', resize)
    return () => desktop.removeEventListener?.('change', resize)
  }, [onDismiss])
  return <dialog ref={ref} className="mobile-menu" aria-label="导航菜单" onCancel={cancel}>
    <button ref={dismiss} className="icon-button close-menu" aria-label="关闭导航" onClick={() => close()}><X size={20} /></button>
    <Sidebar page={page} setPage={next => close(() => { onDismiss(); setPage(next) })} />
  </dialog>
}

import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { ArrowRight, Check, CircleAlert, LoaderCircle } from 'lucide-react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean
  busyLabel?: string
  success?: boolean
  successLabel?: string
  failed?: boolean
  icon?: ReactNode
}

/** Shared feedback for actions that wait on a service or save an article. */
export function ActionButton({ busy = false, busyLabel = '处理中…', success = false, successLabel, failed = false,
  icon, children, className = 'primary', disabled, ...props }: Props) {
  const state = busy ? 'busy' : failed ? 'error' : success ? 'success' : 'idle'
  return <button {...props} className={`${className} action-button`} disabled={disabled || busy}
    aria-busy={busy} data-state={state}>
    <span className="action-icon" key={state} aria-hidden="true">
      {state === 'busy' ? <LoaderCircle className="spin" size={16} />
        : state === 'error' ? <CircleAlert size={16} />
        : state === 'success' ? <Check className="action-check" size={16} /> : icon ?? <ArrowRight size={16} />}
    </span>
    <span className="action-label-grid">
      <span className="action-label-reserve" aria-hidden="true">{children}</span>
      <span className="action-label-reserve" aria-hidden="true">{busyLabel}</span>
      {successLabel && <span className="action-label-reserve" aria-hidden="true">{successLabel}</span>}
      <span aria-live="polite" aria-atomic="true">{busy ? busyLabel : state === 'success' && successLabel ? successLabel : children}</span>
    </span>
  </button>
}

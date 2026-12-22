import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom'
import { ChevronDown } from 'lucide-react'

type SelectProps = {
  value: string | number
  options: readonly { value: string | number, label: string }[]
  onChange: (value: string) => void
  'aria-label'?: string
  title?: string
  disabled?: boolean
  emptyLabel?: string
}

/** Keep native keyboard, focus and form behaviour whenever the popup itself can be styled. */
export function Select({ options, value, onChange, disabled, emptyLabel = '暂无选项', ...props }: SelectProps) {
  const items = options.length ? options : [{ value: '', label: emptyLabel }]
  if (globalThis.CSS?.supports && !CSS.supports('(appearance: base-select) and selector(select::picker(select))')) {
    return <ListSelect {...props} options={items} value={value} disabled={disabled || !options.length} onChange={onChange} />
  }
  return <select {...props} className="paper-select" value={value} disabled={disabled || !options.length}
    onChange={e => onChange(e.currentTarget.value)}>
    {items.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
  </select>
}

// On engines without ::picker(select), keep focus on the trigger while the list is open.
function ListSelect({ options, value, onChange, disabled, ...props }: SelectProps) {
  const id = useId()
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const search = useRef({ time: 0, text: '' })
  const [cursor, setCursor] = useState<number | null>(null)
  const current = Math.max(0, options.findIndex(item => String(item.value) === String(value)))
  const active = Math.min(cursor ?? current, options.length - 1)
  const open = cursor !== null && !disabled

  useLayoutEffect(() => {
    const menu = list.current
    if (!trigger || !menu || !open) return
    const stopPositioning = autoUpdate(trigger, menu, () => {
      void computePosition(trigger, menu, {
        placement: 'bottom-start', strategy: 'fixed',
        middleware: [
          offset(6), flip({ padding: 8 }), shift({ padding: 8 }),
          size({ padding: 8, apply({ availableHeight, rects }) {
            menu.style.setProperty('--trigger-width', rects.reference.width + 'px')
            menu.style.setProperty('--room', Math.max(0, availableHeight) + 'px')
          } }),
        ],
      }).then(({ x, y }) => {
        Object.assign(menu.style, { left: x + 'px', top: y + 'px', visibility: 'visible' })
      })
    })
    function dismiss(event: PointerEvent) {
      const target = event.target as Node
      if (!trigger?.contains(target) && !menu?.contains(target)) setCursor(null)
    }
    document.addEventListener('pointerdown', dismiss, true)
    return () => {
      stopPositioning()
      document.removeEventListener('pointerdown', dismiss, true)
    }
  }, [open, trigger])

  useLayoutEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView?.({ block: 'nearest' })
  }, [active, open])

  function choose(index: number) {
    setCursor(null)
    if (index !== current) onChange(String(options[index].value))
  }
  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return
    const { key } = event
    if (key === 'Escape' && open) setCursor(null)
    else if (key === 'Enter' || key === ' ') {
      if (open) choose(active)
      else setCursor(current)
    } else if (key === 'ArrowDown') setCursor(open ? Math.min(active + 1, options.length - 1) : current)
    else if (key === 'ArrowUp') setCursor(open ? Math.max(active - 1, 0) : current)
    else if (key === 'Home') setCursor(0)
    else if (key === 'End') setCursor(options.length - 1)
    else if (key.length === 1 && !event.altKey) {
      const time = Date.now()
      const text = (time - search.current.time < 600 ? search.current.text : '') + key.toLowerCase()
      search.current = { time, text }
      const match = options.findIndex(item => item.label.toLowerCase().startsWith(text))
      if (match !== -1) setCursor(match)
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  return <>
    <button {...props} ref={setTrigger} className="paper-select" type="button" role="combobox" id={id}
      aria-expanded={open} aria-haspopup="listbox" disabled={disabled}
      aria-controls={open ? id + '-list' : undefined} aria-activedescendant={open ? id + '-' + active : undefined}
      onKeyDown={navigate} onBlur={() => setCursor(null)}
      onClick={event => { event.currentTarget.focus(); setCursor(open ? null : current) }}>
      {options[current].label}<ChevronDown size={16} aria-hidden="true" />
    </button>
    {open && createPortal(
      <div id={id + '-list'} ref={list} role="listbox" aria-labelledby={id} className="paper-options"
        onMouseDown={event => event.preventDefault()}>
        {options.map((item, index) => <div role="option" key={item.value} id={id + '-' + index}
          className="paper-option" aria-selected={index === current} data-active={index === active}
          onClick={() => choose(index)}>{item.label}</div>)}
      </div>, trigger?.closest('dialog') ?? document.body,
    )}
  </>
}

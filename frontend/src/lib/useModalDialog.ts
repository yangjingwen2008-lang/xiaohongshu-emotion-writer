import { useLayoutEffect, useRef, type RefObject, type SyntheticEvent } from 'react'

/** Keep native modality and focus until the visible exit transition finishes. */
export function useModalDialog(onDismiss: () => void, initialFocus?: RefObject<HTMLElement | null>) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement
    dialog.showModal()
    initialFocus?.current?.focus({ preventScroll: true })
    return () => {
      if (dialog.open) dialog.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [initialFocus])

  function close(after = onDismiss) {
    const dialog = ref.current
    if (!dialog || !dialog.open || dialog.hasAttribute('data-closing')) return
    dialog.dataset.closing = ''
    dialog.inert = true
    const finish = () => {
      if (ref.current !== dialog || !dialog.isConnected) return
      dialog.close()
      after()
    }
    const exits = dialog.getAnimations?.().filter(animation =>
      'transitionProperty' in animation && animation.transitionProperty === 'opacity') ?? []
    if (exits.length) void Promise.allSettled(exits.map(animation => animation.finished)).then(finish)
    else finish()
  }

  function cancel(event: SyntheticEvent, locked = false) {
    event.preventDefault()
    if (!locked) close()
  }
  return { ref, close, cancel }
}

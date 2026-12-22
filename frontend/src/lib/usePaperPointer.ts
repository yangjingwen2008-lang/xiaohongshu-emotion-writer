import { useEffect, useRef } from 'react'
import { useMediaQuery } from './motion'

/** A single frame for both desk cards. Effects move the ink, never the hit target. */
export function usePaperPointer(reduced: boolean) {
  const desk = useRef<HTMLDivElement>(null)
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)')

  useEffect(() => {
    const root = desk.current
    if (!root || reduced || !finePointer) return
    let active: HTMLElement | null = null
    let frame = 0
    let x = 0
    let y = 0

    function leave() {
      cancelAnimationFrame(frame)
      frame = 0
      if (active) delete active.dataset.lit
      active = null
    }
    function paint() {
      frame = 0
      if (!active?.isConnected) return
      const rect = active.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const localX = Math.max(0, Math.min(rect.width, x - rect.left))
      const localY = Math.max(0, Math.min(rect.height, y - rect.top))
      active.style.setProperty('--light-x', `${localX}px`)
      active.style.setProperty('--light-y', `${localY}px`)
      if (active.dataset.paperLight === 'magnet') {
        active.style.setProperty('--pull-x', `${(localX / rect.width - .5) * 6}px`)
        active.style.setProperty('--pull-y', `${(localY / rect.height - .5) * 4}px`)
      }
      active.dataset.lit = ''
    }
    function move(event: PointerEvent) {
      if (event.pointerType !== 'mouse') return
      const card = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-paper-light]') : null
      if (card !== active) leave()
      if (!card) return
      active = card
      x = event.clientX
      y = event.clientY
      if (!frame) frame = requestAnimationFrame(paint)
    }
    function out(event: PointerEvent) {
      if (!(event.relatedTarget instanceof Node) || !active?.contains(event.relatedTarget)) leave()
    }
    root.addEventListener('pointermove', move, { passive: true })
    root.addEventListener('pointerout', out)
    root.addEventListener('pointercancel', leave)
    window.addEventListener('blur', leave)
    return () => {
      leave()
      root.removeEventListener('pointermove', move)
      root.removeEventListener('pointerout', out)
      root.removeEventListener('pointercancel', leave)
      window.removeEventListener('blur', leave)
    }
  }, [reduced, finePointer])
  return desk
}

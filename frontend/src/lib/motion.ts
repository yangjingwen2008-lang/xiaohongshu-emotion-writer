import { useCallback, useMemo, useSyncExternalStore } from 'react'

/** React and CSS both follow changes to the OS or the connected pointer. */
export function useMediaQuery(query: string) {
  const media = useMemo(() => window.matchMedia?.(query), [query])
  const subscribe = useCallback((notify: () => void) => {
    media?.addEventListener?.('change', notify)
    return () => media?.removeEventListener?.('change', notify)
  }, [media])
  return useSyncExternalStore(subscribe, () => media?.matches ?? false)
}

export function useReducedMotion(preference: 'system' | 'reduce') {
  const systemReduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  return preference === 'reduce' || systemReduced
}

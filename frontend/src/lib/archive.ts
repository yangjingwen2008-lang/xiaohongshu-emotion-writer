import { createContext, useContext, useMemo } from 'react'
import { request, uploadRequest } from './api'

export const defaultArchive = { id: 'default', name: '默认风格' }
export const ArchiveContext = createContext(defaultArchive.id)
const selectionKey = 'chaoshi-yuji.active-archive.v1'

export function lastArchive() {
  try { return localStorage.getItem(selectionKey) || defaultArchive.id }
  catch { return defaultArchive.id }
}

export function rememberArchive(id: string) {
  try { localStorage.setItem(selectionKey, id) } catch { /* Storage is optional. */ }
}

export function useArchive() {
  const id = useContext(ArchiveContext)
  return useMemo(() => {
    // Bind the scope when rendering so an in-flight workflow always finishes in its own archive.
    const url = (path: string) => id === defaultArchive.id ? path
      : `${path}${path.includes('?') ? '&' : '?'}archive=${encodeURIComponent(id)}`
    return {
      id, url,
      storageKey: (key: string) => id === defaultArchive.id ? key : `${key}.${id}`,
      request: <T,>(path: string, options?: RequestInit) => request<T>(url(path), options),
      uploadRequest: <T,>(path: string, body: FormData, signal?: AbortSignal) => uploadRequest<T>(url(path), body, signal),
    }
  }, [id])
}

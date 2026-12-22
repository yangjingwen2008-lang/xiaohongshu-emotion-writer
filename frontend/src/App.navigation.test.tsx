import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Content } from './types'
import App from './App'

const callbacks = vi.hoisted(() => ({ refreshA: undefined as (() => Promise<void>) | undefined }))
vi.mock('./pages/Dashboard', () => ({ Dashboard: ({ onOpen }: { onOpen: (id: string) => void }) => <><button onClick={() => onOpen('A')}>打开 A</button><button onClick={() => onOpen('B')}>打开 B</button></> }))
vi.mock('./pages/Composer', () => ({ Composer: ({ content, refresh, goHome, onDirtyChange }: { content: Content; refresh: () => Promise<void>; goHome: () => void; onDirtyChange?: (dirty: boolean) => void }) => {
  if (content.id === 'A') callbacks.refreshA = refresh
  return <><h1>文章 {content.id}</h1><span>{content.title}</span><button onClick={() => onDirtyChange?.(true)}>模拟修改</button><button onClick={() => void refresh()}>刷新文章</button><button onClick={goHome}>返回首页</button></>
} }))
afterEach(() => { cleanup(); vi.unstubAllGlobals(); callbacks.refreshA = undefined })

it('keeps the latest refresh of the same article when responses arrive out of order', async () => {
  localStorage.setItem('chaoshi-yuji.opening.v1', 'seen')
  let reads = 0
  let finish!: (response: Response) => void
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    if (String(input).endsWith('/setup/status')) return Response.json({ deepseek_configured: true })
    if (!String(input).endsWith('/contents/A')) return Response.json([])
    if (++reads === 2) return new Promise<Response>(resolve => { finish = resolve })
    return Response.json({ id: 'A', title: reads === 1 ? '初稿' : '最新版本' })
  })
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: '打开 A' }))
  const refresh = await screen.findByRole('button', { name: '刷新文章' })
  fireEvent.click(refresh)
  fireEvent.click(refresh)
  expect(await screen.findByText('最新版本')).toBeVisible()
  await act(async () => finish(Response.json({ id: 'A', title: '旧版本' })))
  expect(screen.getByText('最新版本')).toBeVisible()
})

it('keeps article B open when an earlier refresh or mutation of article A finishes', async () => {
  localStorage.setItem('chaoshi-yuji.opening.v1', 'seen')
  let readsA = 0
  let resolveOld!: (value: Response) => void
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/setup/status')) return new Response(JSON.stringify({ deepseek_configured: true }))
    if (url.endsWith('/contents/A') && ++readsA === 2) return new Promise<Response>((resolve) => { resolveOld = resolve })
    const id = url.endsWith('/contents/A') ? 'A' : 'B'
    return new Response(JSON.stringify(url.endsWith('/contents') ? [] : { id, title: id }))
  }))
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: '打开 A' }))
  await screen.findByRole('heading', { name: '文章 A' })
  const delayedMutationRefresh = callbacks.refreshA!
  fireEvent.click(screen.getByRole('button', { name: '刷新文章' }))
  fireEvent.click(screen.getByRole('button', { name: '返回首页' }))
  fireEvent.click(await screen.findByRole('button', { name: '打开 B' }))
  await screen.findByRole('heading', { name: '文章 B' })
  await act(async () => { resolveOld(new Response(JSON.stringify({ id: 'A', title: 'updated A' }))) })
  expect(screen.getByRole('heading', { name: '文章 B' })).toBeInTheDocument()
  await act(async () => { await delayedMutationRefresh() })
  expect(readsA).toBe(2)
  expect(screen.getByRole('heading', { name: '文章 B' })).toBeInTheDocument()
})


it('keeps editing on cancel and only navigates after explicit leave confirmation', async () => {
  localStorage.setItem('chaoshi-yuji.opening.v1', 'seen')
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    return new Response(JSON.stringify(url.endsWith('/setup/status') ? { deepseek_configured: true } : url.endsWith('/contents') ? [] : { id: 'A', title: 'A' }))
  }))
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: '打开 A' }))
  fireEvent.click(await screen.findByRole('button', { name: '模拟修改' }))
  fireEvent.click(screen.getByRole('button', { name: '返回首页' }))
  expect(screen.getByRole('dialog')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '继续编辑' }))
  expect(screen.getByRole('heading', { name: '文章 A' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '返回首页' }))
  fireEvent.click(screen.getByRole('button', { name: '仍然离开' }))
  expect(await screen.findByRole('button', { name: '打开 A' })).toBeVisible()
})

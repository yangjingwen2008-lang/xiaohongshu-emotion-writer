import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear() })

it('keeps late article reads and unfiled ideas in the archive that opened them', async () => {
  localStorage.setItem('chaoshi-yuji.opening.v1', 'seen')
  const original = { id: 'one', title: '旧档案的文章', theme: '回家', emotion: '释然', status: 'draft', current_step: 'idea_intake', updated_at: '2026-11-01' }
  const other = { ...original, id: 'two', title: '第二种风格的文章' }
  const json = (value: unknown) => new Response(JSON.stringify(value))
  let finishRead!: (response: Response) => void
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname === '/api/style-archives') return json([{ id: 'default', name: '默认风格' }, { id: 'second', name: '街巷日记' }])
    if (url.pathname === '/api/setup/status') return json({ deepseek_configured: true })
    if (url.pathname === '/api/contents') return json(url.searchParams.get('archive') === 'second' ? [other] : [original])
    if (url.pathname === '/api/contents/one') return new Promise<Response>((resolve) => { finishRead = resolve })
    return json([])
  }))
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: '写下一个念头' }))
  fireEvent.change(screen.getByLabelText('今日主题'), { target: { value: '在桥上等雨停' } })
  fireEvent.click(screen.getByRole('button', { name: /旧档案的文章/ }))
  fireEvent.change(screen.getByLabelText('切换风格档案'), { target: { value: 'second' } })
  await screen.findByRole('button', { name: /第二种风格的文章/ })
  await act(async () => finishRead(json(original)))
  expect(screen.queryByText('旧档案的文章')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '写下一个念头' }))
  expect(screen.getByLabelText('今日主题')).toHaveValue('')
  fireEvent.change(screen.getByLabelText('切换风格档案'), { target: { value: 'default' } })
  fireEvent.click(await screen.findByRole('button', { name: /继续上次的念头/ }))
  expect(screen.getByLabelText('今日主题')).toHaveValue('在桥上等雨停')
  expect(screen.queryByText('第二种风格的文章')).toBeNull()
})

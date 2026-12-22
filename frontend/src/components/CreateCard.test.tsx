import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CreateCard } from './CreateCard'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear() })

it('shows creation errors while preserving the entered article information', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: '暂时无法保存文章，请重试。' }), { status: 503 }))
  const created = vi.fn()
  vi.stubGlobal('fetch', fetch)
  render(<CreateCard onCreated={created} />)
  fireEvent.click(screen.getByRole('button', { name: /写下一个念头/ }))
  fireEvent.change(screen.getByLabelText('今日主题'), { target: { value: '雨后回家' } })
  fireEvent.change(screen.getByLabelText('主要情绪'), { target: { value: '平静' } })
  fireEvent.click(screen.getByRole('button', { name: '生成创作流程' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('暂时无法保存文章')
  expect(screen.getByLabelText('今日主题')).toHaveValue('雨后回家')
  expect(screen.getByRole('button', { name: '生成创作流程' })).toBeEnabled()
  expect(created).not.toHaveBeenCalled()
  expect(fetch).toHaveBeenCalledOnce()
})

it('rejects whitespace-only fields before creating an article', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  render(<CreateCard onCreated={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /写下一个念头/ }))
  fireEvent.change(screen.getByLabelText('今日主题'), { target: { value: '   ' } })
  fireEvent.change(screen.getByLabelText('主要情绪'), { target: { value: '平静' } })
  fireEvent.click(screen.getByRole('button', { name: '生成创作流程' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('不能只输入空格')
  expect(fetch).not.toHaveBeenCalled()
})

it('restores an unfiled idea and lets the writer clear it', () => {
  render(<CreateCard onCreated={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /写下一个念头/ }))
  fireEvent.change(screen.getByLabelText('今日主题'), { target: { value: '雨后回家' } })
  cleanup()
  render(<CreateCard onCreated={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /继续上次的念头/ }))
  expect(screen.getByLabelText('今日主题')).toHaveValue('雨后回家')
  fireEvent.click(screen.getByRole('button', { name: '清除暂存' }))
  expect(screen.getByRole('button', { name: /写下一个念头/ })).toBeVisible()
})

it('turns the cover and form around a common edge, then restores focus and retains the idea', () => {
  render(<CreateCard onCreated={vi.fn()} />)
  const sheet = screen.getByRole('region', { name: '开始创作' })
  const animate = vi.fn(() => ({ onfinish: null as null | (() => void), cancel: vi.fn() }))
  const previous = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate')
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate })
  Object.defineProperty(sheet, 'offsetHeight', { get: () => sheet.querySelector('form:not([inert])') ? 392 : 242 })
  Object.defineProperty(sheet, 'clientHeight', { get: () => sheet.offsetHeight - 2 })
  try {
    fireEvent.click(screen.getByRole('button', { name: '写下一个念头' }))
    expect(sheet).toHaveAttribute('data-turn', 'opening')
    expect(animate).toHaveBeenCalledTimes(3)
    expect(animate).toHaveBeenNthCalledWith(2, expect.arrayContaining([
      expect.objectContaining({ transform: 'translateY(-240px) rotateX(90deg)' }),
    ]), expect.objectContaining({ direction: 'normal' }))
    expect(animate).toHaveBeenNthCalledWith(3, expect.arrayContaining([
      expect.objectContaining({ transform: 'translateY(240px) rotateX(-90deg)' }),
    ]), expect.anything())
    act(() => { animate.mock.results[0].value.onfinish() })
    expect(sheet.querySelector('.create-hero')).toBeNull()
    fireEvent.change(screen.getByLabelText('今日主题'), { target: { value: '海风' } })
    fireEvent.click(screen.getByRole('button', { name: '收起' }))
    expect(sheet).toHaveAttribute('data-turn', 'closing')
    expect(animate).toHaveBeenNthCalledWith(4, expect.anything(), expect.objectContaining({ direction: 'reverse' }))
    act(() => { animate.mock.results[3].value.onfinish() })
    expect(screen.getByRole('button', { name: /继续上次的念头/ })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: /继续上次的念头/ }))
    expect(screen.getByLabelText('今日主题')).toHaveValue('海风')
  } finally {
    if (previous) Object.defineProperty(HTMLElement.prototype, 'animate', previous)
    else Reflect.deleteProperty(HTMLElement.prototype, 'animate')
  }
})

it('skips rotation when reduced motion is enabled', () => {
  render(<CreateCard reducedMotion onCreated={vi.fn()} />)
  const sheet = screen.getByRole('region', { name: '开始创作' })
  Object.defineProperty(sheet, 'offsetHeight', { value: 240 })
  sheet.animate = vi.fn()
  fireEvent.click(screen.getByRole('button', { name: '写下一个念头' }))
  expect(sheet.animate).not.toHaveBeenCalled()
  expect(screen.getByLabelText('今日主题')).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: '收起' }))
  expect(screen.getByRole('button', { name: '写下一个念头' })).toHaveFocus()
})

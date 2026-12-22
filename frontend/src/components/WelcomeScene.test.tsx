import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WelcomeScene, openingDurationMs } from './WelcomeScene'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

it('keeps the same print, brand and headline when the opening settles into the cover', () => {
  const onEnd = vi.fn()
  const welcome = { onStart: vi.fn(), onSkip: vi.fn() }
  const { container, rerender } = render(<WelcomeScene playing welcome={welcome} onEnd={onEnd} />)
  const print = container.querySelector('.folio-print')
  expect(print).toBeInTheDocument()
  const brand = screen.getByRole('img', { name: '字里行间' })
  expect(brand).toHaveTextContent('字里行间')
  expect(screen.getByText('Between the Lines')).toBeVisible()
  const rule = container.querySelector('.folio-line')
  expect(screen.getByRole('button', { name: '跳过动画' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: '开始使用' })).toBeNull()
  expect(screen.getByRole('main').style.getPropertyValue('--rain-duration')).toBe('5000ms')
  act(() => vi.advanceTimersByTime(4999))
  expect(onEnd).not.toHaveBeenCalled()
  act(() => vi.advanceTimersByTime(1))
  expect(onEnd).toHaveBeenCalledTimes(1)
  rerender(<WelcomeScene playing={false} welcome={welcome} onEnd={onEnd} />)
  expect(container.querySelector('.folio-print')).toBe(print)
  expect(screen.getByRole('img', { name: '字里行间' })).toBe(brand)
  expect(container.querySelector('.folio-line')).toBe(rule)
  act(() => vi.advanceTimersByTime(6000))
  expect(screen.getByRole('button', { name: '开始使用' })).toBeEnabled()
  expect(welcome.onStart).not.toHaveBeenCalled()
  expect(welcome.onSkip).not.toHaveBeenCalled()
})

it.each([false, true])('ends in five seconds even after re-rendering (preview=%s)', (preview) => {
  const onEnd = vi.fn()
  const { rerender } = render(<WelcomeScene playing preview={preview} onEnd={onEnd} />)
  expect(screen.getByRole('main').style.getPropertyValue('--rain-duration')).toBe('5000ms')
  act(() => vi.advanceTimersByTime(4999))
  rerender(<WelcomeScene playing preview={preview} onEnd={onEnd} />)
  expect(onEnd).not.toHaveBeenCalled()
  act(() => vi.advanceTimersByTime(1))
  expect(onEnd).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('button', { name: '开始使用' })).toBeNull()
})

it('skips on Escape without interrupting composition', () => {
  const onEnd = vi.fn()
  render(<WelcomeScene playing onEnd={onEnd} />)
  fireEvent.keyDown(window, { key: 'Escape', isComposing: true })
  expect(onEnd).not.toHaveBeenCalled()
  fireEvent.keyDown(window, { key: 'Escape' })
  act(() => vi.advanceTimersByTime(openingDurationMs))
  expect(onEnd).toHaveBeenCalledTimes(1)
})

it('finishes immediately on the first skip and ignores repeated clicks and the deadline', () => {
  const onEnd = vi.fn()
  render(<WelcomeScene playing onEnd={onEnd} />)
  const skip = screen.getByRole('button', { name: '跳过动画' })
  fireEvent.click(skip)
  expect(onEnd).toHaveBeenCalledTimes(1)
  fireEvent.click(skip)
  act(() => vi.advanceTimersByTime(openingDurationMs))
  expect(onEnd).toHaveBeenCalledTimes(1)
})

it('cancels pending playback when removed', () => {
  const onEnd = vi.fn()
  const { unmount } = render(<WelcomeScene playing onEnd={onEnd} />)
  unmount()
  act(() => vi.advanceTimersByTime(openingDurationMs))
  expect(onEnd).not.toHaveBeenCalled()
})

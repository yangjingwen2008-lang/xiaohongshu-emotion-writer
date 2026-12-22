import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { FileButton } from './FileButton'
import { Select } from './Select'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const options = [{ value: 'a', label: '第一篇' }, { value: 'b', label: '第二篇' }]

it('uses a single native picker when it can style the popup', () => {
  vi.stubGlobal('CSS', { ...globalThis.CSS, supports: () => true })
  const onChange = vi.fn()
  const { rerender } = render(<Select aria-label="文章" options={options} value="a" onChange={onChange} />)
  const select = screen.getByRole('combobox', { name: '文章' })
  expect(select).toBeInstanceOf(HTMLSelectElement)
  fireEvent.change(select, { target: { value: 'b' } })
  expect(onChange).toHaveBeenCalledWith('b')
  rerender(<Select options={[]} emptyLabel="暂无已发布文章" value="" onChange={onChange} />)
  expect(select).toBeDisabled()
  expect(select).toHaveDisplayValue('暂无已发布文章')
})

it('supports keyboard selection, cancellation and outside clicks without a native popup', () => {
  vi.stubGlobal('CSS', { ...globalThis.CSS, supports: () => false })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  const onChange = vi.fn()
  render(<label>文章<Select options={options} value="a" onChange={onChange} /></label>)
  const trigger = screen.getByRole('combobox', { name: '文章' })
  const key = (key: string) => fireEvent.keyDown(trigger, { key })
  fireEvent.click(trigger)
  const list = screen.getByRole('listbox')
  expect(within(list).getByRole('option', { selected: true })).toHaveTextContent('第一篇')
  key('ArrowDown')
  expect(trigger).toHaveAttribute('aria-activedescendant', within(list).getByText('第二篇').id)
  key('Escape')
  expect(trigger).toHaveFocus()
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  key(' ')
  fireEvent.pointerDown(document.body)
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(onChange).not.toHaveBeenCalled()
  key('Enter')
  key('End')
  key('Enter')
  expect(onChange).toHaveBeenCalledExactlyOnceWith('b')
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('option', { name: '第二篇' }))
  expect(onChange).toHaveBeenCalledTimes(2)
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
})

it('opens the OS file chooser with one visible button, supports retries and locks during recognition', () => {
  const onFiles = vi.fn()
  const { container, rerender } = render(<FileButton kind="screenshot" label="上传评论截图" onFiles={onFiles} />)
  const input = container.querySelector('input')!
  const click = vi.spyOn(input, 'click')
  expect(input).not.toBeVisible()
  expect(input.accept).toBe('image/png,image/jpeg')
  expect(input.multiple).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: '上传评论截图' }))
  expect(click).toHaveBeenCalledOnce()
  const files = [new File(['sample'], '评论.png', { type: 'image/png' })]
  fireEvent.change(input, { target: { files: [] } })
  fireEvent.change(input, { target: { files } })
  expect(input.value).toBe('')
  fireEvent.change(input, { target: { files } })
  expect(onFiles).toHaveBeenCalledTimes(2)
  rerender(<FileButton kind="screenshot" label="上传评论截图" busy onFiles={onFiles} />)
  expect(screen.getByRole('button', { name: '正在识别…' })).toBeDisabled()
  expect(input).toBeDisabled()
  rerender(<FileButton kind="article" label="导入文件" onFiles={onFiles} />)
  expect(input.multiple).toBe(true)
  rerender(<FileButton kind="cover" label="替换原图" onFiles={onFiles} />)
  expect(input.multiple).toBe(false)
  expect(input.accept).toContain('image/webp')
})

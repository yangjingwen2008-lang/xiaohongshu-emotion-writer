import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'

function start(waitForSave?: Promise<void>) {
  localStorage.clear()
  let active = 'deepseek'
  const fetch = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/setup/writing')) {
      await waitForSave
      active = JSON.parse(String(options?.body)).provider
    }
    const presets = [
      { id: 'deepseek', label: 'DeepSeek', model: 'deepseek-v4-flash', configured: false },
      { id: 'openai', label: 'OpenAI', model: 'gpt-4o-mini', configured: active === 'openai' },
    ]
    return new Response(JSON.stringify(url.endsWith('/setup/status') ? {
      deepseek_configured: false,
      writing_provider: active,
      writing_configured: active === 'openai',
      writing_providers: presets,
    } : url.endsWith('/setup/writing') ? { saved: true } : []))
  })
  vi.stubGlobal('fetch', fetch)
  render(<App />)
  return fetch
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear() })

it('skips setup, opens the desk without a key, and remembers completion on relaunch', async () => {
  const fetch = start()
  expect(screen.getByRole('heading', { name: '把说不清的，先写下来。' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '跳过引导' }))
  expect(await screen.findByRole('heading', { name: '今天想写什么？' })).toBeVisible()
  expect(screen.getByRole('button', { name: '配置 API Key' })).toBeVisible()
  expect(fetch.mock.calls.some(([input]) => String(input).endsWith('/setup/writing'))).toBe(false)
  cleanup()
  render(<App />)
  expect(await screen.findByRole('heading', { name: '今天想写什么？' })).toBeVisible()
})

it('pages through onboarding and saves only the selected supplier and key', async () => {
  const fetch = start()
  fireEvent.click(screen.getByRole('button', { name: '开始使用' }))
  expect(screen.getByRole('heading', { name: '起笔' })).toHaveFocus()
  expect(screen.getByText('想给很久没联系的人发消息')).toBeVisible()
  expect(screen.getByText('想念，也有点犹豫')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '继续' }))
  expect(screen.getByRole('heading', { name: '成篇' })).toHaveFocus()
  expect(screen.getByText('示例开头')).toBeVisible()
  expect(screen.getByText('打了四个字‘最近好吗’，又删掉了')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '继续' }))
  expect(screen.getByRole('heading', { name: '连接写作服务' })).toHaveFocus()
  fireEvent.change(await screen.findByLabelText('写作服务'), { target: { value: 'openai' } })
  fireEvent.change(screen.getByLabelText('API Key'), { target: { value: 'test-openai-key' } })
  fireEvent.click(screen.getByRole('button', { name: '保存并继续' }))
  expect(await screen.findByRole('heading', { name: '今天想写什么？' })).toHaveFocus()
  const call = fetch.mock.calls.find(([input]) => String(input).endsWith('/setup/writing'))
  expect(JSON.parse(String(call?.[1]?.body))).toEqual({ provider: 'openai', api_key: 'test-openai-key' })
  await waitFor(() => expect(screen.queryByRole('button', { name: '配置 API Key' })).toBeNull())
})

it('can go back to the cover or defer connection without writing a draft or credentials', async () => {
  const fetch = start()
  fireEvent.click(screen.getByRole('button', { name: '开始使用' }))
  fireEvent.click(screen.getByRole('button', { name: '上一步' }))
  expect(screen.getByRole('heading', { name: '把说不清的，先写下来。' })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: '开始使用' }))
  fireEvent.click(screen.getByRole('button', { name: /第 3 步/ }))
  fireEvent.click(screen.getByRole('button', { name: '稍后配置' }))
  fireEvent.click(await screen.findByRole('button', { name: '写下一个念头' }))
  expect(screen.getByLabelText('今日主题')).toHaveValue('')
  expect(screen.getByLabelText('主要情绪')).toHaveValue('')
  expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
})

it('stays on the chosen page if an earlier connection save finishes after going back', async () => {
  let finishSave!: () => void
  start(new Promise<void>(resolve => { finishSave = resolve }))
  fireEvent.click(screen.getByRole('button', { name: '开始使用' }))
  fireEvent.click(screen.getByRole('button', { name: /第 3 步/ }))
  fireEvent.change(await screen.findByLabelText('API Key'), { target: { value: 'test-only' } })
  fireEvent.click(screen.getByRole('button', { name: '保存并继续' }))
  fireEvent.click(screen.getByRole('button', { name: '上一步' }))
  await act(async () => { finishSave() })
  expect(screen.getByRole('heading', { name: '成篇' })).toHaveFocus()
  expect(localStorage.getItem('chaoshi-yuji.opening.v1')).toBeNull()
})

it('previews from settings without resetting either the active tab or the completion record', async () => {
  start()
  fireEvent.click(screen.getByRole('button', { name: '跳过引导' }))
  fireEvent.click(await screen.findByRole('button', { name: '设置' }))
  fireEvent.click(await screen.findByRole('tab', { name: '快捷键与引导' }))
  const replay = screen.getByRole('button', { name: '重播欢迎动画' })
  replay.focus()
  fireEvent.click(replay)
  expect(screen.getByRole('dialog', { name: '重播欢迎动画' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '跳过动画' }))
  expect(replay).toHaveFocus()
  expect(screen.getByRole('tab', { name: '快捷键与引导' })).toHaveAttribute('aria-selected', 'true')
  fireEvent.click(screen.getByRole('button', { name: '重新查看首次引导' }))
  expect(screen.getByRole('button', { name: '开始使用' })).toBeVisible()
  expect(localStorage.getItem('chaoshi-yuji.opening.v1')).toBe('seen')
  fireEvent.click(screen.getByRole('button', { name: '跳过引导' }))
  expect(await screen.findByRole('heading', { name: '今天想写什么？' })).toBeVisible()
})

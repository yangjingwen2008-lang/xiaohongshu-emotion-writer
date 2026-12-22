import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TrendPanel } from './TrendPanel'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function setup(tavily = true, oldServer = false, deepseek = true) {
  let selected = ['社会民生']
  const refresh = vi.fn()
  vi.stubGlobal('fetch', async (input: string, options?: RequestInit) => {
    let data: unknown = []
    if (input.includes('/trends/sections')) {
      if (oldServer) return { ok: false, json: async () => ({ detail: '接口不存在' }) }
      data = { options: ['社会民生', '文化阅读', '校园教育', '科技数码'], selected, limit: 3, deepseek_platforms: ['微博', 'X', '今日头条', '抖音'] }
    }
    if (options?.method === 'POST') expect(input).toMatch(/trends\/refresh$/)
    if (input.includes('/trends/refresh')) {
      selected = JSON.parse(String(options?.body)).sections
      refresh(selected)
    }
    return { ok: true, json: async () => data }
  })
  const settings = vi.fn()
  render(<TrendPanel status={{ deepseek_configured: deepseek, tavily_configured: tavily, deepseek_model: 'test' }}
    onCreated={vi.fn()} onSettings={settings} />)
  return { refresh, settings }
}

it('refreshes all selected sections in one click without a probe or search instructions', async () => {
  const { refresh } = setup()
  const button = (name: string) => screen.getByRole('button', { name })
  await screen.findByText('社会民生')
  expect(button('社会民生')).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(button('清空选择'))
  expect(button('手动刷新')).toBeDisabled()
  for (const name of ['校园教育', '科技数码', '文化阅读']) fireEvent.click(button(name))
  expect(button('社会民生')).toBeDisabled()
  expect(screen.queryByText(/次搜索|近 24 小时|定向搜索|测试四站搜索|定时任务沿用|DeepSeek [＋+] Tavily/)).toBeNull()
  expect(refresh).not.toHaveBeenCalled()
  fireEvent.click(button('文化阅读'))
  fireEvent.click(button('手动刷新'))
  await waitFor(() => expect(refresh).toHaveBeenCalledWith(['校园教育', '科技数码']))
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(await screen.findByRole('button', { name: '手动刷新' })).toBeEnabled()
})

it('refreshes automatically without a separate action when Tavily is absent', async () => {
  const { refresh } = setup(false)
  await screen.findByText('社会民生')
  expect(screen.queryByText(/仅 DeepSeek|未配置 Tavily|测试四站搜索/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '手动刷新' }))
  await waitFor(() => expect(refresh).toHaveBeenCalledWith(['社会民生']))
  expect(refresh).toHaveBeenCalledTimes(1)
})

it('retains a way to connect when the required key is missing', async () => {
  const { settings } = setup(false, false, false)
  fireEvent.click(await screen.findByText('连接设置'))
  expect(settings).toHaveBeenCalledOnce()
  expect(screen.getByText('手动刷新')).toBeDisabled()
})

it('asks for a restart when only the frontend has updated', async () => {
  setup(true, true)
  expect(await screen.findByText(/重新启动字里行间/)).toBeVisible()
  expect(screen.getByText('手动刷新')).toBeDisabled()
})

it('keeps the manual panel inert when folded and preserves unsaved input across toggles', async () => {
  setup()
  const toggle = await screen.findByRole('button', { name: '补充话题或链接' })
  const panel = document.getElementById(toggle.getAttribute('aria-controls')!)
  expect(panel).toHaveAttribute('inert')
  fireEvent.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  expect(panel).not.toHaveAttribute('inert')
  fireEvent.change(screen.getByLabelText('话题或讨论摘要'), { target: { value: '独处的时间' } })
  fireEvent.click(toggle)
  expect(panel).toHaveAttribute('aria-hidden', 'true')
  fireEvent.click(toggle)
  expect(screen.getByLabelText('话题或讨论摘要')).toHaveValue('独处的时间')
})

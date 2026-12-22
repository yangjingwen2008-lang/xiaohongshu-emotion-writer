import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SetupPage } from './SetupPage'

const status = {
  deepseek_configured: true, deepseek_model: 'custom-model', tavily_configured: true,
  writing_provider: 'deepseek', writing_configured: true,
  writing_providers: [
    { id: 'deepseek', label: 'DeepSeek', model: 'custom-model', configured: true },
    { id: 'qwen', label: '通义千问', model: 'qwen-plus', configured: false },
  ],
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('never tests the old Tavily key while changing it or overwrites an edit during a save', async () => {
  let finish!: (response: Response) => void
  const save = new Promise<Response>((resolve) => { finish = resolve })
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ ok: true })).mockReturnValueOnce(save)
  vi.stubGlobal('fetch', fetch)
  const onSaved = vi.fn()
  render(<SetupPage status={status} onSaved={onSaved} />)
  fireEvent.click(screen.getByText('检索服务与 DeepSeek 高级设置'))
  const field = screen.getByLabelText('Tavily API Key')
  const test = screen.getByRole('button', { name: '测试 Tavily' })
  const submit = screen.getByRole('button', { name: '保存配置' })
  fireEvent.click(test)
  expect(await screen.findByText(/连通性测试通过/)).toBeVisible()
  fireEvent.change(field, { target: { value: '  next-search  ' } })
  expect(screen.queryByText(/连通性测试通过/)).toBeNull()
  expect(test).toBeDisabled()
  fireEvent.click(submit)
  expect(field).toBeDisabled()
  expect(submit).toBeDisabled()
  expect(test).toBeDisabled()
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ tavily_api_key: 'next-search', deepseek_model: 'custom-model' })
  await act(async () => finish(Response.json({ saved: true })))
  expect(field).toHaveValue('')
  expect(test).toBeEnabled()
  expect(onSaved).toHaveBeenCalledOnce()
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('clears credentials when switching providers and retains a failed input for correction', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ detail: '请检查密钥' }, { status: 400 }))
  vi.stubGlobal('fetch', fetch)
  render(<SetupPage status={status} onSaved={vi.fn()} />)
  const field = screen.getByLabelText('API Key')
  fireEvent.change(field, { target: { value: 'first-key' } })
  expect(screen.getByRole('button', { name: '测试连接' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('写作服务'), { target: { value: 'qwen' } })
  expect(field).toHaveValue('')
  expect(fireEvent.paste(field, { clipboardData: { getData: () => 'one\ntwo' } })).toBe(false)
  const submit = screen.getByRole('button', { name: '保存写作服务' })
  fireEvent.change(field, { target: { value: '  ' } })
  expect(submit).toBeDisabled()
  fireEvent.change(field, { target: { value: '  next-key ' } })
  fireEvent.click(submit)
  expect(await screen.findByRole('alert')).toHaveTextContent('请检查密钥')
  expect(field).toHaveValue('  next-key ')
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ provider: 'qwen', api_key: 'next-key' })
  expect(submit).toBeEnabled()
})

it('does not carry an entered image key to another address or offer to reuse a stored key there', async () => {
  const config = { enabled: true, base_url: 'https://old.example/v1', model: 'image', timeout_seconds: 180, key_configured: true }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(config)))
  render(<SetupPage focusImageSettings status={status} onSaved={vi.fn()} />)
  const field = await screen.findByLabelText('图像 API 密钥')
  fireEvent.change(field, { target: { value: 'first-key' } })
  fireEvent.change(screen.getByLabelText('图像 API Base URL'), { target: { value: 'https://new.example/v1' } })
  expect(field).toHaveValue('')
  expect(field).toHaveAttribute('placeholder', '本地输入')
})

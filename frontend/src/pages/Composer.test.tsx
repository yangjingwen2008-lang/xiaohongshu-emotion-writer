import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Composer } from './Composer'
import type { Artifact, Content } from '../types'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear() })

it('recovers from a failed draft without reselecting the confirmed detail', async () => {
  const fetch = vi.fn(async (_input: RequestInfo | URL, _options?: RequestInit) => new Response('[]'))
  vi.stubGlobal('fetch', fetch)
  const content: Content = { id: 'sample', theme: '主题', emotion: '情绪', status: 'draft', current_step: 'draft_generation',
    selected_plan_id: 'p1', selected_detail: '已确认细节', updated_at: '2026-09-11T10:00:00Z',
    artifacts: [{ id: 'd1', artifact_type: 'DetailQuestion', step_id: 's1', version: 1, confirmed: true,
      payload: { question: '什么细节？', virtual_details: [] }, created_at: '2026-09-11T10:00:00Z' }] }
  render(<Composer content={content} refresh={vi.fn().mockResolvedValue(undefined)} goHome={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: '重新生成初稿' }))
  await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/contents/sample/workflow/draft', expect.objectContaining({ method: 'POST' })))
  expect(fetch.mock.calls.filter(([, options]) => (options as RequestInit)?.method === 'POST')).toHaveLength(1)
  expect(fetch.mock.calls.some(([path]) => String(path).includes('select-detail'))).toBe(false)
})

it('previews an older version while keeping the active editor and unsaved title intact', async () => {
  const versions = [2, 1].map(version => ({ id: `v${version}`, version, title: '雨声', body_text: `第${version}版正文`, body_html: `<p><strong>第${version}版正文</strong></p>` }))
  let finish!: (response: Response) => void
  const history = new Promise<Response>(resolve => { finish = resolve })
  vi.stubGlobal('fetch', vi.fn(async input => String(input).endsWith('/versions') ? history : new Response('{}')))
  const content: Content = { id: 'version-preview', theme: '雨声', emotion: '释然', status: 'draft', current_step: 'human_edit', updated_at: '',
    artifacts: [{ id: 'draft', artifact_type: 'EssayDraft', step_id: 'draft_generation', version: 1, confirmed: true,
      payload: { title: '雨声', body: '第2版正文' }, created_at: '' }] }
  render(<Composer content={content} refresh={vi.fn()} goHome={vi.fn()} />)
  expect(screen.getByText('正在读取已保存的文稿…')).toBeVisible()
  expect(screen.queryByRole('textbox', { name: '文章正文' })).toBeNull()
  await act(async () => finish(new Response(JSON.stringify(versions))))
  const body = await screen.findByRole('textbox', { name: '文章正文' })
  const title = screen.getByRole('textbox', { name: '文章标题' })
  fireEvent.change(title, { target: { value: '还在写的标题' } })
  fireEvent.click(await screen.findByText('版本历史'))
  fireEvent.change(screen.getByLabelText('预览已保存版本'), { target: { value: 'v1' } })
  const preview = screen.getByRole('article', { name: '第 1 版文稿预览' })
  await waitFor(() => expect(preview.querySelector('strong')).toHaveTextContent('第1版正文'))
  expect(screen.getByRole('textbox', { name: '文章正文' })).toBe(body)
  expect(body).toHaveTextContent('第2版正文')
  expect(title).toHaveValue('还在写的标题')
  expect(screen.getByRole('button', { name: '保存新版本' })).toBeEnabled()
})

it('explains a plan-selection step with no plans attached to this article', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('[]')))
  const content: Content = { id: 'empty-plans', theme: '雨', emotion: '期待', status: 'draft', current_step: 'plan_selection', updated_at: '' }
  render(<Composer content={content} refresh={vi.fn()} goHome={vi.fn()} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('没有保存在这篇草稿中')
  const generate = screen.getByRole('button', { name: '生成三个方案' })
  expect(generate).toHaveAttribute('data-state', 'error')
  expect(generate).toBeEnabled()
})


it('loads versions only after a draft exists and recovers a committed selection after a provider failure', async () => {
  const refresh = vi.fn().mockResolvedValue(undefined)
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ id: 'selected' }))
    .mockResolvedValueOnce(Response.json({ detail: '生成失败' }, { status: 502 }))
  vi.stubGlobal('fetch', fetch)
  const content: Content = { id: 'story', theme: '雨', emotion: '平静', status: 'draft', current_step: 'plan_selection',
    updated_at: '', artifacts: [{ id: 'plans', artifact_type: 'NarrativePlanSet', step_id: 's', version: 1,
      confirmed: false, payload: { plans: [{ plan_id: 'p1', scenes: ['车站'] }] }, created_at: '' }] }
  render(<Composer content={content} refresh={refresh} goHome={vi.fn()} />)
  expect(fetch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '选择这个方案' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('生成失败')
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/contents/story/workflow/select-plan', '/api/contents/story/workflow/detail-question',
  ])
  expect(refresh).toHaveBeenCalledOnce()
})

function artifact(artifact_type: string, payload: Record<string, unknown>): Artifact {
  return { id: artifact_type, artifact_type, payload, step_id: '', created_at: '', version: 1, confirmed: true }
}
const planning: Content = {
  id: 'rain', theme: '晚归', emotion: '安静', extra_requirements: '只写一个场景', updated_at: '',
  status: 'draft', current_step: 'detail_enrichment', selected_plan_id: 'p1',
  artifacts: [
    artifact('NarrativePlanSet', { plans: ['p1', 'p2'].map(plan_id => ({ plan_id, title: plan_id, scenes: ['车站'] })) }),
    artifact('DetailQuestion', { question: '看见了什么？', virtual_details: ['灯光', '雨水'] }),
  ],
}
const written: Content = {
  ...planning, current_step: 'human_edit', selected_detail: '路灯',
  artifacts: [...planning.artifacts!, artifact('SelectedDetail', { mode: 'real', detail: '路灯' }),
    artifact('EssayDraft', { title: '一盏灯', body: '回家路上。' })],
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const active = () => screen.getByRole('list', { name: '创作步骤' }).querySelector('[aria-current="step"]')

it('walks all the way back to a prefilled idea and forward without requests or losing a half-written detail', () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const goHome = vi.fn()
  render(<Composer content={planning} refresh={vi.fn()} goHome={goHome} />)
  fireEvent.change(screen.getByLabelText('真实细节'), { target: { value: '车票上…' } })
  click('上一步')
  expect(active()).toHaveTextContent('选择入口')
  click('上一步')
  expect(active()).toHaveTextContent('生成方案')
  click('上一步')
  expect(screen.getByLabelText('今日主题')).toHaveValue('晚归')
  expect(screen.getByLabelText('主要情绪')).toHaveValue('安静')
  expect(screen.getByLabelText('补充要求（可选）')).toHaveValue('只写一个场景')
  expect(screen.queryByRole('button', { name: '上一步' })).toBeNull()
  click('下一步')
  click('查看已有方案')
  click('沿用这个方案')
  expect(active()).toHaveTextContent('补充细节')
  expect(screen.getByLabelText('真实细节')).toHaveValue('车票上…')
  expect(fetch).not.toHaveBeenCalled()
  expect(goHome).not.toHaveBeenCalled()
})

it('edits the idea of an unfinished article in place only on save', async () => {
  const fetch = vi.fn(async () => Response.json({}))
  vi.stubGlobal('fetch', fetch)
  const refresh = vi.fn()
  render(<Composer content={{ ...planning, artifacts: [], selected_plan_id: undefined, current_step: 'idea_intake' }}
    refresh={refresh} goHome={vi.fn()} />)
  click('上一步')
  fireEvent.change(screen.getByLabelText('今日主题'), { target: { value: '回家' } })
  expect(fetch).not.toHaveBeenCalled()
  click('保存并继续')
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
  expect(fetch).toHaveBeenCalledWith('/api/contents/rain/idea', expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({ theme: '回家', emotion: '安静', extra_requirements: '只写一个场景' }),
  }))
  expect(active()).toHaveTextContent('生成方案')
  expect(fetch).toHaveBeenCalledOnce()
})

it('locks step navigation during generation and allows a different plan after going back', async () => {
  let finish!: (value: Response) => void
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({})).mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve }))
  vi.stubGlobal('fetch', fetch)
  render(<Composer content={planning} refresh={vi.fn()} goHome={vi.fn()} />)
  click('上一步')
  click('选择这个方案')
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  expect(screen.getByRole('button', { name: '上一步' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '下一步' })).toBeDisabled()
  expect(fetch.mock.calls[0][1].body).toBe(JSON.stringify({ plan_id: 'p2' }))
  expect(fetch.mock.calls[1][0]).toBe('/api/contents/rain/workflow/detail-question')
  await act(async () => finish(Response.json({})))
  expect(active()).toHaveTextContent('补充细节')
})

it('keeps live editor state when reviewing previous choices and blocks a fork with unsaved changes', async () => {
  const fetch = vi.fn(async (path: RequestInfo | URL, _options?: RequestInit) => Response.json(String(path).endsWith('/versions') ? [] : {}))
  vi.stubGlobal('fetch', fetch)
  render(<Composer content={written} refresh={vi.fn()} goHome={vi.fn()} onBranch={vi.fn()} />)
  const body = await screen.findByRole('textbox', { name: '文章正文' })
  fireEvent.change(screen.getByLabelText('文章标题'), { target: { value: '尚未保存的标题' } })
  click('上一步')
  expect(active()).toHaveTextContent('补充细节')
  expect(screen.getByLabelText('真实细节')).toHaveValue('路灯')
  expect(screen.getByRole('button', { name: '灯光' })).toBeDisabled()
  expect(body).not.toBeVisible()
  fireEvent.keyDown(window, { key: 's', ctrlKey: true })
  click('下一步')
  expect(screen.getByRole('textbox', { name: '文章正文' })).toBe(body)
  expect(screen.getByLabelText('文章标题')).toHaveValue('尚未保存的标题')
  expect(screen.getByRole('button', { name: '保存新版本' })).toBeEnabled()
  expect(fetch.mock.calls.some(([, options]) => !!options?.method)).toBe(false)
})

it('confirms changes to saved work, retries failed generation on the new article and leaves the original alone', async () => {
  const fetch = vi.fn(async (path: RequestInfo | URL, _options?: RequestInit) => {
    if (String(path).endsWith('/branch')) return Response.json({ id: 'copy' })
    if (String(path).endsWith('/draft')) return Response.json({ detail: '写作超时' }, { status: 502 })
    return Response.json(String(path).endsWith('/versions') ? [] : {})
  })
  vi.stubGlobal('fetch', fetch)
  const onBranch = vi.fn()
  render(<Composer content={written} refresh={vi.fn()} goHome={vi.fn()} onBranch={onBranch} />)
  await screen.findByRole('textbox', { name: '文章正文' })
  click('上一步')
  click('雨水')
  click('取消')
  expect(fetch.mock.calls.some(([, options]) => !!options?.method)).toBe(false)
  click('灯光')
  click('另起一稿')
  await waitFor(() => expect(onBranch).toHaveBeenCalledWith({ id: 'copy' }, '写作超时'))
  expect(fetch.mock.calls.filter(([, options]) => !!options?.method).map(([path]) => path)).toEqual([
    '/api/contents/rain/workflow/branch', '/api/contents/copy/workflow/draft',
  ])
})

it('returns from export to editing without losing the publication form or changing review status', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([])))
  render(<Composer content={{ ...written, current_step: 'review_submission', status: 'pending_review' }} refresh={vi.fn()} goHome={vi.fn()} />)
  const url = 'https://www.xiaohongshu.com/explore/test'
  fireEvent.change(screen.getByLabelText('小红书笔记链接'), { target: { value: url } })
  click('上一步')
  expect(active()).toHaveTextContent('编辑与检查')
  expect(screen.queryByLabelText('小红书笔记链接')).toBeNull()
  await screen.findByRole('textbox', { name: '文章正文' })
  click('下一步')
  expect(active()).toHaveTextContent('导出与记录')
  expect(screen.getByLabelText('小红书笔记链接')).toHaveValue(url)
})

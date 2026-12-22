import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { AnalyticsPage } from './AnalyticsPage'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const articles = ['第一篇', '第二篇'].map((final_title, index) => ({
  id: 'p' + index, final_title, published_at: '2026-09-01', final_tags: [], snapshots: [],
}))

it('loads the overview once and ignores late comments after switching articles', async () => {
  const paths: string[] = []
  let finish!: (response: Response) => void
  const first = new Promise<Response>(resolve => { finish = resolve })
  const comment = (text: string) => ({ id: text, comment_text: text, reply_suggestions: [] })
  vi.stubGlobal('fetch', async (path: string) => {
    paths.push(path)
    if (path === '/api/publications') return Response.json(articles)
    if (path === '/api/publications/p0/comments') return first
    if (path === '/api/publications/p1/comments') return Response.json([comment('第二篇留言')])
    return Response.json([])
  })
  render(<StrictMode><AnalyticsPage /></StrictMode>)
  await waitFor(() => expect(paths).toContain('/api/publications/p0/comments'))
  fireEvent.change(screen.getByLabelText('选择评论所属文章'), { target: { value: 'p1' } })
  expect(await screen.findByText('第二篇留言')).toBeVisible()
  await act(async () => finish(Response.json([comment('第一篇留言')])))
  expect(screen.queryByText('第一篇留言')).toBeNull()
  expect(screen.getByText('第二篇留言')).toBeVisible()
  expect(paths.filter(path => path === '/api/publications')).toHaveLength(1)
  expect(paths).toHaveLength(7)
})

it('keeps the two publication choices independent and confirms the comment batch against the right article', async () => {
  const posts: { path: string, body: unknown }[] = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (init.method === 'POST') posts.push({ path, body: JSON.parse(String(init.body)) })
    return Response.json(path === '/api/publications' ? articles : [])
  })
  render(<AnalyticsPage />)
  const editor = await screen.findByRole('textbox', { name: '评论文字' })
  fireEvent.change(screen.getByLabelText('选择评论所属文章'), { target: { value: 'p1' } })
  expect(screen.getByLabelText('选择单篇复盘文章')).toHaveValue('p0')
  fireEvent.change(editor, { target: { value: '全部评论\n小雨：有同感\n\n2小时前\n谢谢分享' } })
  expect(screen.getByText('2 / 50 条')).toBeVisible()
  const save = screen.getByRole('button', { name: '保存多条评论' })
  expect(save).toBeDisabled()
  fireEvent.click(screen.getByLabelText('已核对评论文字和昵称'))
  fireEvent.click(save)
  await waitFor(() => expect(editor).toHaveValue(''))
  expect(posts).toEqual([{ path: '/api/publications/p1/comments', body: {
    confirm: true, comments: [{ author_label: '小雨', text: '有同感' }, { author_label: null, text: '谢谢分享' }],
  } }])
})

it('keeps a failed snapshot editable and converts percentages once on retry', async () => {
  const posts: unknown[] = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (path === '/api/publications') return Response.json(articles)
    if (path === '/api/publications/p0/snapshots') {
      posts.push(JSON.parse(String(init.body)))
      if (posts.length === 1) return Response.json({ detail: '保存失败' }, { status: 400 })
    }
    return Response.json([])
  })
  render(<AnalyticsPage />)
  fireEvent.click((await screen.findAllByRole('button', { name: '录入或更新数据' }))[0])
  fireEvent.click(screen.getByRole('button', { name: '第 3 天' }))
  fireEvent.change(screen.getByLabelText('完读率 %'), { target: { value: '62.5' } })
  fireEvent.change(screen.getByLabelText('浏览量'), { target: { value: '1200' } })
  fireEvent.click(screen.getByLabelText('已核对录入的数据'))
  const save = screen.getByRole('button', { name: '保存独立快照' })
  fireEvent.click(save)
  expect(await screen.findByText('保存失败')).toBeVisible()
  expect(screen.getByLabelText('完读率 %')).toHaveValue(62.5)
  expect(save).toBeEnabled()
  fireEvent.click(save)
  await waitFor(() => expect(screen.queryByLabelText('完读率 %')).toBeNull())
  const expected = { day_offset: 3, metrics: { completion_rate: 0.625, views: 1200 }, note: null, confirm: true }
  expect(posts).toEqual([expected, expected])
})

it('shows recognition progress only on the active upload and allows checking the result', async () => {
  const run = {
    id: 'screenshot', status: 'pending_confirmation', original_filename: '评论.png',
    engine_metadata: { publication_id: 'p0', suggested_comments: [{ author_label: '小雨', text: '喜欢这段' }] },
  }
  let ready = false
  let complete!: () => void
  const wait = new Promise<void>(resolve => { complete = resolve })
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (path === '/api/publications') return Response.json(articles)
    if (path === '/api/ocr/comments') {
      expect((init.body as FormData).get('publication_id')).toBe('p0')
      await wait
      ready = true
      return Response.json(run)
    }
    return Response.json(ready && path === '/api/ocr/runs?purpose=comments' ? [run] : [])
  })
  const { container } = render(<AnalyticsPage />)
  const button = await screen.findByRole('button', { name: '上传评论截图' })
  const file = new File(['test'], '评论.png', { type: 'image/png' })
  fireEvent.change(screen.getByLabelText('上传评论截图'), { target: { files: [file] } })
  expect(button).toHaveAttribute('aria-busy', 'true')
  expect(container.querySelectorAll('.spin')).toHaveLength(1)
  expect(screen.getByLabelText('选择评论所属文章')).toBeDisabled()
  complete()
  expect(await screen.findByText('评论.png')).toBeVisible()
  expect(screen.getByRole('textbox', { name: '评论文字' })).toHaveValue('小雨：喜欢这段')
  expect(screen.getByRole('button', { name: '确认评论并删除截图' })).toBeDisabled()
  expect(screen.queryByRole('button', { name: '上传评论截图' })).toBeNull()
})

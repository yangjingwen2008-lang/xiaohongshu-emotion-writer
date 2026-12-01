import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ArchiveContext } from '../lib/archive'
import { StyleTrainingPage } from './StyleTrainingPage'
import { OcrSettingsPanel } from '../components/OcrSettingsPanel'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('appends multiple files in order, keeps failed imports separate and trains the edited text in the active archive', async () => {
  const imports: string[] = []
  const analyses: string[] = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/api/style-training/import?archive=archive-a') {
      if (!(init?.body instanceof FormData)) throw new Error('Expected a multipart upload')
      const file = init.body.get('file') as File
      imports.push(file.name)
      if (file.name === '损坏.doc') return Response.json({ detail: '文件已损坏' }, { status: 422 })
      return Response.json({ text: file.name === '前页.jpg' ? '雨落在窗台。' : '天亮了。' })
    }
    if (url === '/api/style-training/analyze?archive=archive-a') {
      analyses.push(JSON.parse(String(init?.body)).article)
      return Response.json({})
    }
    return Response.json(url.includes('/profile?') ? { version: 1, rules: {} } : [])
  })
  vi.stubGlobal('fetch', fetcher)
  render(<ArchiveContext.Provider value="archive-a"><StyleTrainingPage section="training"
    onSection={vi.fn()} onRename={vi.fn()} onCreate={vi.fn()} /></ArchiveContext.Provider>)
  const article = screen.getByLabelText('参考文章')
  fireEvent.change(article, { target: { value: '现有段落。' } })
  const files = ['前页.jpg', '损坏.doc', '后页.docx'].map((name) => new File(['content'], name))
  fireEvent.change(screen.getByLabelText('选择文章文件'), { target: { files } })
  expect(await screen.findByText('已导入 2 个文件')).toBeVisible()
  expect(screen.getByRole('alert')).toHaveTextContent('损坏.doc：文件已损坏')
  expect(article).toHaveValue('现有段落。\n\n雨落在窗台。\n\n天亮了。')
  expect(imports).toEqual(files.map((f) => f.name))
  expect(analyses).toEqual([])
  const button = screen.getByRole('button', { name: '提取风格特征' })
  expect(button).toBeDisabled()
  fireEvent.change(article, { target: { value: '雨'.repeat(20001) } })
  expect(button).toBeDisabled()
  const edited = '我听见雨声。'.repeat(40)
  fireEvent.change(article, { target: { value: edited } })
  fireEvent.click(button)
  await waitFor(() => expect(analyses).toEqual([edited]))
})

it('tests an unsaved visual model separately from saving and restores stored tool details', async () => {
  const local = { mode: 'windows', base_url: '', model: '', key_configured: false }
  const profile = { mode: 'anthropic', base_url: 'http://127.0.0.1:9123/v1', model: 'reader', key_configured: true }
  const actions: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') {
      expect(JSON.parse(String(init.body))).toEqual({ mode: profile.mode, base_url: profile.base_url, model: 'reader', api_key: null })
      actions.push(String(input))
      return Response.json(String(input).endsWith('/test') ? { text: 'OCR 2468' } : profile)
    }
    return Response.json({ ...local, profiles: { anthropic: profile } })
  }))
  render(<OcrSettingsPanel />)
  fireEvent.change(await screen.findByLabelText('识别工具'), { target: { value: 'anthropic' } })
  expect(screen.getByLabelText('视觉模型名称')).toHaveValue('reader')
  expect(screen.getByLabelText('识别 API 密钥')).toHaveValue('')
  fireEvent.click(screen.getByRole('button', { name: '测试图片识别' }))
  expect(await screen.findByText('样图识别成功 · OCR 2468')).toBeVisible()
  expect(actions).toEqual(['/api/setup/ocr/test'])
  fireEvent.click(screen.getByRole('button', { name: '保存识别配置' }))
  expect(await screen.findByText('识别配置已保存。')).toBeVisible()
  expect(actions).toEqual(['/api/setup/ocr/test', '/api/setup/ocr'])
})

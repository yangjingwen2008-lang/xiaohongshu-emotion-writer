import type { OcrRun } from '../types'

const ratios = new Set(['completion_rate', 'follower_view_ratio', 'non_follower_view_ratio'])

export function metricsFromOcr(run: OcrRun) {
  const parsed = run.engine_metadata?.parsed_metrics || {}
  return Object.fromEntries(Object.entries(parsed).map(([key, value]) =>
    [key, String(ratios.has(key) ? Number(value) * 100 : value)]))
}

export function payloadMetrics(metrics: Record<string, string>) {
  return Object.fromEntries(Object.entries(metrics)
    .filter(([, value]) => value !== '')
    .map(([key, value]) => [key, ratios.has(key) ? Number(value) / 100 : Number(value)]))
}

export function parseCommentBatch(value: string) {
  const sectionHeaders = new Set(['评论区', '全部评论', '最新评论', '评论'])
  return value.split(/\r?\n/)
    .map((line) => line.replace(/^[\s•·●○\-*—]+/, '').trim())
    .filter((line) => line && !sectionHeaders.has(line) && !/^(?:\d+\s*)?(?:秒|分钟|小时|天|周|月|年)前$/.test(line))
    .map((line) => {
      const match = line.match(/^([^：:]{1,20})[：:]\s*(.+)$/)
      return match ? { author_label: match[1].trim(), text: match[2].trim() } : { author_label: null, text: line }
    })
}

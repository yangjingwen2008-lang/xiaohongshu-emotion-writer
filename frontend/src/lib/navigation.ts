import { BarChart3, BookOpen, Compass, FileText, Settings } from 'lucide-react'

export const navigationItems = [
  ['home', Compass, '工作台'],
  ['drafts', FileText, '内容库'],
  ['style', BookOpen, '风格训练'],
  ['analytics', BarChart3, '复盘'],
  ['settings', Settings, '设置'],
] as const

export const pageTitles: Record<string, string> = { composer: '创作' }
for (const [id, , label] of navigationItems) pageTitles[id] = label

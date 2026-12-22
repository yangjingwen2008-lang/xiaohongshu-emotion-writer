export function IdeaFields({ busy, theme, setTheme, emotion, setEmotion, extra, setExtra }: {
  busy: boolean
  theme: string; setTheme: (value: string) => void
  emotion: string; setEmotion: (value: string) => void
  extra: string; setExtra: (value: string) => void
}) {
  return <>
    <label>今日主题<input autoFocus required disabled={busy} maxLength={240} value={theme} onChange={e => setTheme(e.target.value)} placeholder="例如：分开以后，我开始绕开那条街" /></label>
    <label>主要情绪<input required disabled={busy} maxLength={120} value={emotion} onChange={e => setEmotion(e.target.value)} placeholder="例如：延迟性痛感、依恋、羞耻" /></label>
    <label>补充要求（可选）<textarea disabled={busy} maxLength={2000} value={extra} onChange={e => setExtra(e.target.value)} placeholder="不想出现的意象、希望保留的语气……" /></label>
  </>
}

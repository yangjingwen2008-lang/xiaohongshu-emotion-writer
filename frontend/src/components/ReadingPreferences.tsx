import { RangeInput } from './RangeInput'
import { Select } from './Select'
import { defaults, usePreferences, paperStyle, type Preferences } from '../lib/preferences'

export function ReadingPreferences({ preview = true }: { preview?: boolean }) {
  const [prefs, setPrefs] = usePreferences()
  function change<K extends keyof Preferences>(key: K, value: Preferences[K]) { setPrefs((p) => ({ ...p, [key]: value })) }
  return <div className="reading-preferences">
    <div className="preference-fields">
      <label>正文字体<Select value={prefs.font} onChange={value => change('font', value as Preferences['font'])}
        options={[{ value: 'serif', label: '宋体 · 随笔' }, { value: 'sans', label: '黑体 · 清晰' }]} /></label>
      <label>正文字号 · {prefs.fontSize}px<RangeInput min={14} max={24} step={1} value={prefs.fontSize} onChange={value => change('fontSize', value)} /></label>
      <label>正文行距<Select value={prefs.lineHeight} onChange={value => change('lineHeight', Number(value))}
        options={[1.7, 1.9, 2.1, 2.3].map(value => ({ value, label: value + ' 倍' }))} /></label>
      <label>文章宽度<Select value={prefs.width} onChange={value => change('width', value as Preferences['width'])}
        options={[{ value: 'standard', label: '标准' }, { value: 'wide', label: '宽幅' }]} /></label>
      <label>编辑纸色<Select value={prefs.paper} onChange={value => change('paper', value as Preferences['paper'])}
        options={[{ value: 'white', label: '素白' }, { value: 'warm', label: '暖纸' }, { value: 'night', label: '夜读' }]} /></label>
    </div>
    {preview && <div role="group" aria-label="排版预览" className="prose-preview paper-surface" data-paper={prefs.paper} style={paperStyle(prefs)}><p>雨停以后，我把窗户推开了一点。街上的声音慢慢进来，刚才没有写完的话，也终于有了下一句。</p></div>}
    <button type="button" className="text-button" onClick={() => setPrefs((p) => ({ ...p, font: defaults.font, fontSize: defaults.fontSize, lineHeight: defaults.lineHeight, width: defaults.width, paper: defaults.paper }))}>恢复默认排版</button>
  </div>
}

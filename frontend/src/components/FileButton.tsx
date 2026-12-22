import { useRef } from 'react'
import { FileUp, ImageUp, LoaderCircle } from 'lucide-react'

const fileTypes = {
  screenshot: { accept: 'image/png,image/jpeg', formats: 'PNG、JPEG', pending: '正在识别…', icon: ImageUp },
  cover: { accept: 'image/png,image/jpeg,image/webp', formats: 'PNG、JPEG、WebP', pending: '正在上传…', icon: ImageUp },
  article: { accept: '.doc,.docx,.txt,.md,.pdf,.png,.jpg,.jpeg,.jepg', formats: 'Word、TXT、Markdown、PDF、PNG、JPEG', pending: '正在导入…', icon: FileUp },
}

type Props = {
  kind: keyof typeof fileTypes
  label: string
  inputLabel?: string
  disabled?: boolean
  busy?: boolean
  onFiles: (files: File[]) => void
}

/** Keep the platform file chooser, with one keyboard-accessible trigger on the page. */
export function FileButton({ kind, label, inputLabel = label, disabled, busy, onFiles }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const { accept, formats, pending, icon: Icon } = fileTypes[kind]
  return <>
    <input hidden ref={input} type="file" aria-label={inputLabel} accept={accept} multiple={kind === 'article'}
      disabled={disabled || busy} onChange={event => {
        const files = Array.from(event.currentTarget.files ?? [])
        // A failed upload can be retried with the same file.
        event.currentTarget.value = ''
        if (files.length) onFiles(files)
      }} />
    <button type="button" className="ghost file-button" title={`支持 ${formats}`} disabled={disabled || busy}
      aria-busy={!!busy} onClick={() => input.current?.click()}>
      {busy ? <LoaderCircle className="spin" size={17} aria-hidden="true" /> : <Icon size={18} strokeWidth={1.8} aria-hidden="true" />}
      <span aria-live="polite">{busy ? pending : label}</span>
    </button>
  </>
}

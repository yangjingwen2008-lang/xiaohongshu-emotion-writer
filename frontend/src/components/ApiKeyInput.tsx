import type { ComponentProps } from 'react'

type Props = Pick<ComponentProps<'input'>, 'disabled' | 'required' | 'placeholder'> & {
  value: string
  onChange: (value: string) => void
}

export function ApiKeyInput({ value, onChange, ...props }: Props) {
  // Let the API reject an overlong key instead of silently truncating a paste with maxLength.
  return <input {...props} type="password" autoComplete="new-password" spellCheck={false}
    autoCapitalize="none" value={value} onChange={(event) => onChange(event.target.value)}
    onPaste={(event) => {
      // A password input otherwise concatenates multiple lines into one plausible-looking key.
      if (/[\r\n]/.test(event.clipboardData.getData('text').trim())) {
        event.preventDefault()
        const field = event.currentTarget
        field.setCustomValidity('请一次只粘贴一行 API Key。')
        field.reportValidity()
        field.setCustomValidity('')
      }
    }} />
}

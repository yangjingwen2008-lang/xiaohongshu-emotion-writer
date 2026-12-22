import type { CSSProperties } from 'react'

type Props = {
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
}

export function RangeInput({ min, max, step, value, onChange }: Props) {
  const progress = Math.min(1, Math.max(0, (value - min) / (max - min)))
  return <input type="range" min={min} max={max} step={step} value={value}
    style={{ '--progress': progress * 100 + '%' } as CSSProperties}
    onChange={event => onChange(event.currentTarget.valueAsNumber)} />
}

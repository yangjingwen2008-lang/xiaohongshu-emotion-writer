import pageBloom from '../assets/page-bloom.svg'

export function RainMark({ className = '' }: { className?: string }) {
  return <img className={`rain-mark ${className}`} src={pageBloom} width="36" height="36"
    alt="" aria-hidden="true" draggable={false} />
}

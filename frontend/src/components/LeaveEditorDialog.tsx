import { useRef } from 'react'
import { useModalDialog } from '../lib/useModalDialog'

export function LeaveEditorDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const stay = useRef<HTMLButtonElement>(null)
  const { ref, close, cancel } = useModalDialog(onStay, stay)
  return <dialog className="leave-dialog" ref={ref} aria-labelledby="leave-title" aria-describedby="leave-description" onCancel={cancel}>
    <h2 id="leave-title">这篇文章还有未保存的修改</h2>
    <p id="leave-description">修改尚未保存为正式版本。你可以继续编辑，保存新版本后再离开。</p>
    <div className="settings-actions"><button ref={stay} className="primary" onClick={() => close()}>继续编辑</button><button className="ghost" onClick={() => close(onLeave)}>仍然离开</button></div>
  </dialog>
}

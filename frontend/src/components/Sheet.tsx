import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export const Sheet = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={title} className="sheet" onCancel={e => { e.preventDefault(); onClose() }}>
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-2xl font-bold text-brand-text">{title}</h2>
        <button type="button" className="p-2 text-brand-muted" aria-label="Cerrar" onClick={onClose}><X /></button>
      </div>
      {children}
    </dialog>
  )
}

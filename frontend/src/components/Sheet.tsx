import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { t } from '../lib/i18n'

export const Sheet = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    dialog?.focus() // si no, el foco va al botón de cerrar
    // En iPhone el teclado tapa la hoja en vez de encogerla: se sube lo que ocupa.
    const viewport = window.visualViewport
    const fit = () => {
      if (!viewport || !dialog) return
      const keyboard = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      const open = keyboard > 100 && viewport.scale === 1
      dialog.style.setProperty('--keyboard', open ? `${keyboard}px` : '0px')
      if (open) document.activeElement?.scrollIntoView({ block: 'center' })
    }
    viewport?.addEventListener('resize', fit)
    return () => {
      viewport?.removeEventListener('resize', fit)
      dialog?.close()
    }
  }, [])
  return (
    <dialog ref={ref} aria-label={title} className="sheet" tabIndex={-1} onCancel={e => { e.preventDefault(); onClose() }}
      // Tocar fuera cierra, salvo si hay un formulario a medias.
      onClick={e => { if (e.target === e.currentTarget && !e.currentTarget.querySelector('form')) onClose() }}>
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-2xl font-bold text-brand-text">{title}</h2>
        <button type="button" className="p-2.5 rounded-full bg-brand-primary text-brand-muted" aria-label={t('Cerrar')} onClick={onClose}><X /></button>
      </div>
      {children}
    </dialog>
  )
}

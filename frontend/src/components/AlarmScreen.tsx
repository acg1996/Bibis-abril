import { useEffect, useRef } from 'react'
import { AlarmClock } from 'lucide-react'
import { t } from '../lib/i18n'

/** Es un diálogo modal para quedar por encima de cualquier formulario abierto. */
export const AlarmScreen = ({ name, error, onStop }: { name: string; error: string; onStop: () => void }) => {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={t('Alarma de la toma')} className="alarm-screen" onCancel={e => e.preventDefault()}>
      <AlarmClock size={96} className="animate-bounce" />
      <p className="text-4xl font-bold">{t('¡Toca la toma, {0}!', name)}</p>
      {error && <p role="alert">{error}</p>}
      <button autoFocus className="btn-secondary text-brand-text text-2xl px-10 py-5" onClick={onStop}>{t('Parar alarma')}</button>
    </dialog>
  )
}

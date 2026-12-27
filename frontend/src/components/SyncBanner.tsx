import { useSyncExternalStore } from 'react'
import { errorText } from '../lib/db'
import { plural, t } from '../lib/i18n'
import { dropChange, getChanges, retryChange, retryNow, subscribeChanges, type Change } from '../lib/offline'
import { formatWhen } from '../utils/dateHelpers'

const NAMES: Record<Change['table'], string> = {
  feedings: t('una toma'), vitamin_d: t('la vitamina D'), events: t('un registro'), illnesses: t('un episodio'), medications: t('una medicina'),
  appointments: t('una cita'), vaccines: t('una vacuna'), shopping_items: t('algo de la compra'), babies: t('la ficha'),
}
const KINDS: Record<string, string> = {
  diaper: t('un pañal'), sleep: t('un sueño'), bath: t('un baño'), medicine: t('una dosis'), temperature: t('una temperatura'), symptom: t('un síntoma'), growth: t('unas medidas'), milestone: t('un hito'),
}
const ACTIONS: Record<Change['op'], string> = { insert: t('Añadir'), update: t('Cambiar'), delete: t('Borrar') }

/** Avisa de que se trabaja sin conexión y de lo que la base de datos no ha aceptado. */
export const SyncBanner = ({ offline, onRetry }: { offline: boolean; onRetry: () => void }) => {
  const changes = useSyncExternalStore(subscribeChanges, getChanges)
  const rejected = changes.filter(change => change.error)
  const waiting = changes.length - rejected.length
  const retry = () => { retryNow(); onRetry() }

  return (
    <>
      {(offline || waiting > 0) && (
        <div role="status" className="max-w-md mx-auto px-4 pt-2 flex items-center gap-3 text-sm">
          <p className="flex-1">
            <strong>{offline ? t('Sin conexión.') : t('Enviando...')}</strong>{' '}
            {waiting > 0
              ? plural(waiting, t('Hay 1 cambio guardado en el móvil: se enviará solo.'), t('Hay {0} cambios guardados en el móvil: se enviarán solos.', waiting))
              : t('Puedes seguir apuntando.')}
          </p>
          <button className="btn-small btn-quiet" onClick={retry}>{t('Reintentar')}</button>
        </div>
      )}
      {rejected.map(change => (
        <div key={change.key} role="alert" className="max-w-md mx-auto px-4 pt-2">
          <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-sm">
            <p><strong>{t('No se pudo enviar:')}</strong> {ACTIONS[change.op].toLowerCase()} {KINDS[String(change.row.kind)] ?? NAMES[change.table]} ({formatWhen(change.at)})</p>
            <p className="text-red-700 mb-2">{errorText({ code: change.error })}</p>
            <div className="flex gap-2">
              <button className="btn-small btn-quiet" onClick={() => { retryChange(change.key); retry() }}>{t('Reintentar')}</button>
              <button className="btn-small btn-quiet" onClick={() => { if (window.confirm(t('¿Descartar este cambio? No se guardará.'))) dropChange(change.key) }}>{t('Descartar')}</button>
            </div>
          </div>
        </div>
      ))}
    </>
  )
}

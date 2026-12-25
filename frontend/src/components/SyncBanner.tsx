import { useSyncExternalStore } from 'react'
import { errorText } from '../lib/db'
import { dropChange, getChanges, retryChange, retryNow, subscribeChanges, type Change } from '../lib/offline'
import { formatWhen } from '../utils/dateHelpers'

const NAMES: Record<Change['table'], string> = {
  feedings: 'una toma', vitamin_d: 'la vitamina D', events: 'un registro', illnesses: 'un episodio', medications: 'una medicina',
  appointments: 'una cita', vaccines: 'una vacuna', shopping_items: 'algo de la compra', baby_profile: 'la ficha',
}
const KINDS: Record<string, string> = {
  diaper: 'un pañal', sleep: 'un sueño', bath: 'un baño', medicine: 'una dosis', temperature: 'una temperatura', symptom: 'un síntoma', growth: 'unas medidas', milestone: 'un hito',
}
const ACTIONS: Record<Change['op'], string> = { insert: 'Añadir', update: 'Cambiar', delete: 'Borrar' }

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
            <strong>{offline ? 'Sin conexión. ' : 'Enviando... '}</strong>
            {waiting > 0
              ? `${waiting === 1 ? '1 cambio guardado' : `${waiting} cambios guardados`} en el móvil: se ${waiting === 1 ? 'enviará solo' : 'enviarán solos'}.`
              : 'Puedes seguir apuntando.'}
          </p>
          <button className="btn-small btn-quiet" onClick={retry}>Reintentar</button>
        </div>
      )}
      {rejected.map(change => (
        <div key={change.key} role="alert" className="max-w-md mx-auto px-4 pt-2">
          <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-sm">
            <p><strong>No se pudo enviar:</strong> {ACTIONS[change.op].toLowerCase()} {KINDS[String(change.row.kind)] ?? NAMES[change.table]} ({formatWhen(change.at)})</p>
            <p className="text-red-700 mb-2">{errorText({ code: change.error })}</p>
            <div className="flex gap-2">
              <button className="btn-small btn-quiet" onClick={() => { retryChange(change.key); retry() }}>Reintentar</button>
              <button className="btn-small btn-quiet" onClick={() => { if (window.confirm('¿Descartar este cambio? No se guardará.')) dropChange(change.key) }}>Descartar</button>
            </div>
          </div>
        </div>
      ))}
    </>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { estimateNext, HISTORY_DAYS, MIN_GAPS, type PastFeeding } from '../lib/estimate'
import { cached, readCache, withPending } from '../lib/offline'
import { supabase } from '../lib/supabase'
import type { Feeding } from '../types'
import { addDays, formatDuration, formatTime } from '../utils/dateHelpers'

const CACHE = 'historial-tomas'
/** Menos que esto no merece explicación. */
const NOTABLE_MINUTES = 5

async function queryHistory(): Promise<PastFeeding[]> {
  const { data, error } = await supabase.from('feedings').select('id,created_at,milk_type,amount_ml,ended_at')
    .gte('created_at', addDays(new Date(), -HISTORY_DAYS).toISOString())
    .order('created_at', { ascending: false }).limit(1000)
  if (error) throw error
  return data as PastFeeding[]
}

/** A qué hora podría pedir, según las tomas anteriores. Solo informa: la alarma sigue el intervalo elegido. */
export function FeedingEstimate({ last, now }: { last: Feeding; now: number }) {
  const [history, setHistory] = useState(() => readCache<PastFeeding[]>(CACHE))
  const { id, milk_type, amount_ml } = last
  // Siempre en el mismo formato: el móvil y la base de datos escriben la misma hora de forma distinta.
  const created_at = new Date(last.created_at).toISOString()
  const ended_at = last.ended_at && new Date(last.ended_at).toISOString()

  // Solo se vuelve a pedir cuando cambia la última toma: cada minuto gastaría datos sin aportar nada.
  useEffect(() => {
    let current = true
    cached(CACHE, queryHistory).then(
      ({ value }) => { if (current) setHistory(value) },
      error => console.error('No se pudo calcular la próxima toma:', error),
    )
    return () => { current = false }
  }, [id, created_at, milk_type, amount_ml, ended_at])

  const estimate = useMemo(() => {
    if (!history) return null
    const others = withPending('feedings', history).filter(feeding => feeding.id !== id)
    return estimateNext([...others, { id, created_at, milk_type, amount_ml, ended_at }])
  }, [history, id, created_at, milk_type, amount_ml, ended_at])

  if (!estimate) return null
  if ('learning' in estimate) {
    return <p className="text-sm text-brand-muted mt-2">Aprendiendo a calcular cuándo pedirá: {estimate.learning} de {MIN_GAPS} tomas.</p>
  }

  const time = formatTime(new Date(estimate.time))
  const nursing = milk_type === 'Pecho' && !ended_at
  const shift = Math.round(Math.abs(estimate.shift) / 5) * 5
  return (
    <div className="mt-3 rounded-2xl bg-brand-accent/10 p-3">
      <p className="flex items-center gap-2 font-medium text-brand-text">
        <Sparkles size={18} className="shrink-0 text-brand-accent" />
        {now < estimate.time ? `Podría pedir sobre las ${time}` : `Ya podría pedir: calculábamos las ${time}`}
      </p>
      <p className="text-sm text-brand-muted mt-1">
        Lo más probable, entre las {formatTime(new Date(estimate.from))} y las {formatTime(new Date(estimate.to))}.
        {nursing ? ' Se afinará al terminar el pecho.'
          : shift >= NOTABLE_MINUTES ? ` Unos ${formatDuration(shift)} ${estimate.shift < 0 ? 'antes' : 'después'} de lo habitual por lo que ha comido.` : ''}
      </p>
      <p className="text-xs text-brand-muted mt-1">Orientativo, aprendido de {estimate.count} tomas.</p>
    </div>
  )
}

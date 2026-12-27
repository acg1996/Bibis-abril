import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_INTERVAL_MINUTES, type Alarm, type Feeding } from '../types'
import { android } from './android'
import { cached, canTry, currentBaby, getPending, limit, readCache, withPending } from './offline'
import { supabase } from './supabase'
import { t } from './i18n'

const CHECK_MS = 5000 // comprobación local, sin red
const RING_LIMIT_MS = 30 * 60000

interface NextFeeding {
  feedingId: string
  /** Última toma registrada. */
  last: Feeding
  time: number
  alarms: Alarm[]
}

const CACHE = 'proxima'
type LastFeeding = Feeding & { alarms?: Alarm[] }

/** Se piden varias por si, sin conexión, se borra la última. */
async function queryLastFeedings(): Promise<LastFeeding[]> {
  const { data, error } = await supabase.from('feedings')
    .select('*,alarms(id,for_user,created_by,acknowledged_at)').eq('baby_id', currentBaby())
    .order('created_at', { ascending: false }).limit(5)
  if (error) throw error
  return data as LastFeeding[]
}

function toNextFeeding(saved: LastFeeding[]): NextFeeding | null {
  const data = withPending('feedings', saved).toSorted((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0]
  if (!data) return null
  const minutes = data.interval_minutes || DEFAULT_INTERVAL_MINUTES
  return {
    feedingId: data.id,
    last: data,
    time: new Date(data.created_at).getTime() + minutes * 60000,
    alarms: data.alarms ?? [],
  }
}

const rings = (next: NextFeeding, userId: string) => next.alarms.some(alarm => alarm.for_user === userId && !alarm.acknowledged_at)

/** Avisa al servidor de que ya no hace falta insistir. */
const acknowledge = (feedingId: string, userId: string) => limit(supabase.from('alarms')
  .update({ acknowledged_at: new Date().toISOString() })
  .eq('feeding_id', feedingId).eq('for_user', userId).select('id'))

/** Próxima toma y sus alarmas. BabyProvider la actualiza junto con el resto de datos. */
export function useNextFeeding(userId: string, severalBabies: boolean) {
  const [next, setNext] = useState(() => toNextFeeding(readCache<LastFeeding[]>(CACHE) ?? []))
  const [now, setNow] = useState(Date.now)
  const [error, setError] = useState('')
  const [silenced, setSilenced] = useState('') // toma cuya alarma se ha parado sin conexión

  const refresh = useCallback(async () => {
    try {
      const { value, stale } = await cached(CACHE, queryLastFeedings)
      const latest = toNextFeeding(value)
      // Con varios bebés, la app de Android pregunta al servidor cuál es la toma más cercana de todos.
      if (android && severalBabies && !stale) android.sync()
      if (android && !severalBabies && !latest && !stale) android.schedule('', 0, false)
      if (android && latest) {
        const stopped = android.stoppedAlarm() === latest.feedingId
        if (stopped) setSilenced(latest.feedingId)
        if (stopped && !stale && rings(latest, userId)) void acknowledge(latest.feedingId, userId)
        // Unos datos viejos no deben quitar una alarma que la app ya conoce.
        if (!severalBabies && (!stale || getPending().length > 0)) android.schedule(latest.feedingId, latest.time, !stopped && rings(latest, userId))
      }
      setNext(latest)
      setNow(Date.now())
      return latest
    } catch (err) {
      console.error('Error al consultar la próxima toma:', err)
      return null
    }
  }, [userId, severalBabies])

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), CHECK_MS)
    return () => clearInterval(clock)
  }, [])

  useEffect(() => {
    // La alarma se ha parado desde la pantalla de Android.
    const onStopped = () => void refresh()
    window.addEventListener('bibis-parada', onStopped)
    return () => window.removeEventListener('bibis-parada', onStopped)
  }, [refresh])

  /** Pone o quita la alarma de la próxima toma para un padre. */
  const setAlarm = async (forUser: string, on: boolean) => {
    if (!next) return
    setError('')
    if (!canTry()) {
      setError(t('Las alarmas necesitan conexión.'))
      return
    }
    const table = supabase.from('alarms')
    const { error: failure } = on
      ? await table.upsert({ baby_id: currentBaby(), feeding_id: next.feedingId, for_user: forUser }, { onConflict: 'feeding_id,for_user', ignoreDuplicates: true })
      : await table.delete().eq('feeding_id', next.feedingId).eq('for_user', forUser)
    if (failure) {
      console.error('Error al cambiar la alarma:', failure)
      setError(t('No se pudo cambiar la alarma. Inténtalo de nuevo.'))
    }
    await refresh()
  }

  /** Tras registrar una toma: pone las alarmas elegidas para la siguiente. */
  const onFeedingSaved = async (alarmsFor: string[]) => {
    const latest = await refresh()
    if (alarmsFor.length === 0) return true
    if (!latest || !canTry()) return false
    const { error: failure } = await supabase.from('alarms').upsert(
      alarmsFor.map(for_user => ({ baby_id: currentBaby(), feeding_id: latest.feedingId, for_user })),
      { onConflict: 'feeding_id,for_user', ignoreDuplicates: true },
    )
    await refresh()
    return !failure
  }

  const stopAlarm = async () => {
    if (!next) return
    setError('')
    // En este móvil deja de sonar siempre, aunque no se pueda avisar al servidor.
    setSilenced(next.feedingId)
    android?.stop(next.feedingId)
    try {
      if (!canTry()) throw new Error('Sin conexión')
      const { error: failure } = await acknowledge(next.feedingId, userId)
      if (failure) throw failure
    } catch (err) {
      console.error('No se pudo parar la alarma en el servidor:', err)
      setError(t('Alarma parada en este móvil, pero sin conexión aún puede llegar algún aviso.'))
    }
    await refresh()
  }

  const due = next !== null && now >= next.time
  const ringing = due && silenced !== next.feedingId && now < next.time + RING_LIMIT_MS && rings(next, userId)

  return { next, now, due, ringing, error, refresh, setAlarm, stopAlarm, onFeedingSaved }
}

export type Reminder = ReturnType<typeof useNextFeeding>

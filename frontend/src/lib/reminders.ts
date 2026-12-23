import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_INTERVAL_MINUTES, type Alarm, type Feeding } from '../types'
import { cached, canTry, limit, readCache, withPending } from './offline'
import { supabase } from './supabase'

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
    .select('*,alarms(id,for_user,created_by,acknowledged_at)')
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

/** Próxima toma y sus alarmas. BabyProvider la actualiza junto con el resto de datos. */
export function useNextFeeding(userId: string) {
  const [next, setNext] = useState(() => toNextFeeding(readCache<LastFeeding[]>(CACHE) ?? []))
  const [now, setNow] = useState(Date.now)
  const [error, setError] = useState('')
  const [silenced, setSilenced] = useState('') // toma cuya alarma se ha parado sin conexión

  const refresh = useCallback(async () => {
    try {
      const latest = toNextFeeding((await cached(CACHE, queryLastFeedings)).value)
      setNext(latest)
      setNow(Date.now())
      return latest
    } catch (err) {
      console.error('Error al consultar la próxima toma:', err)
      return null
    }
  }, [])

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), CHECK_MS)
    return () => {
      clearInterval(clock)
    }
  }, [])

  /** Pone o quita la alarma de la próxima toma para un padre. */
  const setAlarm = async (forUser: string, on: boolean) => {
    if (!next) return
    setError('')
    if (!canTry()) {
      setError('Las alarmas necesitan conexión.')
      return
    }
    const table = supabase.from('alarms')
    const { error: failure } = on
      ? await table.upsert({ feeding_id: next.feedingId, for_user: forUser }, { onConflict: 'feeding_id,for_user', ignoreDuplicates: true })
      : await table.delete().eq('feeding_id', next.feedingId).eq('for_user', forUser)
    if (failure) {
      console.error('Error al cambiar la alarma:', failure)
      setError('No se pudo cambiar la alarma. Inténtalo de nuevo.')
    }
    await refresh()
  }

  /** Tras registrar una toma: pone las alarmas elegidas para la siguiente. */
  const onFeedingSaved = async (alarmsFor: string[]) => {
    const latest = await refresh()
    if (alarmsFor.length === 0) return true
    if (!latest || !canTry()) return false
    const { error: failure } = await supabase.from('alarms').upsert(
      alarmsFor.map(for_user => ({ feeding_id: latest.feedingId, for_user })),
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
    try {
      if (!canTry()) throw new Error('Sin conexión')
      const { error: failure } = await limit(supabase.from('alarms')
        .update({ acknowledged_at: new Date().toISOString() })
        .eq('feeding_id', next.feedingId).eq('for_user', userId).select('id'))
      if (failure) throw failure
    } catch (err) {
      console.error('No se pudo parar la alarma en el servidor:', err)
      setError('Alarma parada en este móvil, pero sin conexión aún puede llegar algún aviso.')
    }
    await refresh()
  }

  const due = next !== null && now >= next.time
  const ringing = due && silenced !== next.feedingId && now < next.time + RING_LIMIT_MS &&
    next.alarms.some(alarm => alarm.for_user === userId && !alarm.acknowledged_at)

  return { next, now, due, ringing, error, refresh, setAlarm, stopAlarm, onFeedingSaved }
}

export type Reminder = ReturnType<typeof useNextFeeding>

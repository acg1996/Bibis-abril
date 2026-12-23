import { addDays, dayKey, isToday, startOfDay } from '../utils/dateHelpers'
import type { BabyEvent, Feeding, VitaminDLog } from '../types'
import { cached, canTry, limit, readCache, submit, trimCache, withPending } from './offline'
import { supabase } from './supabase'

export type Table = 'feedings' | 'vitamin_d' | 'events' | 'illnesses' | 'medications' | 'appointments'
  | 'vaccines' | 'shopping_items' | 'baby_profile'

export type Row = Record<string, unknown>

export interface Saved {
  id: string
  /** Sin conexión: está guardado en el móvil y se enviará después. */
  pending: boolean
}

/** Crea o modifica una fila. */
export async function saveRow(table: Table, row: Row, existing?: string): Promise<Saved> {
  const id = existing ?? crypto.randomUUID()
  return { id, pending: await submit(existing ? 'update' : 'insert', table, id, row) }
}

export async function deleteRow(table: Table, id: string): Promise<Saved> {
  return { id, pending: await submit('delete', table, id) }
}

export const savedText = (text: string, { pending }: Saved) =>
  pending ? `${text}. Está en el móvil: se enviará al volver la conexión` : text

export const errorText = (error: unknown) => {
  const code = (error as { code?: string }).code
  if (code === '23505') return 'Ya hay uno en curso. Termínalo antes de empezar otro.'
  if (code === '23503') return 'Tiene registros asociados y no se puede borrar. Puedes desactivarlo.'
  if (code === '23514') return 'Hay algún dato que no es válido. Revísalo.'
  if (code === 'gone') return 'Ese registro ya no existe: alguien lo ha borrado.'
  return 'No se pudo guardar. Comprueba la conexión e inténtalo de nuevo.'
}

export interface DayRecords {
  feedings: Feeding[]
  vitamins: VitaminDLog[]
  events: BabyEvent[]
}

async function queryDay(day: Date): Promise<DayRecords> {
  const start = startOfDay(day).toISOString()
  const end = startOfDay(addDays(day, 1)).toISOString()
  const [feedings, vitamins, events] = await Promise.all([
    supabase.from('feedings').select('*').gte('created_at', start).lt('created_at', end),
    supabase.from('vitamin_d').select('*').eq('took', true).gte('created_at', start).lt('created_at', end),
    // Incluye el sueño que empezó el día anterior.
    supabase.from('events').select('*').lt('started_at', end)
      .or(`started_at.gte."${start}",and(kind.eq.sleep,ended_at.gt."${start}"),and(kind.eq.sleep,ended_at.is.null)`),
  ])
  const error = feedings.error ?? vitamins.error ?? events.error
  if (error) throw error
  return { feedings: feedings.data!, vitamins: vitamins.data!, events: events.data! }
}

/** Los registros de un día con lo que aún está sin enviar. */
function mergeDay(day: Date, { feedings, vitamins, events }: DayRecords): DayRecords {
  const start = startOfDay(day).getTime()
  const end = startOfDay(addDays(day, 1)).getTime()
  const inside = (date: string) => new Date(date).getTime() >= start && new Date(date).getTime() < end
  return {
    feedings: withPending('feedings', feedings).filter(f => inside(f.created_at)),
    vitamins: withPending('vitamin_d', vitamins).filter(v => inside(v.created_at)),
    events: withPending('events', events).filter(e => inside(e.started_at) ||
      (e.kind === 'sleep' && new Date(e.started_at).getTime() < start && (!e.ended_at || new Date(e.ended_at).getTime() > start))),
  }
}

const DAY = 'dia:'

/** Lo último que se vio de un día, para enseñarlo mientras carga. */
export const peekDay = (day: Date): DayRecords | null => {
  const saved = readCache<DayRecords>(DAY + dayKey(day))
  return saved ? mergeDay(day, saved) : null
}

export async function fetchDay(day: Date): Promise<DayRecords> {
  try {
    const { value } = await cached(DAY + dayKey(day), () => queryDay(day))
    trimCache(DAY, 5)
    return mergeDay(day, value)
  } catch (error) {
    // Un día nuevo sin conexión empieza vacío, con lo que se vaya apuntando.
    if (isToday(day) && !canTry()) return mergeDay(day, { feedings: [], vitamins: [], events: [] })
    throw error
  }
}

const PAGE_SIZE = 1000
const PAGE_MS = 20000

/** Supabase devuelve como mucho 1000 filas por consulta: se piden por páginas. */
export async function fetchAll<T>(table: Table | 'settings', dateColumn: string, from: Date | null): Promise<T[]> {
  if (!navigator.onLine) throw new Error('Sin conexión')
  const rows: T[] = []
  while (true) {
    let query = supabase.from(table).select('*')
    if (from) query = query.gte(dateColumn, from.toISOString())
    const { data, error } = await limit(query
      .order(dateColumn).order('id')
      .range(rows.length, rows.length + PAGE_SIZE - 1), PAGE_MS)
    if (error) throw error
    rows.push(...(data as T[]))
    if (data.length < PAGE_SIZE) return rows
  }
}

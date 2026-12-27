import { addDays, dayKey, isToday, startOfDay } from '../utils/dateHelpers'
import type { BabyEvent, Feeding, VitaminDLog } from '../types'
import { cached, canTry, currentBaby, limit, readCache, submit, trimCache, withPending } from './offline'
import { supabase } from './supabase'
import { t } from './i18n'

export type Table = 'feedings' | 'vitamin_d' | 'events' | 'illnesses' | 'medications' | 'appointments'
  | 'vaccines' | 'shopping_items' | 'babies'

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
  pending ? t('{0}. Está en el móvil: se enviará al volver la conexión', text) : text

export const errorText = (error: unknown) => {
  const code = (error as { code?: string }).code
  if (code === '23505') return t('Ya hay uno en curso. Termínalo antes de empezar otro.')
  if (code === '23503') return t('Tiene registros asociados y no se puede borrar. Puedes desactivarlo.')
  if (code === '23514') return t('Hay algún dato que no es válido. Revísalo.')
  if (code === '42501') return t('No se ha podido guardar: hace falta Bibis Plus o ya no estás en la familia de este bebé.')
  if (code === 'gone') return t('Ese registro ya no existe: alguien lo ha borrado.')
  return t('No se pudo guardar. Comprueba la conexión e inténtalo de nuevo.')
}

export interface DayRecords {
  feedings: Feeding[]
  vitamins: VitaminDLog[]
  events: BabyEvent[]
}

async function queryDay(day: Date): Promise<DayRecords> {
  const start = startOfDay(day).toISOString()
  const end = startOfDay(addDays(day, 1)).toISOString()
  const baby = currentBaby()
  const [feedings, vitamins, events] = await Promise.all([
    supabase.from('feedings').select('*').eq('baby_id', baby).gte('created_at', start).lt('created_at', end),
    supabase.from('vitamin_d').select('*').eq('baby_id', baby).eq('took', true).gte('created_at', start).lt('created_at', end),
    // Incluye el sueño que empezó el día anterior.
    supabase.from('events').select('*').eq('baby_id', baby).lt('started_at', end)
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
export async function fetchAll<T>(table: Table, dateColumn: string, from: Date | null, to?: Date): Promise<T[]> {
  if (!navigator.onLine) throw new Error('Sin conexión')
  const baby = currentBaby()
  const rows: T[] = []
  while (true) {
    let query = supabase.from(table).select('*').eq('baby_id', baby)
    if (from) query = query.gte(dateColumn, from.toISOString())
    if (to) query = query.lt(dateColumn, to.toISOString())
    const { data, error } = await limit(query
      .order(dateColumn).order('id')
      .range(rows.length, rows.length + PAGE_SIZE - 1), PAGE_MS)
    if (error) throw error
    rows.push(...(data as T[]))
    if (data.length < PAGE_SIZE) return rows
  }
}

const MONTH = 'mes:'

async function queryMonth(from: Date, to: Date): Promise<DayRecords> {
  const [feedings, vitamins, events] = await Promise.all([
    fetchAll<Feeding>('feedings', 'created_at', from, to),
    fetchAll<VitaminDLog>('vitamin_d', 'created_at', from, to),
    // Desde un día antes, por el sueño que cruza la medianoche.
    fetchAll<BabyEvent>('events', 'started_at', addDays(from, -1), to),
  ])
  // Se guarda en el móvil sin notas ni lo que el calendario no usa, para que ocupe poco.
  return {
    feedings: feedings.map(({ id, created_at, milk_type, amount_ml }) => ({ id, created_at, milk_type, amount_ml }) as Feeding),
    vitamins: vitamins.filter(v => v.took).map(({ id, created_at }) => ({ id, created_at }) as VitaminDLog),
    events: events.filter(e => e.kind === 'diaper' || e.kind === 'sleep')
      .map(({ id, kind, started_at, ended_at, detail }) => ({ id, kind, started_at, ended_at, detail }) as BabyEvent),
  }
}

const mergeMonth = ({ feedings, vitamins, events }: DayRecords): DayRecords => ({
  feedings: withPending('feedings', feedings),
  vitamins: withPending('vitamin_d', vitamins),
  events: withPending('events', events),
})

/** Lo último que se vio de un mes, para enseñarlo mientras carga. */
export const peekMonth = (from: Date): DayRecords | null => {
  const saved = readCache<DayRecords>(MONTH + dayKey(from))
  return saved ? mergeMonth(saved) : null
}

/** Tomas, vitamina D, pañales y sueño entre dos días, para el calendario. */
export async function fetchMonth(from: Date, to: Date): Promise<DayRecords> {
  const { value } = await cached(MONTH + dayKey(from), () => queryMonth(from, to))
  trimCache(MONTH, 3)
  return mergeMonth(value)
}

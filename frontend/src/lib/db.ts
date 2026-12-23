import { startOfDay, addDays } from '../utils/dateHelpers'
import type { BabyEvent, Feeding, VitaminDLog } from '../types'
import { supabase } from './supabase'

export type Table = 'feedings' | 'vitamin_d' | 'events' | 'illnesses' | 'medications' | 'appointments'
  | 'vaccines' | 'shopping_items' | 'baby_profile'

export type Row = Record<string, unknown>

/** Crea o modifica una fila y devuelve su id. */
export async function saveRow(table: Table, row: Row, id?: string | number): Promise<string> {
  const query = id === undefined ? supabase.from(table).insert(row) : supabase.from(table).update(row).eq('id', id)
  const { data, error } = await query.select('id')
  if (error) throw error
  if (data.length === 0) throw new Error('El registro ya no existe')
  return data[0].id
}

export async function deleteRow(table: Table, id: string) {
  const { error } = await supabase.from(table).delete().eq('id', id)
  if (error) throw error
}

export const errorText = (error: unknown) => {
  const code = (error as { code?: string }).code
  if (code === '23505') return 'Ya hay uno en curso. Termínalo antes de empezar otro.'
  if (code === '23503') return 'Tiene registros asociados y no se puede borrar. Puedes desactivarlo.'
  if (code === '23514') return 'Hay algún dato que no es válido. Revísalo.'
  return 'No se pudo guardar. Comprueba la conexión e inténtalo de nuevo.'
}

export interface DayRecords {
  feedings: Feeding[]
  vitamins: VitaminDLog[]
  events: BabyEvent[]
}

export async function fetchDay(day: Date): Promise<DayRecords> {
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

const PAGE_SIZE = 1000

/** Supabase devuelve como mucho 1000 filas por consulta: se piden por páginas. */
export async function fetchAll<T>(table: Table, dateColumn: string, from: Date | null): Promise<T[]> {
  const rows: T[] = []
  while (true) {
    let query = supabase.from(table).select('*')
    if (from) query = query.gte(dateColumn, from.toISOString())
    const { data, error } = await query
      .order(dateColumn).order('id')
      .range(rows.length, rows.length + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...(data as T[]))
    if (data.length < PAGE_SIZE) return rows
  }
}

import type { Parent } from '../types'
import { dayKey } from '../utils/dateHelpers'
import { fetchAll, type Row, type Table } from './db'
import { flush, getChanges } from './offline'
import { downloadPhoto, restorePhoto } from './photos'
import { supabase } from './supabase'

type BackupTable = Table | 'settings'

/** En este orden se pueden restaurar: primero los episodios y medicinas a los que apuntan los demás. */
const TABLES: { table: BackupTable; order: string; label: string }[] = [
  { table: 'settings', order: 'id', label: 'ajustes' },
  { table: 'baby_profile', order: 'id', label: 'ficha' },
  { table: 'illnesses', order: 'created_at', label: 'episodios' },
  { table: 'medications', order: 'created_at', label: 'medicinas' },
  { table: 'appointments', order: 'created_at', label: 'citas' },
  { table: 'vaccines', order: 'created_at', label: 'vacunas' },
  { table: 'shopping_items', order: 'created_at', label: 'cosas de la compra' },
  { table: 'feedings', order: 'created_at', label: 'tomas' },
  { table: 'vitamin_d', order: 'created_at', label: 'vitaminas D' },
  { table: 'events', order: 'started_at', label: 'pañales, sueños, baños, medidas y demás' },
]
const FORMAT = 'bibis-copia'
const BATCH = 200

type BackupRow = Row & { id: string | number }

export interface Backup {
  format: typeof FORMAT
  version: 1
  created_at: string
  parents: Parent[]
  tables: Record<BackupTable, BackupRow[]>
  /** Fotos de los hitos en base64, por su ruta. */
  photos: Record<string, string>
}

const toBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result).split(',')[1])
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

/** Reúne todos los registros y fotos en un solo archivo. Si falta algo falla: una copia incompleta engaña. */
export async function createBackup(parents: Parent[]): Promise<File> {
  await flush()
  if (getChanges().length > 0) throw new Error('Hay registros sin enviar')
  const tables = {} as Backup['tables']
  for (const { table, order } of TABLES) tables[table] = await fetchAll<BackupRow>(table, order, null)
  const head: Omit<Backup, 'photos'> = { format: FORMAT, version: 1, created_at: new Date().toISOString(), parents, tables }
  // Las fotos se añaden por trozos para no juntarlas todas en un texto enorme.
  const parts = [JSON.stringify(head).slice(0, -1), ',"photos":{']
  const paths = tables.events.flatMap(event => event.photo_path ? [String(event.photo_path)] : [])
  for (const [i, path] of paths.entries()) {
    parts.push(`${i ? ',' : ''}${JSON.stringify(path)}:"${await toBase64(await downloadPhoto(path))}"`)
  }
  parts.push('}}')
  return new File(parts, `copia-bibis-${dayKey()}.json`, { type: 'application/json' })
}

export async function readBackup(file: File): Promise<Backup> {
  const backup = JSON.parse(await file.text()) as Backup
  if (backup.format !== FORMAT || backup.version !== 1 || TABLES.some(({ table }) => !Array.isArray(backup.tables?.[table]))) {
    throw new Error('El archivo no es una copia de Bibis')
  }
  return backup
}

export interface Missing { rows: Partial<Record<BackupTable, BackupRow[]>>; total: number; summary: string }

/** Lo que está en la copia y no en la base de datos. Lo que ya existe no se toca. */
export async function findMissing(backup: Backup): Promise<Missing> {
  const rows: Missing['rows'] = {}
  const parts: string[] = []
  let total = 0
  for (const { table, order, label } of TABLES) {
    const existing = new Set((await fetchAll<BackupRow>(table, order, null)).map(row => row.id))
    // De los ajustes y la ficha solo hay una fila: se restauran si no hay ninguna.
    const single = table === 'settings' || table === 'baby_profile'
    const missing = single && existing.size > 0 ? [] : backup.tables[table].filter(row => !existing.has(row.id))
    if (missing.length === 0) continue
    rows[table] = missing
    total += missing.length
    parts.push(`${missing.length} ${label}`)
  }
  return { rows, total, summary: parts.join(', ') }
}

/** Añade lo que falta. Devuelve cuántos registros y fotos no se han podido recuperar. */
export async function restoreMissing(backup: Backup, { rows }: Missing, parents: Parent[]): Promise<{ restored: number; failed: number }> {
  // En otro proyecto de Supabase los usuarios tienen otro id: se buscan por el nombre.
  const parentId = (id: unknown) => {
    const name = backup.parents.find(parent => parent.user_id === id)?.name
    return parents.find(parent => parent.user_id === id || parent.name === name)?.user_id ?? null
  }
  let restored = 0
  let failed = 0
  for (const { table } of TABLES) {
    const list = (rows[table] ?? []).map(row => ({
      ...row,
      ...('logged_by' in row && { logged_by: parentId(row.logged_by) }),
      ...('parent_id' in row && { parent_id: parentId(row.parent_id) }),
    }))
    const insert = async (batch: Row[]) =>
      (await supabase.from(table).upsert(batch, { onConflict: 'id', ignoreDuplicates: true })).error
    for (let i = 0; i < list.length; i += BATCH) {
      const batch = list.slice(i, i + BATCH)
      const error = await insert(batch)
      if (!error) { restored += batch.length; continue }
      if (!error.code) throw error // sin conexión: se puede repetir, no duplica nada
      // Una fila no válida tumba el grupo entero: se prueba de una en una.
      for (const row of batch) {
        const single = await insert([row])
        if (single) { failed++; console.error('No se pudo restaurar:', table, single) } else restored++
      }
    }
  }
  for (const event of rows.events ?? []) {
    const photo = event.photo_path ? backup.photos?.[String(event.photo_path)] : undefined
    if (photo && !await restorePhoto(String(event.photo_path), photo)) failed++
  }
  return { restored, failed }
}

/** La fecha se guarda en la base de datos para que el recordatorio valga para los dos. */
export const markBackup = async (settingsId: number) => {
  const { error } = await supabase.from('settings').update({ last_backup_at: new Date().toISOString() }).eq('id', settingsId)
  if (error) throw error
}

import type { Parent } from '../types'
import { dayKey } from '../utils/dateHelpers'
import { fetchAll, type Row, type Table } from './db'
import type { FamilyBaby } from './family'
import { currentBaby, flush, getChanges } from './offline'
import { downloadPhoto, restorePhoto } from './photos'
import { supabase } from './supabase'
import { t } from './i18n'

type BackupTable = Exclude<Table, 'babies'>

/** En este orden se pueden restaurar: primero los episodios y medicinas a los que apuntan los demás. */
const TABLES: { table: BackupTable; order: string; label: string }[] = [
  { table: 'illnesses', order: 'created_at', label: t('episodios') },
  { table: 'medications', order: 'created_at', label: t('medicinas') },
  { table: 'appointments', order: 'created_at', label: t('citas') },
  { table: 'vaccines', order: 'created_at', label: t('vacunas') },
  { table: 'shopping_items', order: 'created_at', label: t('cosas de la compra') },
  { table: 'feedings', order: 'created_at', label: t('tomas') },
  { table: 'vitamin_d', order: 'created_at', label: t('vitaminas D') },
  { table: 'events', order: 'started_at', label: t('pañales, sueños, baños, medidas y demás') },
]
const PROFILE = ['sex', 'birth_date', 'blood_type', 'allergies', 'conditions', 'contacts'] as const
const FORMAT = 'bibis-copia'
const BATCH = 200

type BackupRow = Row & { id: string }

export interface Backup {
  format: typeof FORMAT
  version: 1 | 2
  created_at: string
  parents: Parent[]
  /** La versión 1, de cuando Bibis era para un solo bebé, lo tenía en dos tablas. */
  baby?: BackupRow
  tables: Record<BackupTable, BackupRow[]> & { baby_profile?: Row[] }
  /** Fotos de los hitos en base64, por su ruta. */
  photos: Record<string, string>
}

const toBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result).split(',')[1])
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

const readBaby = async () => {
  const { data, error } = await supabase.from('babies').select('*').eq('id', currentBaby()).single()
  if (error) throw error
  return data as BackupRow
}

/** Reúne todos los registros y fotos en un solo archivo. Si falta algo falla: una copia incompleta engaña. */
export async function createBackup(parents: Parent[]): Promise<File> {
  await flush()
  if (getChanges().length > 0) throw new Error('Hay registros sin enviar')
  const tables = {} as Backup['tables']
  for (const { table, order } of TABLES) tables[table] = await fetchAll<BackupRow>(table, order, null)
  const head: Omit<Backup, 'photos'> = { format: FORMAT, version: 2, created_at: new Date().toISOString(), parents, baby: await readBaby(), tables }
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
  if (backup.format !== FORMAT || ![1, 2].includes(backup.version) || TABLES.some(({ table }) => !Array.isArray(backup.tables?.[table]))) {
    throw new Error('El archivo no es una copia de Bibis')
  }
  return backup
}

/** Otro de mis bebés al que pertenece la copia: no se puede mezclar con el que se está viendo. */
export const otherBabyOf = (backup: Backup, babies: FamilyBaby[]) =>
  babies.find(baby => baby.id === backup.baby?.id && baby.id !== currentBaby())

export interface Missing { rows: Partial<Record<BackupTable, BackupRow[]>>; profile: Row; total: number; summary: string }

/** Lo que está en la copia y no en la base de datos. Lo que ya existe no se toca. */
export async function findMissing(backup: Backup): Promise<Missing> {
  const rows: Missing['rows'] = {}
  const parts: string[] = []
  let total = 0
  for (const { table, order, label } of TABLES) {
    const existing = new Set((await fetchAll<BackupRow>(table, order, null)).map(row => row.id))
    const missing = backup.tables[table].filter(row => !existing.has(row.id))
    if (missing.length === 0) continue
    rows[table] = missing
    total += missing.length
    parts.push(`${missing.length} ${label}`)
  }
  // De la ficha, solo lo que esté sin rellenar.
  const saved = backup.baby ?? backup.tables.baby_profile?.[0] ?? {}
  const baby = await readBaby()
  const profile = Object.fromEntries(PROFILE.flatMap(field => saved[field] && !baby[field] ? [[field, saved[field]]] : []))
  if (Object.keys(profile).length > 0) {
    total++
    parts.push(t('la ficha'))
  }
  return { rows, profile, total, summary: parts.join(', ') }
}

/** Añade lo que falta. Devuelve cuántos registros y fotos no se han podido recuperar. */
export async function restoreMissing(backup: Backup, { rows, profile }: Missing, parents: Parent[]): Promise<{ restored: number; failed: number }> {
  const baby = currentBaby()
  // Si la cuenta es otra, tiene otro id: se busca por el nombre.
  const parentId = (id: unknown) => {
    const name = backup.parents.find(parent => parent.user_id === id)?.name
    return parents.find(parent => parent.user_id === id || parent.name === name)?.user_id ?? null
  }
  // Cada bebé tiene su carpeta de fotos.
  const photoPath = (path: unknown) => path ? `${baby}/${String(path).split('/').at(-1)}` : null
  let restored = 0
  let failed = 0
  if (Object.keys(profile).length > 0) {
    const { error } = await supabase.from('babies').update(profile).eq('id', baby)
    if (error) throw error
    restored++
  }
  for (const { table } of TABLES) {
    const list = (rows[table] ?? []).map(row => ({
      ...row,
      baby_id: baby,
      ...('logged_by' in row && { logged_by: parentId(row.logged_by) }),
      ...('parent_id' in row && { parent_id: parentId(row.parent_id) }),
      ...('photo_path' in row && { photo_path: photoPath(row.photo_path) }),
    }))
    const insert = (batch: Row[]) => supabase.from(table).upsert(batch, { onConflict: 'id', ignoreDuplicates: true }).select('id')
    for (let i = 0; i < list.length; i += BATCH) {
      const batch = list.slice(i, i + BATCH)
      const { data, error } = await insert(batch)
      // Las que no vuelven ya existían en otro bebé.
      if (data) { restored += data.length; failed += batch.length - data.length; continue }
      if (!error.code) throw error // sin conexión: se puede repetir, no duplica nada
      // Una fila no válida tumba el grupo entero: se prueba de una en una.
      for (const row of batch) {
        const single = await insert([row])
        if (single.data?.length) restored++
        else { failed++; console.error('No se pudo restaurar:', table, single.error) }
      }
    }
  }
  for (const event of rows.events ?? []) {
    const photo = event.photo_path ? backup.photos?.[String(event.photo_path)] : undefined
    if (photo && !await restorePhoto(photoPath(event.photo_path)!, photo)) failed++
  }
  return { restored, failed }
}

/** La fecha se guarda en la base de datos para que el recordatorio valga para toda la familia. */
export const markBackup = async () => {
  const { error } = await supabase.from('babies').update({ last_backup_at: new Date().toISOString() }).eq('id', currentBaby())
  if (error) throw error
}

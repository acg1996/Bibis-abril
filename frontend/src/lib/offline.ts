import type { Row, Table } from './db'
import { supabase } from './supabase'

/**
 * Bibis sin conexión: lo que se apunta queda en una cola en el móvil y se envía, en orden, al volver la red.
 * Cada registro nuevo lleva ya su id, así que reenviarlo nunca lo duplica.
 */

const QUEUE = 'bibis-pendientes:' // una cola por persona: con otra cuenta no se podría enviar
const CACHE = 'bibis-cache:'
const SEND_MS = 8000
const READ_MS = 10000
const PAUSE_MS = 15000

export interface Change {
  key: string
  op: 'insert' | 'update' | 'delete'
  table: Table
  id: string
  row: Row
  /** Bebé al que pertenece. */
  baby: string
  at: string
  /** Código del rechazo: la base de datos no lo admite y hay que decidir qué hacer. */
  error?: string
}

// ---------- Conexión ----------

let pausedUntil = 0
/** Tras un fallo de red se espera un poco, para no dejar la app parada en cada toque. */
export const canTry = () => navigator.onLine && Date.now() > pausedUntil
export const retryNow = () => { pausedUntil = 0 }
window.addEventListener('online', retryNow)

/** Falla si tarda demasiado: con mala cobertura una petición puede quedarse colgada. */
export const limit = <T>(work: PromiseLike<T>, ms = READ_MS): Promise<T> => new Promise((resolve, reject) => {
  const timer = window.setTimeout(() => reject(new Error('Tiempo de espera agotado')), ms)
  Promise.resolve(work).then(resolve, reject).finally(() => clearTimeout(timer))
})

// ---------- De quién son los datos ----------

let userId = ''
let baby = ''
export const setOfflineUser = (id: string) => { userId = id }
/** El bebé que se está viendo: todo lo que se lee y se guarda es suyo. */
export const setBaby = (id: string) => { baby = id }
export const currentBaby = () => baby

/** Para lo que se guarda en el móvil y vale para todos los bebés. */
export const SHARED = '*:'
const scoped = (name: string) => name.startsWith(SHARED) ? `${CACHE}${name}` : `${CACHE}${baby}:${name}`

// ---------- Últimos datos vistos ----------

const readJson = <T>(key: string): T | undefined => {
  try {
    const text = localStorage.getItem(key)
    return text === null ? undefined : JSON.parse(text) as T
  } catch {
    return undefined
  }
}

export const readCache = <T>(name: string) => readJson<T>(scoped(name))

const writeCache = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    console.warn('No caben los datos sin conexión:', error)
  }
}

const cacheKeys = (prefix = CACHE) => Object.keys(localStorage).filter(key => key.startsWith(prefix))

/** Deja solo los nombres más recientes de un grupo, por ejemplo los últimos días abiertos. */
export const trimCache = (prefix: string, keep: number) =>
  cacheKeys(scoped(prefix)).sort().slice(0, -keep).forEach(key => localStorage.removeItem(key))

export const clearCache = () => cacheKeys().forEach(key => localStorage.removeItem(key))

/** Lee de la base de datos y, si no se puede, devuelve lo último que se vio. */
export async function cached<T>(name: string, load: () => PromiseLike<T>): Promise<{ value: T; stale: boolean }> {
  const key = scoped(name) // mientras carga se puede cambiar de bebé
  let failure: unknown = new Error('Sin conexión')
  if (canTry()) {
    try {
      const value = await limit(load())
      writeCache(key, value)
      return { value, stale: false }
    } catch (error) {
      failure = error
      // Los errores de la base de datos traen código; los de red, no.
      if (!(error as { code?: string }).code) pausedUntil = Date.now() + PAUSE_MS
    }
  }
  const value = readJson<T>(key)
  if (value === undefined) throw failure
  return { value, stale: true }
}

// ---------- Cola de cambios ----------

const listeners = new Set<() => void>()
const announce = () => listeners.forEach(listener => listener())
export const subscribeChanges = (listener: () => void) => {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

let snapshot: { text: string | null; list: Change[] } = { text: null, list: [] }
export const getChanges = (): Change[] => {
  const text = localStorage.getItem(QUEUE + userId)
  if (text !== snapshot.text) snapshot = { text, list: text ? JSON.parse(text) as Change[] : [] }
  return snapshot.list
}
const setChanges = (list: Change[]) => {
  localStorage.setItem(QUEUE + userId, JSON.stringify(list))
  announce()
}
export const clearChanges = () => {
  localStorage.removeItem(QUEUE + userId)
  announce()
}
export const getPending = () => getChanges().filter(change => !change.error)
export const dropChange = (key: string) => setChanges(getChanges().filter(change => change.key !== key))
export const retryChange = (key: string) =>
  setChanges(getChanges().map(change => change.key === key ? { ...change, error: undefined } : change))

const TIME_COLUMN: Partial<Record<Table, string>> = { feedings: 'created_at', vitamin_d: 'created_at', events: 'started_at' }

/** Al guardar en el móvil hay que fijar lo que normalmente pone la base de datos: la hora y quién lo apunta. */
const complete = (change: Change): Change => {
  const time = TIME_COLUMN[change.table]
  if (change.op !== 'insert' || !time) return change
  return { ...change, row: { [time]: change.at, logged_by: userId, saved_at: change.at, ...change.row } }
}

type Outcome = { ok: true } | { ok: false; code: string; unavailable: boolean }

async function send({ op, table, id, row }: Change): Promise<Outcome> {
  const rows = supabase.from(table)
  try {
    const { error, status, data } = await limit<{ error: { code?: string } | null; status: number; data: unknown[] | null }>(
      op === 'insert' ? rows.upsert({ ...row, id }, { onConflict: 'id', ignoreDuplicates: true }).select('id')
        : op === 'update' ? rows.update(row).eq('id', id).select('id')
          : rows.delete().eq('id', id).select('id'), SEND_MS)
    if (!error) return op === 'update' && data?.length === 0 ? { ok: false, code: 'gone', unavailable: false } : { ok: true }
    // Sin red, servidor caído o sesión caducada: no es culpa del registro, así que se conserva.
    const unavailable = !status || status === 401 || status === 408 || status === 429 || status >= 500
    if (unavailable) pausedUntil = Date.now() + PAUSE_MS
    return { ok: false, code: error.code || 'red', unavailable }
  } catch {
    pausedUntil = Date.now() + PAUSE_MS
    return { ok: false, code: 'red', unavailable: true }
  }
}

async function sendAll(): Promise<number> {
  let sent = 0
  while (canTry()) {
    const next = getPending()[0]
    if (!next) break
    const outcome = await send(next)
    if (outcome.ok) {
      dropChange(next.key)
      sent++
    } else if (outcome.unavailable) {
      break
    } else {
      setChanges(getChanges().map(change => change.key === next.key ? { ...change, error: outcome.code } : change))
    }
  }
  return sent
}

let running: Promise<number> | null = null
/** Envía lo pendiente y devuelve cuántos cambios han llegado. */
export const flush = (): Promise<number> => {
  if (!canTry() || getPending().length === 0) return Promise.resolve(0)
  // El bloqueo evita que dos pestañas envíen la cola a la vez.
  running ??= Promise.resolve(navigator.locks ? navigator.locks.request('bibis-envio', sendAll) : sendAll())
    .finally(() => { running = null })
  return running
}

/** Guarda un cambio. Devuelve true si se queda en el móvil a la espera de conexión. */
export async function submit(op: Change['op'], table: Table, id: string, values: Row = {}): Promise<boolean> {
  const row = op === 'insert' ? { baby_id: baby, ...values } : values
  const change: Change = { key: crypto.randomUUID(), op, table, id, row, baby, at: new Date().toISOString() }
  if (canTry() && getPending().length === 0) {
    const outcome = await send(change)
    if (outcome.ok) return false
    if (!outcome.unavailable) throw { code: outcome.code }
  }
  setChanges([...getChanges(), complete(change)])
  await flush()
  const waiting = getChanges().find(other => other.key === change.key)
  if (waiting?.error) {
    dropChange(change.key)
    throw { code: waiting.error }
  }
  return Boolean(waiting)
}

const EMPTY: Partial<Record<Table, Row>> = {
  feedings: { notes: null, interval_minutes: null, side: null, ended_at: null },
  events: {
    ended_at: null, detail: null, temperature: null, weight_kg: null, height_cm: null, head_cm: null,
    photo_path: null, medication_id: null, illness_id: null, notes: null,
  },
  illnesses: { ended_on: null, notes: null },
  medications: { dose: null, interval_hours: null, remind: false, active: true, ends_on: null, illness_id: null, notes: null },
  appointments: { place: null, parent_id: null, illness_id: null, questions: null, outcome: null, notes: null },
  vaccines: { due_on: null, given_on: null, notes: null },
  shopping_items: { done: false },
}

/** Añade a unos datos los cambios que aún no se han enviado. */
export function withPending<T extends { id: string }>(table: Table, rows: T[]): T[] {
  return getPending().filter(change => change.table === table && change.baby === baby).reduce((list, { op, id, row }) => {
    if (op === 'delete') return list.filter(item => item.id !== id)
    if (op === 'update') return list.map(item => item.id === id ? { ...item, ...row, pending: true } : item)
    return list.some(item => item.id === id) ? list : [...list, { ...EMPTY[table], ...row, id, pending: true } as unknown as T]
  }, rows)
}

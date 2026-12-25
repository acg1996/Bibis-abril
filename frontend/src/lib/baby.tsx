import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type {
  AppSettings, Appointment, BabyEvent, BabyProfile, Illness, Medication, Parent, ShoppingItem, Vaccine,
} from '../types'
import { dayKey, formatDuration, formatWhen, minutesBetween } from '../utils/dateHelpers'
import { SyncBanner } from '../components/SyncBanner'
import { deleteRow, errorText, savedText, saveRow, type Row, type Table } from './db'
import type { EntityId } from './entities'
import { cached, canTry, flush, getPending, limit, readCache, withPending } from './offline'
import type { Push } from './push'
import type { Reminder } from './reminders'
import { supabase } from './supabase'

export interface BabyData {
  settings: AppSettings | null
  profile: BabyProfile | null
  illnesses: Illness[]
  medications: Medication[]
  appointments: Appointment[]
  vaccines: Vaccine[]
  shopping: ShoppingItem[]
  /** Todo menos pañales y sueño, del más reciente al más antiguo. */
  events: BabyEvent[]
  sleeping: BabyEvent | null
}

async function queryBabyData(): Promise<BabyData> {
  const [settings, profile, illnesses, medications, appointments, vaccines, shopping, events, milestones, sleeping] = await Promise.all([
    supabase.from('settings').select('*').order('id').limit(1).maybeSingle(),
    supabase.from('baby_profile').select('*').maybeSingle(),
    supabase.from('illnesses').select('*').order('started_on', { ascending: false }),
    supabase.from('medications').select('*').order('name'),
    supabase.from('appointments').select('*').order('starts_at'),
    supabase.from('vaccines').select('*').order('due_on'),
    supabase.from('shopping_items').select('*').order('created_at'),
    supabase.from('events').select('*').not('kind', 'in', '(diaper,sleep,milestone)').order('started_at', { ascending: false }).limit(1000),
    // Aparte, para que los primeros no se queden fuera del límite con los años.
    supabase.from('events').select('*').eq('kind', 'milestone').order('started_at', { ascending: false }).limit(1000),
    supabase.from('events').select('*').eq('kind', 'sleep').is('ended_at', null).maybeSingle(),
  ])
  const failed = [settings, profile, illnesses, medications, appointments, vaccines, shopping, events, sleeping].find(r => r.error)
  if (failed?.error) throw failed.error
  return {
    settings: settings.data,
    profile: profile.data,
    illnesses: illnesses.data ?? [],
    medications: medications.data ?? [],
    appointments: appointments.data ?? [],
    vaccines: vaccines.data ?? [],
    shopping: shopping.data ?? [],
    events: [...events.data ?? [], ...milestones.data ?? []],
    sleeping: sleeping.data,
  }
}

const CACHE = 'datos'

/** Añade lo que está sin enviar y vuelve a ordenar como la base de datos. */
function mergeBabyData(data: BabyData): BabyData {
  const by = <T,>(value: (item: T) => string) => (a: T, b: T) => value(a).localeCompare(value(b))
  const time = (date: string) => new Date(date).getTime()
  return {
    ...data,
    illnesses: withPending('illnesses', data.illnesses).toSorted((a, b) => b.started_on.localeCompare(a.started_on)),
    medications: withPending('medications', data.medications).toSorted(by(m => m.name)),
    appointments: withPending('appointments', data.appointments).toSorted((a, b) => time(a.starts_at) - time(b.starts_at)),
    vaccines: withPending('vaccines', data.vaccines).toSorted(by(v => v.due_on ?? '9999')),
    shopping: withPending('shopping_items', data.shopping),
    events: withPending('events', data.events).filter(e => e.kind !== 'diaper' && e.kind !== 'sleep')
      .toSorted((a, b) => time(b.started_at) - time(a.started_at)),
    sleeping: withPending('events', data.sleeping ? [data.sleeping] : []).find(e => e.kind === 'sleep' && !e.ended_at) ?? null,
  }
}

const peekBabyData = () => {
  const saved = readCache<BabyData>(CACHE)
  return saved ? mergeBabyData(saved) : null
}

export interface FormRequest {
  entity: EntityId
  /** Registro que se corrige; sin él se crea uno nuevo. */
  record?: Row & { id: string }
  defaults?: Row
}

export interface Toast { text: string; ok: boolean; undo?: () => void }

export interface BabyContextValue {
  user: Parent & { email: string }
  parents: Parent[]
  data: BabyData
  babyName: string
  openIllness: Illness | undefined
  reminder: Reminder
  push: Push
  /** Cambia cuando hay datos nuevos, para que las pantallas se actualicen. */
  version: number
  refresh: () => Promise<void>
  openForm: (request: FormRequest) => void
  openBottle: () => void
  notify: (toast: Toast) => void
  /** Los datos en pantalla son los últimos que se vieron. */
  offline: boolean
  /** Apunta algo con un toque y ofrece deshacerlo. */
  quickAdd: (table: Table, row: Row, text: string) => Promise<void>
  /** Modifica algo con un toque. */
  quickUpdate: (table: Table, id: string, row: Row, text?: string) => Promise<void>
  giveMedicine: (medication: Medication) => Promise<void>
  nameOf: (userId: string | null) => string | undefined
}

const BabyContext = createContext<BabyContextValue | null>(null)

export const useBaby = () => {
  const value = useContext(BabyContext)
  if (!value) throw new Error('useBaby fuera de BabyProvider')
  return value
}

export const isMedicationActive = (medication: Medication) =>
  medication.active && (!medication.ends_on || medication.ends_on >= dayKey())

interface ProviderProps {
  user: Parent & { email: string }
  parents: Parent[]
  reminder: Reminder
  push: Push
  openForm: (request: FormRequest) => void
  openBottle: () => void
  children: ReactNode
}

export function BabyProvider({ user, parents, reminder, push, openForm, openBottle, children }: ProviderProps) {
  const [data, setData] = useState(peekBabyData) // lo último visto, para abrir al instante
  const [failed, setFailed] = useState(false)
  const [offline, setOffline] = useState(false)
  const [version, setVersion] = useState(0)
  const [toast, setToast] = useState<Toast | null>(null)
  const refreshNext = reminder.refresh

  const refresh = useCallback(async () => {
    try {
      const sent = await flush()
      if (sent > 0) setToast({ ok: true, text: sent === 1 ? 'Enviado lo que faltaba' : `Enviados ${sent} cambios que faltaban` })
      const [{ value, stale }] = await Promise.all([cached(CACHE, queryBabyData), refreshNext()])
      setData(mergeBabyData(value))
      setOffline(stale)
      setFailed(false)
      setVersion(v => v + 1)
    } catch (error) {
      console.error('Error al cargar los datos:', error)
      setFailed(true)
    }
  }, [refreshNext])

  useEffect(() => {
    void refresh()
    // Recoge lo que apunte el otro padre desde su móvil.
    const onVisible = () => { if (!document.hidden) void refresh() }
    const timer = window.setInterval(onVisible, 60000)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    window.addEventListener('offline', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
      window.removeEventListener('offline', onVisible)
    }
  }, [refresh])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), toast.undo ? 8000 : 4000)
    return () => clearTimeout(timer)
  }, [toast])

  if (!data) {
    return failed ? (
      <div className="app-start-message" role="alert">
        <p>No se pudieron cargar los datos.</p>
        <button className="btn-secondary mt-3" onClick={() => void refresh()}>Reintentar</button>
      </div>
    ) : <p className="p-10 text-center">Cargando...</p>
  }

  const openIllness = data.illnesses.find(illness => !illness.ended_on)

  const run = async (action: () => Promise<Toast | null>) => {
    try {
      setToast(await action())
    } catch (error) {
      console.error('Error al guardar:', error)
      setToast({ ok: false, text: errorText(error) })
    }
    await refresh()
  }

  const quickAdd = (table: Table, row: Row, text: string) => run(async () => {
    const saved = await saveRow(table, row)
    return { ok: true, text: savedText(text, saved), undo: () => void run(async () => {
      await deleteRow(table, saved.id)
      return { ok: true, text: 'Deshecho' }
    }) }
  })

  const quickUpdate = (table: Table, id: string, row: Row, text?: string) => run(async () => {
    const saved = await saveRow(table, row, id)
    return text ? { ok: true, text: savedText(text, saved) } : null
  })

  const nameOf = (userId: string | null) => parents.find(parent => parent.user_id === userId)?.name

  const giveMedicine = async (medication: Medication) => {
    // Se consulta la última dosis al momento, por si la acaba de dar el otro.
    await flush()
    const query = async () => {
      const { data: row, error } = await supabase.from('events').select('started_at,logged_by')
        .eq('medication_id', medication.id).order('started_at', { ascending: false }).limit(1).maybeSingle()
      if (error) throw error
      return row as Pick<BabyEvent, 'started_at' | 'logged_by'> | null
    }
    const known = data.events.find(e => e.medication_id === medication.id) ?? null
    let last = known
    let checked = false
    if (canTry() && getPending().length === 0) {
      try {
        last = await limit(query()) as typeof known
        checked = true
      } catch (error) {
        console.error('No se pudo comprobar la última dosis:', error)
      }
    }
    if (!checked) {
      const seen = last ? `La última que sale en este móvil es de ${formatWhen(last.started_at)}.` : 'En este móvil no sale ninguna dosis.'
      if (!window.confirm(`Sin conexión no se puede saber si ya le han dado ${medication.name}. ${seen}\n\nPreguntad antes. ¿Apuntar la dosis?`)) return
    }
    if (last) {
      const elapsed = minutesBetween(last.started_at, new Date())
      if (elapsed < (medication.interval_hours ?? 1) * 60) {
        const who = nameOf(last.logged_by)
        const ok = window.confirm(
          `${medication.name}: la última dosis fue ${formatWhen(last.started_at)}${who ? ` (${who})` : ''}, ` +
          `hace ${formatDuration(elapsed)}.${medication.interval_hours ? ` Habéis puesto cada ${medication.interval_hours} h.` : ''}\n\n¿Apuntar otra dosis?`)
        if (!ok) {
          await refresh()
          return
        }
      }
    }
    await quickAdd('events', {
      kind: 'medicine',
      medication_id: medication.id,
      detail: medication.dose,
      illness_id: medication.illness_id ?? openIllness?.id ?? null,
    }, `${medication.name} apuntado`)
  }

  return (
    <BabyContext.Provider value={{
      user, parents, data, reminder, push, version, refresh, openForm, openBottle, quickAdd, quickUpdate, giveMedicine, nameOf, openIllness,
      babyName: data.settings?.baby_name || 'Abril',
      notify: setToast, offline,
    }}>
      <SyncBanner offline={offline || failed} onRetry={() => void refresh()} />
      {children}
      {toast && (
        <div role={toast.ok ? 'status' : 'alert'} className={`toast ${toast.ok ? '' : 'toast-error'}`}>
          <span>{toast.text}</span>
          {toast.undo && <button className="underline font-bold" onClick={toast.undo}>Deshacer</button>}
        </div>
      )}
    </BabyContext.Provider>
  )
}


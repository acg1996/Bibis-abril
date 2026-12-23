import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type {
  AppSettings, Appointment, BabyEvent, BabyProfile, Illness, Medication, Parent, ShoppingItem, Vaccine,
} from '../types'
import { dayKey, formatDuration, formatWhen, minutesBetween } from '../utils/dateHelpers'
import { deleteRow, errorText, saveRow, type Row, type Table } from './db'
import type { EntityId } from './entities'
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

async function fetchBabyData(): Promise<BabyData> {
  const [settings, profile, illnesses, medications, appointments, vaccines, shopping, events, sleeping] = await Promise.all([
    supabase.from('settings').select('id,baby_name,interval_minutes').order('id').limit(1).maybeSingle(),
    supabase.from('baby_profile').select('*').maybeSingle(),
    supabase.from('illnesses').select('*').order('started_on', { ascending: false }),
    supabase.from('medications').select('*').order('name'),
    supabase.from('appointments').select('*').order('starts_at'),
    supabase.from('vaccines').select('*').order('due_on'),
    supabase.from('shopping_items').select('*').order('created_at'),
    supabase.from('events').select('*').not('kind', 'in', '(diaper,sleep)').order('started_at', { ascending: false }).limit(1000),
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
    events: events.data ?? [],
    sleeping: sleeping.data,
  }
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
  const [data, setData] = useState<BabyData | null>(null)
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)
  const [toast, setToast] = useState<Toast | null>(null)
  const refreshNext = reminder.refresh

  const refresh = useCallback(async () => {
    try {
      const [fresh] = await Promise.all([fetchBabyData(), refreshNext()])
      setData(fresh)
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
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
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
    const id = await saveRow(table, row)
    return { ok: true, text, undo: () => void run(async () => {
      await deleteRow(table, id)
      return { ok: true, text: 'Deshecho' }
    }) }
  })

  const quickUpdate = (table: Table, id: string, row: Row, text?: string) => run(async () => {
    await saveRow(table, row, id)
    return text ? { ok: true, text } : null
  })

  const nameOf = (userId: string | null) => parents.find(parent => parent.user_id === userId)?.name

  const giveMedicine = async (medication: Medication) => {
    // Se consulta la última dosis al momento, por si la acaba de dar el otro.
    const { data: last, error } = await supabase.from('events').select('started_at,logged_by')
      .eq('medication_id', medication.id).order('started_at', { ascending: false }).limit(1).maybeSingle()
    if (error) {
      setToast({ ok: false, text: 'No se pudo comprobar la última dosis. No se ha apuntado nada.' })
      return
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
      notify: setToast,
    }}>
      {failed && (
        <p role="alert" className="bg-red-50 text-red-700 text-sm text-center p-2">
          Sin conexión: puede que los datos no estén al día.
        </p>
      )}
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


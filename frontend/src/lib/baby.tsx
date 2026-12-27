import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type {
  AppSettings, Appointment, BabyEvent, BabyProfile, Illness, Medication, Parent, ShoppingItem, Vaccine,
} from '../types'
import { dayKey, formatDuration, formatWhen, minutesBetween } from '../utils/dateHelpers'
import { SyncBanner } from '../components/SyncBanner'
import { deleteRow, errorText, savedText, saveRow, type Row, type Table } from './db'
import type { EntityId } from './entities'
import type { Family, FamilyBaby } from './family'
import { plural, t } from './i18n'
import { cached, canTry, currentBaby, flush, getPending, limit, readCache, withPending } from './offline'
import type { PlusFeature } from './plan'
import type { Push } from './push'
import type { Reminder } from './reminders'
import { supabase } from './supabase'

export interface BabyData {
  settings: AppSettings
  profile: BabyProfile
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
  const id = currentBaby()
  const from = (table: Table) => supabase.from(table).select('*').eq('baby_id', id)
  const [baby, illnesses, medications, appointments, vaccines, shopping, events, milestones, sleeping] = await Promise.all([
    supabase.from('babies').select('*').eq('id', id).single(),
    from('illnesses').order('started_on', { ascending: false }),
    from('medications').order('name'),
    from('appointments').order('starts_at'),
    from('vaccines').order('due_on'),
    from('shopping_items').order('created_at'),
    from('events').not('kind', 'in', '(diaper,sleep,milestone)').order('started_at', { ascending: false }).limit(1000),
    // Aparte, para que los primeros no se queden fuera del límite con los años.
    from('events').eq('kind', 'milestone').order('started_at', { ascending: false }).limit(1000),
    from('events').eq('kind', 'sleep').is('ended_at', null).maybeSingle(),
  ])
  const failed = [baby, illnesses, medications, appointments, vaccines, shopping, events, milestones, sleeping].find(r => r.error)
  if (failed?.error) throw failed.error
  return {
    settings: baby.data,
    profile: baby.data,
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
  family: Family
  baby: FamilyBaby
  /** La familia de este bebé tiene Bibis Plus. */
  plus: boolean
  openPlus: (feature?: PlusFeature) => void
  openBabies: () => void
  reloadFamily: () => Promise<unknown>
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
  family: Family
  baby: FamilyBaby
  reloadFamily: () => Promise<unknown>
  openPlus: (feature?: PlusFeature) => void
  openBabies: () => void
  reminder: Reminder
  push: Push
  openForm: (request: FormRequest) => void
  openBottle: () => void
  children: ReactNode
}

export function BabyProvider({ user, family, baby, reminder, push, reloadFamily, openForm, openBottle, openPlus, openBabies, children }: ProviderProps) {
  const parents = baby.members
  const { plus } = baby
  const [data, setData] = useState(peekBabyData) // lo último visto, para abrir al instante
  const [failed, setFailed] = useState(false)
  const [offline, setOffline] = useState(false)
  const [version, setVersion] = useState(0)
  const [toast, setToast] = useState<Toast | null>(null)
  const refreshNext = reminder.refresh

  const refresh = useCallback(async () => {
    try {
      const sent = await flush()
      if (sent > 0) setToast({ ok: true, text: plural(sent, t('Enviado lo que faltaba'), t('Enviados {0} cambios que faltaban', sent)) })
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
        <p>{t('No se pudieron cargar los datos.')}</p>
        <button className="btn-secondary mt-3" onClick={() => void refresh()}>{t('Reintentar')}</button>
      </div>
    ) : <p className="p-10 text-center">{t('Cargando...')}</p>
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
      return { ok: true, text: t('Deshecho') }
    }) }
  })

  const quickUpdate = (table: Table, id: string, row: Row, text?: string) => run(async () => {
    const saved = await saveRow(table, row, id)
    return text ? { ok: true, text: savedText(text, saved) } : null
  })

  const nameOf = (userId: string | null) => parents.find(parent => parent.user_id === userId)?.name

  const giveMedicine = async (medication: Medication) => {
    if (!plus) {
      openPlus('health')
      return
    }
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
      const seen = last ? t('La última que sale en este móvil es de {0}.', formatWhen(last.started_at)) : t('En este móvil no sale ninguna dosis.')
      if (!window.confirm(t('Sin conexión no se puede saber si ya le han dado {0}. {1}\n\nPreguntad antes. ¿Apuntar la dosis?', medication.name, seen))) return
    }
    if (last) {
      const elapsed = minutesBetween(last.started_at, new Date())
      if (elapsed < (medication.interval_hours ?? 1) * 60) {
        const who = nameOf(last.logged_by)
        const ok = window.confirm(
          [
            t('{0}: la última dosis fue {1}, hace {2}.', medication.name, formatWhen(last.started_at) + (who ? ` (${who})` : ''), formatDuration(elapsed)),
            medication.interval_hours && t('Habéis puesto cada {0} h.', medication.interval_hours),
          ].filter(Boolean).join(' ') + '\n\n' + t('¿Apuntar otra dosis?'))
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
    }, t('{0} apuntado', medication.name))
  }

  return (
    <BabyContext.Provider value={{
      user, parents, data, reminder, push, version, refresh, openForm, openBottle, quickAdd, quickUpdate, giveMedicine, nameOf, openIllness,
      babyName: data.settings.name, family, baby, plus, openPlus, openBabies, reloadFamily,
      notify: setToast, offline,
    }}>
      <SyncBanner offline={offline || failed} onRetry={() => void refresh()} />
      {children}
      {toast && (
        <div role={toast.ok ? 'status' : 'alert'} className={`toast ${toast.ok ? '' : 'toast-error'}`}>
          <span>{toast.text}</span>
          {toast.undo && <button className="underline font-bold" onClick={toast.undo}>{t('Deshacer')}</button>}
        </div>
      )}
    </BabyContext.Provider>
  )
}


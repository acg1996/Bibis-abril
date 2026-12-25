import { MILK_LABELS, type BabyEvent, type Feeding, type Medication, type VitaminDLog } from '../types'
import { formatDuration, minutesBetween } from '../utils/dateHelpers'
import type { DayRecords } from './db'
import type { EntityId } from './entities'

export interface Entry {
  key: string
  entity: EntityId
  at: string
  title: string
  detail: string
  notes: string | null
  loggedBy: string | null
  photo: string | null
  record: Feeding | VitaminDLog | BabyEvent
}

const duration = (start: string, end: string | null) =>
  end ? formatDuration(minutesBetween(start, end)) : 'En curso'

const decimal = (value: number) => String(value).replace('.', ',')

const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ')

export function describeFeeding(f: Feeding) {
  return f.milk_type === 'Pecho'
    ? { title: 'Pecho', detail: join(f.side, duration(f.created_at, f.ended_at)) }
    : { title: `${f.amount_ml} ml`, detail: MILK_LABELS[f.milk_type] ?? f.milk_type }
}

export function describeEvent(e: BabyEvent, medications: Medication[]): { title: string; detail: string } {
  switch (e.kind) {
    case 'diaper': return { title: 'Pañal', detail: e.detail ?? '' }
    case 'sleep': return { title: 'Sueño', detail: duration(e.started_at, e.ended_at) }
    case 'bath': return { title: 'Baño', detail: '' }
    case 'medicine': return { title: medications.find(m => m.id === e.medication_id)?.name ?? 'Medicina', detail: e.detail ?? '' }
    case 'temperature': return { title: `${decimal(e.temperature ?? 0)} °C`, detail: 'Temperatura' }
    case 'symptom': return { title: e.detail ?? 'Síntoma', detail: 'Síntoma' }
    case 'milestone': return { title: e.detail ?? 'Hito', detail: 'Hito' }
    case 'growth': return {
      title: 'Medidas',
      detail: join(e.weight_kg != null && `${decimal(e.weight_kg)} kg`, e.height_cm != null && `${decimal(e.height_cm)} cm`,
        e.head_cm != null && `cabeza ${decimal(e.head_cm)} cm`),
    }
  }
}

/** Une tomas, vitamina D y el resto de registros en una sola lista cronológica. */
export function toEntries({ feedings, vitamins, events }: DayRecords, medications: Medication[]): Entry[] {
  return [
    ...feedings.map((f): Entry => ({
      key: `f${f.id}`, entity: f.milk_type === 'Pecho' ? 'breast' : 'feeding', at: f.created_at, ...describeFeeding(f),
      notes: f.notes, loggedBy: f.logged_by, photo: null, record: f,
    })),
    ...vitamins.map((v): Entry => ({
      key: `v${v.id}`, entity: 'vitamin', at: v.created_at, title: 'Vitamina D', detail: 'Suplemento',
      notes: null, loggedBy: v.logged_by, photo: null, record: v,
    })),
    ...events.map((e): Entry => ({
      key: `e${e.id}`, entity: e.kind, at: e.started_at, ...describeEvent(e, medications),
      notes: e.notes, loggedBy: e.logged_by, photo: e.photo_path, record: e,
    })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
}

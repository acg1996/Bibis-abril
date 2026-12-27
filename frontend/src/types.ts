import { t } from './lib/i18n'
export type MilkType = 'Materna' | 'Formula' | 'Mezcla' | 'Pecho'

export interface Feeding {
  id: string
  created_at: string
  amount_ml: number
  milk_type: MilkType
  notes: string | null
  interval_minutes: number | null
  side: string | null
  ended_at: string | null
  logged_by: string | null
  /** Cuándo se apuntó; vacío en los registros antiguos. */
  saved_at?: string | null
}

export interface VitaminDLog {
  id: string
  created_at: string
  took: boolean
  logged_by: string | null
  saved_at?: string | null
}

export type EventKind = 'diaper' | 'sleep' | 'bath' | 'medicine' | 'temperature' | 'symptom' | 'growth' | 'milestone'

export interface BabyEvent {
  id: string
  kind: EventKind
  started_at: string
  ended_at: string | null
  detail: string | null
  temperature: number | null
  weight_kg: number | null
  height_cm: number | null
  head_cm: number | null
  photo_path: string | null
  medication_id: string | null
  illness_id: string | null
  notes: string | null
  logged_by: string | null
  saved_at?: string | null
}

export interface Illness {
  id: string
  title: string
  started_on: string
  ended_on: string | null
  notes: string | null
}

export interface Medication {
  id: string
  name: string
  dose: string | null
  interval_hours: number | null
  remind: boolean
  active: boolean
  ends_on: string | null
  illness_id: string | null
  notes: string | null
}

export interface Appointment {
  id: string
  title: string
  starts_at: string
  place: string | null
  parent_id: string | null
  illness_id: string | null
  questions: string | null
  outcome: string | null
  notes: string | null
}

export interface Vaccine {
  id: string
  name: string
  due_on: string | null
  given_on: string | null
  notes: string | null
}

export interface ShoppingItem {
  id: string
  name: string
  done: boolean
}

export type Sex = 'f' | 'm'

export interface BabyProfile {
  id: string
  sex: Sex | null
  birth_date: string | null
  blood_type: string | null
  allergies: string | null
  conditions: string | null
  contacts: string | null
}

export interface AppSettings {
  id: string
  name: string
  interval_minutes: number
  last_backup_at: string | null
  created_at: string
}

export interface Parent {
  user_id: string
  name: string
}

export interface Alarm {
  id: string
  for_user: string
  created_by: string
  acknowledged_at: string | null
}

export const DEFAULT_INTERVAL_MINUTES = 120

/** En la base de datos va siempre en castellano; se traduce al enseñarlo. */
export const DIAPER_LABELS: Record<string, string> = { Pis: t('Pis'), Caca: t('Caca'), 'Pis y caca': t('Pis y caca') }
export const SIDE_LABELS: Record<string, string> = { Izquierdo: t('Izquierdo'), Derecho: t('Derecho'), Ambos: t('Ambos') }

export const MILK_LABELS: Record<MilkType, string> = {
  Materna: t('Materna'),
  Formula: t('Fórmula'),
  Mezcla: t('Mezcla'),
  Pecho: t('Pecho'),
}

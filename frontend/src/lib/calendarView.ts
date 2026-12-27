import type { DayRecords } from './db'
import type { BabyData } from './baby'
import { number, t } from './i18n'
import { addDays, dayKey, minutesWithin, parseDay } from '../utils/dateHelpers'

/** Qué se marca en el calendario. Se guarda en cada móvil: cada uno tiene el suyo. */

export const MARKS = [
  { id: 'appointment', label: t('Citas'), one: t('cita') },
  { id: 'vaccine', label: t('Vacunas'), one: t('vacuna') },
  { id: 'milestone', label: t('Hitos'), one: t('hito') },
  { id: 'bath', label: t('Baños'), one: t('baño') },
  { id: 'poop', label: t('Cacas'), one: t('caca') },
  { id: 'pee', label: t('Pis'), one: t('pis') },
  { id: 'bottle', label: t('Biberones'), one: t('biberón') },
  { id: 'breast', label: t('Pecho'), one: t('pecho') },
  { id: 'sleep', label: t('Sueño'), one: t('sueño') },
  { id: 'vitamin', label: t('Vitamina D'), one: t('vitamina D') },
  { id: 'medicine', label: t('Medicinas'), one: t('medicina') },
  { id: 'temperature', label: t('Temperatura'), one: t('temperatura') },
  { id: 'symptom', label: t('Síntomas'), one: t('síntoma') },
  { id: 'growth', label: t('Medidas'), one: t('medidas') },
  { id: 'illness', label: t('Días con enfermedad'), one: t('enfermedad') },
] as const

export type MarkId = typeof MARKS[number]['id']

export const NUMBERS = [
  { id: 'none', label: t('Ninguno') },
  { id: 'poop', label: t('Cacas') },
  { id: 'diapers', label: t('Pañales') },
  { id: 'feedings', label: t('Tomas') },
  { id: 'milk', label: t('Leche (ml)') },
  { id: 'sleep', label: t('Sueño (horas)') },
] as const

export type NumberId = typeof NUMBERS[number]['id']

export interface CalendarView {
  marks: MarkId[]
  number: NumberId
}

export const DEFAULT_VIEW: CalendarView = { marks: ['appointment', 'vaccine', 'milestone', 'bath', 'illness'], number: 'none' }

const key = (userId: string) => `bibis-calendario:${userId}`

/** Lo guardado puede ser de otra versión: se quita lo que ya no exista. */
export function readView(userId: string): CalendarView {
  try {
    const saved = JSON.parse(localStorage.getItem(key(userId)) ?? 'null') as CalendarView | null
    if (!saved) return DEFAULT_VIEW
    return {
      marks: MARKS.map(mark => mark.id).filter(id => saved.marks.includes(id)),
      number: NUMBERS.find(number => number.id === saved.number)?.id ?? 'none',
    }
  } catch {
    return DEFAULT_VIEW
  }
}

export function saveView(userId: string, view: CalendarView) {
  try {
    localStorage.setItem(key(userId), JSON.stringify(view))
  } catch (error) {
    console.warn('No se pudo guardar el diseño del calendario:', error)
  }
}

const DAILY: MarkId[] = ['poop', 'pee', 'bottle', 'breast', 'sleep', 'vitamin']
/** Pañales, tomas y sueño no se cargan al abrir la app: solo si se quieren ver aquí. */
export const needsMonth = ({ marks, number }: CalendarView) => number !== 'none' || marks.some(id => DAILY.includes(id))

export interface DayCell {
  marks: MarkId[]
  number: string
  /** Cómo se lee el número en voz alta. */
  numberLabel: string
}

const decimal = (value: number) => number(Math.round(value * 10) / 10)

/** Lo que hay que pintar en cada día. */
export function buildCells(days: Date[], view: CalendarView, data: BabyData, month: DayRecords | null): Map<string, DayCell> {
  const today = dayKey()
  const found = new Map<string, Set<MarkId>>()
  const totals = new Map<string, number>()
  const add = (day: string | null, id: MarkId) => {
    if (!day) return
    if (!found.has(day)) found.set(day, new Set())
    found.get(day)!.add(id)
  }
  const count = (day: string, value: number) => totals.set(day, (totals.get(day) ?? 0) + value)

  data.appointments.forEach(a => add(dayKey(a.starts_at), 'appointment'))
  data.vaccines.forEach(v => add(v.given_on ?? v.due_on, 'vaccine'))
  data.events.forEach(e => { if (e.kind !== 'diaper' && e.kind !== 'sleep') add(dayKey(e.started_at), e.kind) })
  days.map(day => dayKey(day)).filter(day => data.illnesses.some(i => i.started_on <= day && day <= (i.ended_on ?? today)))
    .forEach(day => add(day, 'illness'))

  month?.vitamins.forEach(v => add(dayKey(v.created_at), 'vitamin'))
  month?.feedings.forEach(f => {
    const day = dayKey(f.created_at)
    add(day, f.milk_type === 'Pecho' ? 'breast' : 'bottle')
    if (view.number === 'feedings') count(day, 1)
    if (view.number === 'milk' && f.milk_type !== 'Pecho') count(day, f.amount_ml)
  })
  month?.events.forEach(e => {
    if (e.kind === 'diaper') {
      const day = dayKey(e.started_at)
      const detail = e.detail?.toLowerCase() ?? ''
      const poop = detail.includes('caca')
      if (poop) add(day, 'poop')
      if (detail.includes('pis')) add(day, 'pee')
      if (view.number === 'diapers' || (view.number === 'poop' && poop)) count(day, 1)
    }
    if (e.kind === 'sleep') {
      // Un sueño puede cruzar la medianoche: cuenta en cada día la parte que le toca.
      const end = e.ended_at ? new Date(e.ended_at) : new Date()
      for (let day = parseDay(dayKey(e.started_at)); day < end; day = addDays(day, 1)) {
        const minutes = minutesWithin(e.started_at, e.ended_at, day, addDays(day, 1))
        if (minutes <= 0) continue
        add(dayKey(day), 'sleep')
        if (view.number === 'sleep') count(dayKey(day), minutes / 60)
      }
    }
  })

  const unit = NUMBERS.find(number => number.id === view.number)!.label.toLowerCase()
  return new Map(days.map(date => {
    const day = dayKey(date)
    const total = totals.get(day)
    return [day, {
      marks: MARKS.map(mark => mark.id).filter(id => view.marks.includes(id) && found.get(day)?.has(id)),
      number: total ? decimal(total) : '',
      numberLabel: total ? `${unit}: ${decimal(total)}` : '',
    }]
  }))
}

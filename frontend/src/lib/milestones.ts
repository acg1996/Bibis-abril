import type { BabyEvent } from '../types'
import { dayKey, parseDay, toLocalInput } from '../utils/dateHelpers'

export interface MilestoneIdea {
  name: string
  /** Día en que cae (AAAA-MM-DD), si depende del calendario. */
  day?: string
}

export interface MilestoneGroup { label: string; ideas: MilestoneIdea[] }

const IDEAS: [string, string[]][] = [
  ['Primeros días', ['Llegada a casa', 'Se le cae el cordón', 'Primer baño', 'Primer paseo', 'Conoce a los abuelos', 'Primera noche en su cuna']],
  ['Primeros meses', ['Primera sonrisa', 'Primera carcajada', 'Sostiene la cabeza', 'Descubre sus manos', 'Coge un juguete', 'Duerme toda la noche']],
  ['Dientes y comida', ['Primer diente', 'Primer cepillado de dientes', 'Primera papilla', 'Primera fruta', 'Bebe en vaso', 'Come sola']],
  ['Se mueve', ['Se da la vuelta', 'Se sienta sola', 'Gatea', 'Se pone de pie', 'Primeros pasos']],
  ['Habla y gestos', ['Primer balbuceo', 'Da palmas', 'Dice adiós con la mano', 'Primer beso', 'Dice mamá', 'Dice papá', 'Primera palabra']],
  ['Primeras veces', ['Primer viaje', 'Primera vez en la playa', 'Primer baño en la piscina', 'Primera vez en la nieve', 'Primera visita al zoo', 'Primer corte de pelo', 'Primeros zapatos', 'Primer día de guardería']],
]

/** La primera vez que llega una fecha después de nacer. `find` da su día en un año. */
const firstAfter = (birth: Date, find: (year: number) => Date) => {
  const date = find(birth.getFullYear())
  return date > birth ? date : find(birth.getFullYear() + 1)
}

/** El mismo día del mes, o el último si ese mes es más corto. */
const monthsAfter = (birth: Date, months: number) => {
  const last = new Date(birth.getFullYear(), birth.getMonth() + months + 1, 0)
  return new Date(last.getFullYear(), last.getMonth(), Math.min(birth.getDate(), last.getDate()))
}

const DATES: [string, (birth: Date) => Date][] = [
  ['Primer mes', birth => monthsAfter(birth, 1)],
  ['Medio año', birth => monthsAfter(birth, 6)],
  ['Primer cumpleaños', birth => monthsAfter(birth, 12)],
  ['Primera Navidad', birth => firstAfter(birth, year => new Date(year, 11, 25))],
  ['Primera Nochevieja', birth => firstAfter(birth, year => new Date(year, 11, 31))],
  ['Primeros Reyes', birth => firstAfter(birth, year => new Date(year, 0, 6))],
  ['Primer Día del Padre', birth => firstAfter(birth, year => new Date(year, 2, 19))],
  // Primer domingo de mayo.
  ['Primer Día de la Madre', birth => firstAfter(birth, year => new Date(year, 4, 1 + (7 - new Date(year, 4, 1).getDay()) % 7))],
  ['Primer Halloween', birth => firstAfter(birth, year => new Date(year, 9, 31))],
]

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()

/** Los hitos de la lista que aún no se han apuntado. */
export function pendingMilestones(events: BabyEvent[], birth?: string | null): MilestoneGroup[] {
  const done = new Set(events.filter(e => e.kind === 'milestone').map(e => normalize(e.detail ?? '')))
  const dates = DATES.map(([name, find]): MilestoneIdea => ({ name, day: birth ? dayKey(find(parseDay(birth))) : undefined }))
    .sort((a, b) => (a.day ?? '').localeCompare(b.day ?? ''))
  return [
    { label: 'Fechas especiales', ideas: dates },
    ...IDEAS.map(([label, names]) => ({ label, ideas: names.map((name): MilestoneIdea => ({ name })) })),
  ].map(group => ({ ...group, ideas: group.ideas.filter(idea => !done.has(normalize(idea.name))) }))
    .filter(group => group.ideas.length > 0)
}

export const isUpcoming = (idea: MilestoneIdea) => idea.day !== undefined && idea.day > dayKey()

/** Fecha que se propone al apuntarlo: la suya si ya pasó, o ahora. */
export const milestoneTime = ({ day }: MilestoneIdea) => day && day < dayKey() ? `${day}T12:00` : toLocalInput()

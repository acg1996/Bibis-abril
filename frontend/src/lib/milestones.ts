import type { BabyEvent } from '../types'
import { t } from './i18n'
import { dayKey, parseDay, toLocalInput } from '../utils/dateHelpers'

export interface MilestoneIdea {
  /** En castellano: es lo que se guarda, para que cada persona lo vea en su idioma. */
  name: string
  /** Día en que cae (AAAA-MM-DD), si depende del calendario. */
  day?: string
}

export interface MilestoneGroup { label: string; ideas: MilestoneIdea[] }

const IDEAS: [string, string[]][] = [
  ['Primeros días', ['Llegada a casa', 'Se le cae el cordón', 'Primer baño', 'Primer paseo', 'Conoce a los abuelos', 'Primera noche en su cuna']],
  ['Primeros meses', ['Primera sonrisa', 'Primera carcajada', 'Sostiene la cabeza', 'Descubre sus manos', 'Coge un juguete', 'Duerme toda la noche']],
  ['Dientes y comida', ['Primer diente', 'Primer cepillado de dientes', 'Primera papilla', 'Primera fruta', 'Bebe en vaso', 'Come sin ayuda']],
  ['Se mueve', ['Se da la vuelta', 'Se sienta sin apoyo', 'Gatea', 'Se pone de pie', 'Primeros pasos']],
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

/** Su fecha es la de España: en otros países cae en otro día o no se celebra. */
const inSpain = /Madrid|Ceuta|Canary/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)
const SPANISH = ['Primeros Reyes', 'Primer Día del Padre', 'Primer Día de la Madre']

const NAMES = [...IDEAS.flatMap(([, names]) => names), ...DATES.map(([name]) => name)]
/** Como se llamaban antes algunos. */
const OLD_NAMES: Record<string, string> = { 'come sola': 'Come sin ayuda', 'se sienta sola': 'Se sienta sin apoyo' }

/** Un hito, en el idioma de quien lo lee. Los que no son de la lista se quedan como se escribieron. */
export const milestoneName = (detail: string | null) => detail && NAMES.includes(detail) ? t(detail) : detail ?? ''

/** Lo escrito, tal como se guarda: si es de la lista, con su nombre en castellano. */
export const milestoneKey = (text: string) => NAMES.find(name => normalize(t(name)) === normalize(text)) ?? text

/** Los hitos de la lista que aún no se han apuntado. */
export function pendingMilestones(events: BabyEvent[], birth?: string | null): MilestoneGroup[] {
  const done = new Set(events.filter(e => e.kind === 'milestone').map(e => normalize(OLD_NAMES[normalize(e.detail ?? '')] ?? e.detail ?? '')))
  const dates = DATES.map(([name, find]): MilestoneIdea => ({ name, day: birth && (inSpain || !SPANISH.includes(name)) ? dayKey(find(parseDay(birth))) : undefined }))
    .sort((a, b) => (a.day ?? '').localeCompare(b.day ?? ''))
  return [
    { label: t('Fechas especiales'), ideas: dates },
    ...IDEAS.map(([label, names]) => ({ label: t(label), ideas: names.map((name): MilestoneIdea => ({ name })) })),
  ].map(group => ({ ...group, ideas: group.ideas.filter(idea => !done.has(normalize(idea.name))) }))
    .filter(group => group.ideas.length > 0)
}

export const isUpcoming = (idea: MilestoneIdea) => idea.day !== undefined && idea.day > dayKey()

/** Fecha que se propone al apuntarlo: la suya si ya pasó, o ahora. */
export const milestoneTime = ({ day }: MilestoneIdea) => day && day < dayKey() ? `${day}T12:00` : toLocalInput()

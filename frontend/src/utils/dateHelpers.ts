import { locale, plural, t } from '../lib/i18n'

type DateInput = Date | string

const pad = (n: number) => String(n).padStart(2, '0')

export const formatTime = (date: DateInput) =>
  new Date(date).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })

export const formatDate = (date: DateInput) =>
  new Date(date).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })

/** Día y mes. */
export const formatShortDate = (date: DateInput) => new Date(date).toLocaleDateString(locale, { day: '2-digit', month: '2-digit' })

export const startOfDay = (date: DateInput = new Date()) => {
  const day = new Date(date)
  day.setHours(0, 0, 0, 0)
  return day
}

export const addDays = (date: Date, days: number) => {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

/** Clave local AAAA-MM-DD, el mismo formato que las columnas "date" de la base de datos. */
export const dayKey = (date: DateInput = new Date()) => {
  const d = new Date(date)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Fecha local a partir de AAAA-MM-DD (new Date() la leería en UTC). */
export const parseDay = (key: string) => {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export const formatDay = (key: string) => formatDate(parseDay(key))

/** Valor para un campo datetime-local. */
export const toLocalInput = (date: DateInput = new Date()) => {
  const d = new Date(date)
  return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export const isToday = (date: DateInput) => dayKey(date) === dayKey()

export const formatWhen = (date: DateInput) => {
  if (isToday(date)) return t('hoy, {0}', formatTime(date))
  if (dayKey(date) === dayKey(addDays(new Date(), 1))) return t('mañana, {0}', formatTime(date))
  if (dayKey(date) === dayKey(addDays(new Date(), -1))) return t('ayer, {0}', formatTime(date))
  return `${formatDate(date)}, ${formatTime(date)}`
}

export const formatDuration = (minutes: number) => {
  const total = Math.max(0, Math.round(minutes))
  return total < 60 ? `${total} min` : `${Math.floor(total / 60)} h ${pad(total % 60)} min`
}

export const minutesBetween = (from: DateInput, to: DateInput) =>
  (new Date(to).getTime() - new Date(from).getTime()) / 60000

/** Minutos de un tramo que caen dentro de un periodo. Sin final = sigue en curso. */
export const minutesWithin = (start: string, end: string | null, from: Date, to: Date, now = new Date()) =>
  Math.max(0, (Math.min(new Date(end ?? now).getTime(), to.getTime()) - Math.max(new Date(start).getTime(), from.getTime())) / 60000)

export const formatAge = (birthKey: string, now = new Date()) => {
  const birth = parseDay(birthKey)
  let months = (now.getFullYear() - birth.getFullYear()) * 12 + now.getMonth() - birth.getMonth()
  const anniversary = (count: number) => {
    const last = new Date(birth.getFullYear(), birth.getMonth() + count + 1, 0).getDate()
    return new Date(birth.getFullYear(), birth.getMonth() + count, Math.min(birth.getDate(), last))
  }
  if (anniversary(months) > now) months--
  if (months < 0) return ''
  const days = Math.round((startOfDay(now).getTime() - anniversary(months).getTime()) / 86400000)
  if (months >= 24) return t('{0} años', Math.floor(months / 12))
  return [months > 0 && plural(months, t('{0} mes', months), t('{0} meses', months)), (days > 0 || months === 0) && plural(days, t('{0} día', days), t('{0} días', days))]
    .filter(Boolean).join(t(' y '))
}

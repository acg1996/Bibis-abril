type DateInput = Date | string

export const formatTime = (date: DateInput) =>
  new Date(date).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })

export const formatDate = (date: DateInput) =>
  new Date(date).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })

export const startOfDay = (date: DateInput = new Date()) => {
  const day = new Date(date)
  day.setHours(0, 0, 0, 0)
  return day
}

export const isToday = (date: DateInput) =>
  startOfDay(date).getTime() === startOfDay().getTime()

/** Hora si es de hoy; fecha y hora si es de otro día. */
export const formatWhen = (date: DateInput) =>
  isToday(date) ? formatTime(date) : `${formatDate(date)}, ${formatTime(date)}`

export const calculateNextFeeding = (lastFeedingDate: DateInput, intervalMinutes: number) =>
  new Date(new Date(lastFeedingDate).getTime() + intervalMinutes * 60000)

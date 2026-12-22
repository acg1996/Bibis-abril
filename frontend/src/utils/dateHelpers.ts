export const formatTime = (date: Date) => {
  return new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export const isToday = (date: Date) => {
  const today = new Date()
  return date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear()
}

export const calculateNextFeeding = (lastFeedingDate: Date, intervalMinutes: number) => {
  const nextDate = new Date(lastFeedingDate.getTime() + intervalMinutes * 60000)
  return nextDate
}

import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export async function registerReminderWorker() {
  if (!('serviceWorker' in navigator)) return null
  return navigator.serviceWorker.register(`${import.meta.env.BASE_URL}reminder-worker.js`)
}

export function useFeedingReminder() {
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(
    () => 'Notification' in window ? Notification.permission : 'unsupported'
  )
  const [due, setDue] = useState(false)
  const [message, setMessage] = useState('')

  const enable = async () => {
    if (!('Notification' in window)) {
      setMessage('En iPhone, añade Bibis a la pantalla de inicio y ábrela desde su icono.')
      return
    }
    try {
      const result = await Notification.requestPermission()
      setPermission(result)
      setMessage(result === 'granted'
        ? 'Notificaciones activadas mientras Bibis esté abierta.'
        : 'Puedes revisar el permiso en Ajustes del dispositivo.')
      if (result === 'granted') await registerReminderWorker()
    } catch {
      setMessage('No se pudo activar el permiso. En iPhone, abre Bibis desde la pantalla de inicio.')
    }
  }

  useEffect(() => {
    void registerReminderWorker().catch(() => {})
    let active = true
    let checking = false
    const check = async () => {
      if (checking) return
      checking = true
      try {
        const { data, error } = await supabase.from('feedings')
          .select('id,created_at,interval_minutes')
          .order('created_at', { ascending: false }).limit(1).maybeSingle()
        if (!active || error) return
        if (!data) { setDue(false); return }
        const minutes = Number(data.interval_minutes) || 120
        const time = new Date(data.created_at).getTime() + minutes * 60000
        const isDue = Date.now() >= time
        setDue(isDue)
        const key = `${data.id}:${time}`
        if (!isDue || !('Notification' in window) || Notification.permission !== 'granted') return
        if (localStorage.getItem('bibis-last-reminder') === key) return
        const registration = await registerReminderWorker()
        if (registration) {
          await navigator.serviceWorker.ready
          await registration.showNotification('¡Hora del bibi!', {
            body: 'Ya toca la próxima toma.',
            icon: `${import.meta.env.BASE_URL}icon-192.png`,
            tag: 'bibis-next-feeding',
          })
        } else {
          new Notification('¡Hora del bibi!', { body: 'Ya toca la próxima toma.' })
        }
        localStorage.setItem('bibis-last-reminder', key)
      } catch (error) {
        console.warn('No se pudo comprobar el recordatorio', error)
      } finally {
        checking = false
      }
    }
    void check()
    const timer = window.setInterval(check, 30000)
    const onVisible = () => { if (!document.hidden) void check() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [permission])

  return { permission, due, message, enable }
}

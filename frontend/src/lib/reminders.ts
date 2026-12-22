import { useEffect, useState } from 'react'
import { DEFAULT_INTERVAL_MINUTES } from '../types'
import { supabase } from './supabase'

const FEEDING_SAVED = 'bibis-feeding-saved'
const REFRESH_MS = 120000 // consulta a Supabase
const CHECK_MS = 15000 // comprobación local, sin red

/** Avisa al recordatorio de que hay una toma nueva para que recalcule la próxima. */
export const notifyFeedingSaved = () => window.dispatchEvent(new Event(FEEDING_SAVED))

async function registerReminderWorker() {
  if (!('serviceWorker' in navigator)) return null
  return navigator.serviceWorker.register(`${import.meta.env.BASE_URL}reminder-worker.js`)
}

async function showReminder() {
  const title = '¡Hora del bibi!'
  const body = 'Ya toca la próxima toma.'
  const registration = await registerReminderWorker()
  if (!registration) {
    new Notification(title, { body })
    return
  }
  await navigator.serviceWorker.ready
  await registration.showNotification(title, {
    body,
    icon: `${import.meta.env.BASE_URL}icon-192.png`,
    tag: 'bibis-next-feeding',
  })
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
    let active = true
    let next: { key: string; time: number } | null = null

    const check = async () => {
      const isDue = next !== null && Date.now() >= next.time
      setDue(isDue)
      if (!isDue || !next || permission !== 'granted') return
      const { key } = next
      if (localStorage.getItem('bibis-last-reminder') === key) return
      // Se marca antes de mostrarlo para que dos comprobaciones seguidas no lo repitan.
      localStorage.setItem('bibis-last-reminder', key)
      try {
        await showReminder()
      } catch (error) {
        localStorage.removeItem('bibis-last-reminder')
        console.warn('No se pudo mostrar el recordatorio:', error)
      }
    }

    const refresh = async () => {
      if (document.hidden) return
      const { data, error } = await supabase.from('feedings')
        .select('id,created_at,interval_minutes')
        .order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (!active || error) return
      if (data) {
        const minutes = data.interval_minutes || DEFAULT_INTERVAL_MINUTES
        const time = new Date(data.created_at).getTime() + minutes * 60000
        next = { key: `${data.id}:${time}`, time }
      } else {
        next = null
      }
      void check()
    }

    const onChange = () => void refresh()
    void refresh()
    const refreshTimer = window.setInterval(onChange, REFRESH_MS)
    const checkTimer = window.setInterval(() => void check(), CHECK_MS)
    document.addEventListener('visibilitychange', onChange)
    window.addEventListener(FEEDING_SAVED, onChange)
    return () => {
      active = false
      clearInterval(refreshTimer)
      clearInterval(checkTimer)
      document.removeEventListener('visibilitychange', onChange)
      window.removeEventListener(FEEDING_SAVED, onChange)
    }
  }, [permission])

  return { permission, due, message, enable }
}

export type FeedingReminder = ReturnType<typeof useFeedingReminder>

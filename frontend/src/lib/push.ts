import { useCallback, useEffect, useState } from 'react'
import { language, t } from './i18n'
import { supabase } from './supabase'

export type PushStatus = 'loading' | 'unsupported' | 'denied' | 'off' | 'on'

const isSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function getRegistration() {
  await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}reminder-worker.js`)
  return navigator.serviceWorker.ready
}

const decodeKey = (key: string) => {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base64), char => char.charCodeAt(0))
}

const sameKey = (a: ArrayBuffer | null, b: Uint8Array) => {
  if (!a || a.byteLength !== b.length) return false
  return new Uint8Array(a).every((byte, i) => byte === b[i])
}

/** Registra este dispositivo a nombre del usuario conectado. */
async function subscribe() {
  const registration = await getRegistration()
  const { data: publicKey, error } = await supabase.rpc('get_push_public_key')
  if (error) throw error
  if (!publicKey) throw new Error('El servidor aún no tiene las claves de los avisos')

  const key = decodeKey(publicKey)
  let subscription = await registration.pushManager.getSubscription()
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })

  const { endpoint, keys } = subscription.toJSON()
  const { error: saveError } = await supabase.rpc('save_push_subscription', {
    p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth, p_language: language,
  })
  if (saveError) throw saveError
}

/** Quita los avisos de este dispositivo. */
export async function unsubscribePush() {
  if (!isSupported()) return
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint)
  await subscription.unsubscribe()
}

export function usePush() {
  const [status, setStatus] = useState<PushStatus>('loading')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!isSupported()) { setStatus('unsupported'); return }
    if (Notification.permission === 'denied') { setStatus('denied'); return }
    if (Notification.permission !== 'granted') { setStatus('off'); return }
    // El navegador puede renovar la suscripción: se vuelve a guardar al abrir la app.
    const sync = async () => {
      const registration = await getRegistration()
      if (!await registration.pushManager.getSubscription()) { setStatus('off'); return }
      setStatus('on')
      await subscribe()
    }
    sync().catch(error => {
      // Sin conexión la suscripción sigue siendo válida.
      console.error('Error al sincronizar avisos:', error)
      if (navigator.onLine) setStatus('off')
    })
  }, [])

  const enable = useCallback(async () => {
    if (!isSupported()) {
      setMessage(t('En iPhone, añade Bibis a la pantalla de inicio y ábrela desde su icono.'))
      return
    }
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setStatus(permission === 'denied' ? 'denied' : 'off')
        setMessage(t('Permite las notificaciones de Bibis en los ajustes del dispositivo.'))
        return
      }
      await subscribe()
      setStatus('on')
      setMessage(t('Avisos activados, también con Bibis cerrada.'))
    } catch (error) {
      console.error('Error al activar avisos:', error)
      setMessage(t('No se pudieron activar los avisos. Inténtalo de nuevo.'))
    }
  }, [])

  const disable = useCallback(async () => {
    try {
      await unsubscribePush()
      setStatus('off')
      setMessage(t('Avisos desactivados en este dispositivo.'))
    } catch {
      setMessage(t('No se pudieron desactivar los avisos.'))
    }
  }, [])

  const test = useCallback(async () => {
    const { error } = await supabase.rpc('send_test_push')
    setMessage(error ? t('No se pudo enviar la prueba.') : t('Prueba enviada: debería llegar en unos segundos.'))
  }, [])

  return { status, message, enable, disable, test }
}

export type Push = ReturnType<typeof usePush>

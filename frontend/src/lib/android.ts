import { useEffect, useState } from 'react'
import { supabase } from './supabase'

/** Lo que ofrece la app de Android (carpeta /android). En la web y en el iPhone no existe. */
interface AndroidApp {
  /** `time` en milisegundos. Con `ring` suena una alarma; sin él, solo un aviso. */
  schedule: (feedingId: string, time: number, ring: boolean) => void
  /** Deja de sonar en este dispositivo. */
  stop: (feedingId: string) => void
  /** Toma cuya alarma se paró desde la pantalla de Android. */
  stoppedAlarm: () => string
  linkedTo: () => string
  link: (url: string, apiKey: string, deviceKey: string, userId: string) => void
  forget: () => void
  status: () => string
  fix: (what: string) => void
  test: () => void
  /** Pregunta ya al servidor por la próxima toma. */
  sync: () => void
  setLanguage: (language: string) => void
  /** Precios de Google Play, en JSON. Cuando llegan se lanza `bibis-precios`. */
  prices: () => string
  /** Al comprar se lanza `bibis-compra`. */
  buy: (plan: string, userId: string) => void
  /** Compras que el servidor aún no ha confirmado, en JSON. */
  purchases: () => string
  purchaseConfirmed: (token: string) => void
  manageSubscription: () => void
  look: (color: string, dark: boolean) => void
  beginFile: (name: string, type: string) => void
  addToFile: (base64: string) => void
  endFile: () => void
}

declare global {
  interface Window { BibisAndroid?: AndroidApp }
}

export const android = window.BibisAndroid

/** Permite que la app consulte la próxima alarma aunque esté cerrada, sin guardar ninguna contraseña. */
export async function linkAndroid(userId: string) {
  if (!android || android.linkedTo() === userId) return
  const { data, error } = await supabase.rpc('link_alarm_device')
  if (error || !data) {
    console.warn('La app solo sabrá de las alarmas que vea al abrirse:', error)
    return
  }
  android.link(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, data as string, userId)
}

const CHUNK = 768 * 1024 // múltiplo de 3, para poder unir los trozos en base64

/** El navegador de la app no descarga archivos: se los pasa a Android y él pregunta dónde guardarlos. */
export async function saveInAndroid(file: File) {
  android!.beginFile(file.name, file.type || 'application/octet-stream')
  for (let from = 0; from < file.size; from += CHUNK) {
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => reject(reader.error!)
      reader.readAsDataURL(file.slice(from, from + CHUNK))
    })
    android!.addToFile(text.slice(text.indexOf(',') + 1))
  }
  android!.endFile()
}

export interface AndroidStatus {
  notifications: boolean
  /** Permiso de alarmas exactas. */
  exact: boolean
  fullScreen: boolean
  battery: boolean
  volume: boolean
  linked: boolean
}

export function useAndroidStatus() {
  const read = () => android ? JSON.parse(android.status()) as AndroidStatus : null
  const [status, setStatus] = useState(read)
  useEffect(() => {
    // Los permisos se cambian fuera de la app: se vuelve a mirar al regresar.
    const timer = window.setInterval(() => setStatus(read()), 2000)
    return () => clearInterval(timer)
  }, [])
  return status
}

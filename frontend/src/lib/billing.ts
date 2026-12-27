import { useEffect, useState } from 'react'
import { android } from './android'
import { language, locale, t } from './i18n'
import { PLANS, type PlanId } from './plan'
import { supabase } from './supabase'

/**
 * Pagos. La app nunca decide si alguien ha pagado: solo abre la compra.
 * Quien lo confirma con Stripe o con Google y lo apunta en `subscriptions` es el servidor,
 * con tres funciones que aún no existen (ver comercial/README.md): pagar, gestionar-pago y compra-google.
 */

const euros = (value: number) => value.toLocaleString(locale, { style: 'currency', currency: 'EUR' })

export interface Prices { month: string; year: string; saving: number; monthlyOfYear: string | null }

const webPrices: Prices = {
  month: euros(PLANS.month.price),
  year: euros(PLANS.year.price),
  saving: Math.round((1 - PLANS.year.price / (PLANS.month.price * 12)) * 100),
  monthlyOfYear: euros(PLANS.year.price / 12),
}

/** En Android, el precio de Google Play, con la moneda e impuestos de cada país. Null = aún no se sabe. */
export function usePrices(): Prices | null {
  const read = (): Prices | null => {
    if (!android) return webPrices
    const saved = JSON.parse(android.prices()) as Partial<Record<PlanId, { text: string; micros: number }>>
    if (!saved.month || !saved.year) return null
    return { month: saved.month.text, year: saved.year.text, saving: Math.round((1 - saved.year.micros / (saved.month.micros * 12)) * 100), monthlyOfYear: null }
  }
  const [prices, setPrices] = useState(read)
  useEffect(() => {
    if (!android) return
    const update = () => setPrices(read())
    window.addEventListener('bibis-precios', update)
    return () => window.removeEventListener('bibis-precios', update)
  }, [])
  return prices
}

const FAILED = () => t('No se pudo abrir el pago. Inténtalo de nuevo más tarde.')

async function openPage(name: string, body: Record<string, string>) {
  const { data, error } = await supabase.functions.invoke<{ url: string }>(name, { body })
  if (error || !data?.url) throw error ?? new Error('Sin dirección de pago')
  window.location.assign(data.url)
}

/** Abre la compra. Devuelve un mensaje de error, o null. */
export async function buy(plan: PlanId, userId: string): Promise<string | null> {
  if (android) {
    android.buy(plan, userId)
    return null
  }
  try {
    await openPage('pagar', { plan, language })
    return null
  } catch (error) {
    console.error('Error al abrir el pago:', error)
    return FAILED()
  }
}

/** Cambiar la tarjeta, cancelar o ver las facturas: donde se hizo la compra. */
export async function manage(provider: 'google' | 'stripe'): Promise<string | null> {
  if (provider === 'google') {
    if (android) android.manageSubscription()
    else window.open('https://play.google.com/store/account/subscriptions', '_blank', 'noopener')
    return null
  }
  // Google no permite llevar a otro sistema de pago desde su app.
  if (android) return t('Esta suscripción se hizo en la web: entra en Bibis desde el navegador para cambiarla.')
  try {
    await openPage('gestionar-pago', { language })
    return null
  } catch (error) {
    console.error('Error al abrir la suscripción:', error)
    return FAILED()
  }
}

/** Envía al servidor las compras de Google Play que aún no conoce. Devuelve si había alguna. */
export async function confirmAndroidPurchases(): Promise<boolean> {
  if (!android) return false
  const tokens = JSON.parse(android.purchases()) as string[]
  for (const token of tokens) {
    const { error } = await supabase.functions.invoke('compra-google', { body: { token } })
    if (error) throw error
    android.purchaseConfirmed(token)
  }
  return tokens.length > 0
}

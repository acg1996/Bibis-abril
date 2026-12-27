// Envía las notificaciones de Bibis. La llama la base de datos (pg_cron), nunca la web.
// Desplegar sin verificación JWT: se protege con el secreto x-avisos-secret.
import webpush from 'npm:web-push@3.6.7'

// Dirección pública de la app: quién envía los avisos.
const APP_URL = Deno.env.get('APP_URL') ?? 'https://acg1996.github.io/Bibis-abril/'
const API = `${Deno.env.get('SUPABASE_URL')}/rest/v1`
const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}')
const KEY: string = secretKeys.default ?? Object.values(secretKeys)[0] ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

interface Target { endpoint: string; p256dh: string; auth_key: string; is_alarm?: boolean; title?: string; body?: string; tag?: string; language?: string }
const TEST: Record<string, { title: string; body: string }> = {
  es: { title: 'Prueba de Bibis', body: 'Los avisos funcionan en este dispositivo.' },
  ca: { title: 'Prova de Bibis', body: 'Els avisos funcionen en aquest dispositiu.' },
  en: { title: 'Bibis test', body: 'Notifications work on this device.' },
}
interface Config { cron_secret: string; vapid_public: string | null; vapid_private: string | null }

async function api(path: string, method = 'GET', body?: unknown) {
  const headers: Record<string, string> = { apikey: KEY, 'Content-Type': 'application/json' }
  // Las claves antiguas son JWT y necesitan también esta cabecera.
  if (KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${KEY}`
  const response = await fetch(`${API}/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const text = await response.text()
  if (!response.ok) throw new Error(`${path.split('?')[0]}: ${response.status} ${text}`)
  return text ? JSON.parse(text) : null
}

const loadConfig = async (): Promise<Config> => (await api('rpc/get_push_config', 'POST', {}))[0]

async function sameSecret(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map(async value =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))))
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** Envía el aviso y reintenta dos veces si el servicio del móvil falla de forma pasajera. */
async function post(url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(4000) }).catch(error => {
      if (attempt === 3) throw error
      return null
    })
    await response?.body?.cancel()
    if (response && (attempt === 3 || (response.status < 500 && response.status !== 429))) return response
    await wait(attempt * 1000)
  }
}

async function send(target: Target, message: object, config: Config) {
  const details = webpush.generateRequestDetails(
    { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth_key } },
    JSON.stringify(message),
    {
      vapidDetails: { subject: APP_URL, publicKey: config.vapid_public!, privateKey: config.vapid_private! },
      // Si el móvil está sin conexión: una toma caduca pronto; una cita o una medicina, no.
      TTL: target.tag && !target.tag.startsWith('bibis-next-feeding') ? 3600 : 600,
      urgency: 'high',
    },
  )
  const { 'Content-Length': _length, ...headers } = details.headers
  const response = await post(details.endpoint, { method: 'POST', headers, body: details.body })
  // El móvil ya no acepta avisos (app borrada o permiso retirado).
  if (response.status === 404 || response.status === 410) {
    await api(`push_subscriptions?endpoint=eq.${encodeURIComponent(target.endpoint)}`, 'DELETE')
  }
  if (!response.ok) throw new Error(`Aviso rechazado: ${response.status}`)
}

Deno.serve(async request => {
  try {
    let config = await loadConfig()
    if (!await sameSecret(request.headers.get('x-avisos-secret') ?? '', config.cron_secret)) {
      return new Response('No autorizado', { status: 401 })
    }
    if (!config.vapid_public) {
      const keys = webpush.generateVAPIDKeys()
      await api('rpc/init_vapid_keys', 'POST', { new_public: keys.publicKey, new_private: keys.privateKey })
      config = await loadConfig()
    }

    const { test_user } = await request.json()
    const targets: Target[] = test_user
      ? await api(`push_subscriptions?select=endpoint,p256dh,auth_key,language&user_id=eq.${encodeURIComponent(test_user)}`)
      : await api('rpc/claim_due_notifications', 'POST', {})

    const results = await Promise.allSettled(targets.map(target => send(target, test_user
      ? TEST[target.language ?? 'es']
      : { title: target.title, body: target.body, tag: target.tag, alarm: target.is_alarm }, config)))
    const failed = results.filter(result => result.status === 'rejected')
    failed.forEach(result => console.error((result as PromiseRejectedResult).reason))
    return Response.json({ sent: results.length - failed.length, failed: failed.length })
  } catch (error) {
    console.error(error)
    return new Response('Error interno', { status: 500 })
  }
})

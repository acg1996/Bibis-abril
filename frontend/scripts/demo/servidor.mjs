// Un Supabase de mentira, en memoria, con la base de datos propuesta en comercial/. No sale nada a internet
// y al cerrarlo se pierde todo. Lo usan `npm run demo` y las pruebas. No sirve para publicar.
import { randomInt, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import { PGlite } from '@electric-sql/pglite'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const base64 = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const literal = value => value === null ? 'null' : `'${(typeof value === 'object' ? JSON.stringify(value) : String(value)).replaceAll("'", "''")}'`

// ---------- De la dirección que usa supabase-js a SQL ----------
const OPERATORS = { eq: '=', neq: '<>', gte: '>=', lte: '<=', gt: '>', lt: '<' }

/** `columna.eq.valor`, `columna.not.in.(a,b)`... */
function condition(text) {
  const [, column, rest] = text.match(/^(\w+)\.(.*)$/s)
  const negated = rest.startsWith('not.')
  const [, operator, raw] = (negated ? rest.slice(4) : rest).match(/^(\w+)\.(.*)$/s)
  const value = raw.replace(/^"|"$/g, '')
  const sql = operator === 'in' ? `"${column}" IN (${value.slice(1, -1).split(',').map(literal)})`
    : operator === 'is' ? `"${column}" IS ${value}`
    : `"${column}" ${OPERATORS[operator]} ${literal(value)}`
  return negated ? `NOT (${sql})` : sql
}

/** Separa por comas sin romper los paréntesis. */
function split(text) {
  const parts = ['']
  let depth = 0
  for (const char of text) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (char === ',' && depth === 0) parts.push('')
    else parts[parts.length - 1] += char
  }
  return parts
}

const either = text => split(text).map(part => part.startsWith('and(')
  ? `(${split(part.slice(4, -1)).map(condition).join(' AND ')})` : condition(part)).join(' OR ')

const RESERVED = ['select', 'order', 'limit', 'offset', 'columns', 'on_conflict', 'or']

function toSql(method, table, params, body, prefer) {
  const conditions = [...params].filter(([key]) => !RESERVED.includes(key)).map(([key, value]) => condition(`${key}.${value}`))
  if (params.get('or')) conditions.push(`(${either(params.get('or').slice(1, -1))})`)
  const where = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : ''
  const returning = prefer.includes('return=representation') ? ' RETURNING *' : ''
  if (method === 'GET') {
    const columns = split(params.get('select') ?? '*').map(column => {
      const [, name, inner] = column.match(/^(\w+)\((.*)\)$/) ?? []
      return name ? `(SELECT coalesce(json_agg(x), '[]') FROM (SELECT ${inner} FROM public.${name} WHERE feeding_id = ${table}.id) x) AS ${name}` : column
    })
    const order = params.get('order')?.split(',').map(part => part.replace(/\.(desc|asc)/, ' $1').replace('.nullslast', ' NULLS LAST')).join(',')
    return `SELECT ${columns} FROM public.${table}${where}${order ? ` ORDER BY ${order}` : ''}`
      + ['limit', 'offset'].map(key => params.get(key) ? ` ${key} ${Number(params.get(key))}` : '').join('')
  }
  if (method === 'POST') {
    const rows = [body].flat()
    const columns = Object.keys(rows[0])
    const conflict = prefer.includes('ignore-duplicates') ? ` ON CONFLICT (${params.get('on_conflict')}) DO NOTHING` : ''
    return `INSERT INTO public.${table} (${columns.map(c => `"${c}"`)}) VALUES ${rows.map(row => `(${columns.map(c => literal(row[c]))})`)}${conflict}${returning}`
  }
  if (method === 'PATCH') return `UPDATE public.${table} SET ${Object.entries(body).map(([c, v]) => `"${c}" = ${literal(v)}`)}${where}${returning}`
  return `DELETE FROM public.${table}${where}${returning}`
}

// ---------- Servidor ----------
/** `onCode(correo, código)` hace de correo electrónico. `onPush` recibe lo que se mandaría a la función de avisos. */
export async function startServer({ port, onCode = () => {}, onPush = () => {}, log = () => {} }) {
  const db = new PGlite()
  await db.exec(read('./preparar.sql'))
  await db.exec(read('../../../comercial/base_de_datos_propuesta.sql').replace(/CREATE EXTENSION.*\n/g, ''))
  await db.exec('GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role')

  const accounts = new Map() // correo → { id, password, confirmed, code }
  const photos = new Map() // ruta → imagen
  const state = { lost: false }
  const origin = `http://127.0.0.1:${port}`

  const addAccount = async (email, password, confirmed = true) => {
    const account = { id: randomUUID(), email, password, confirmed, code: null }
    accounts.set(email, account)
    await db.query('INSERT INTO auth.users VALUES ($1, $2)', [account.id, email])
    return account
  }
  const subscribe = (userId, provider, plan) => db.query(
    `INSERT INTO public.subscriptions (user_id, provider, status, paid_until, external_id)
     VALUES ($1, $2, 'active', now() + $3::interval, $4)
     ON CONFLICT (user_id, provider) DO UPDATE SET status = 'active', paid_until = EXCLUDED.paid_until`,
    [userId, provider, plan === 'year' ? '1 year' : '1 month', randomUUID()])

  /** Ejecuta como esa persona: se aplican los permisos de la base de datos. */
  let queue = Promise.resolve()
  const runAs = (role, userId, sql) => {
    const result = queue.then(() => db.transaction(async tx => {
      await tx.query("SELECT set_config('app.uid', $1, true)", [userId ?? ''])
      await tx.exec(`SET LOCAL ROLE ${role}`)
      if (/^SELECT/i.test(sql)) return (await tx.query(`SELECT coalesce(json_agg(t), '[]')::text AS j FROM (${sql}) t`)).rows[0].j
      if (/RETURNING/i.test(sql)) return (await tx.query(`WITH t AS (${sql}) SELECT coalesce(json_agg(t), '[]')::text AS j FROM t`)).rows[0].j
      await tx.exec(sql)
      return '[]'
    })).then(JSON.parse)
    queue = result.catch(() => {})
    return result
  }

  const publicUser = account => ({
    id: account.id, email: account.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
  })
  const session = account => {
    const exp = Math.floor(Date.now() / 1000) + 3600
    return {
      access_token: `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub: account.id, exp, role: 'authenticated' })}.${base64('demo')}`,
      token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: account.id, user: publicUser(account),
    }
  }
  const sendCode = account => {
    account.code = String(randomInt(1e6)).padStart(6, '0')
    onCode(account.email, account.code)
  }

  async function auth(path, method, body, userId) {
    const failure = (error_code, status = 400) => [status, { code: status, error_code, msg: error_code }]
    const byId = id => [...accounts.values()].find(account => account.id === id)
    const account = accounts.get(body?.email?.toLowerCase())
    switch (path) {
      case 'token': {
        const found = body.refresh_token ? byId(body.refresh_token) : account?.password === body.password ? account : null
        if (!found) return failure(body.refresh_token ? 'refresh_token_not_found' : 'invalid_credentials')
        return found.confirmed ? [200, session(found)] : failure('email_not_confirmed')
      }
      case 'signup': {
        const created = account ?? await addAccount(body.email.toLowerCase(), body.password, false)
        if (!created.confirmed) sendCode(created)
        return [200, { ...publicUser(created), identities: [] }]
      }
      case 'verify':
        if (!account?.code || account.code !== body.token) return failure('otp_expired', 403)
        Object.assign(account, { confirmed: true, code: null })
        return [200, session(account)]
      case 'resend': case 'recover':
        if (account && (path === 'recover' || !account.confirmed)) sendCode(account)
        return [200, {}]
      case 'logout': return [204]
      case 'user': {
        const own = byId(userId)
        if (!own) return failure('user_not_found', 403)
        if (method === 'PUT' && body.password) {
          if (own.password === body.password) return failure('same_password', 422)
          own.password = body.password
        }
        return [200, publicUser(own)]
      }
    }
    return [404, {}]
  }

  async function storage(path, method, raw, userId) {
    const sql = text => runAs('authenticated', userId, text)
    if (path.startsWith('object/list/')) {
      const { prefix } = JSON.parse(raw)
      const rows = await sql(`SELECT name FROM storage.objects WHERE bucket_id = 'hitos' AND starts_with(name, ${literal(`${prefix}/`)}) LIMIT 100`)
      return [200, rows.map(row => ({ name: row.name.split('/')[1], id: 'x', metadata: {} }))]
    }
    if (path.startsWith('object/sign/')) {
      const name = path.slice('object/sign/hitos/'.length)
      if (method === 'GET') return photos.has(name) ? [200, photos.get(name), 'image/jpeg'] : [404, {}]
      const seen = await sql(`SELECT 1 FROM storage.objects WHERE name = ${literal(name)}`)
      return seen.length > 0 ? [200, { signedURL: `/${path}?token=demo` }] : [400, { message: 'Object not found' }]
    }
    const name = path.replace(/^object\/(authenticated\/)?hitos\/?/, '')
    if (method === 'GET') {
      const seen = await sql(`SELECT 1 FROM storage.objects WHERE name = ${literal(name)}`)
      return seen.length > 0 ? [200, photos.get(name), 'image/jpeg'] : [404, { message: 'Object not found' }]
    }
    if (method === 'DELETE') {
      const { prefixes } = JSON.parse(raw)
      const gone = await sql(`DELETE FROM storage.objects WHERE name IN (${prefixes.map(literal)}) RETURNING name`)
      gone.forEach(row => photos.delete(row.name))
      return [200, gone]
    }
    await sql(`INSERT INTO storage.objects VALUES ('hitos', ${literal(name)})`)
    // La imagen llega dentro de un formulario: empieza donde empieza el JPEG.
    photos.set(name, raw.subarray(raw.indexOf(Buffer.from([0xff, 0xd8]))))
    return [200, { Key: path, Id: 'x' }]
  }

  // Página que hace de Stripe.
  const page = (title, action, button) => [200, `<!doctype html><meta name="viewport" content="width=device-width"><title>${title}</title>
    <body style="font:18px system-ui;max-width:24rem;margin:20vh auto;padding:1rem;text-align:center"><h1>${title}</h1>
    <p>Esto es la demo: no se cobra nada. En la versión real aquí se abre Stripe.</p>
    <form method="post" action="${action}"><button style="font:inherit;padding:1rem 2rem">${button}</button></form>`, 'text/html; charset=utf-8']

  async function handle(request, raw) {
    const url = new URL(request.url, origin)
    const { pathname, searchParams } = url
    let userId
    try { userId = JSON.parse(Buffer.from(request.headers.authorization.split('.')[1], 'base64url')).sub } catch { /* sin sesión */ }

    if (pathname === '/demo/pago') {
      const [user, plan, back] = ['user', 'plan', 'back'].map(key => searchParams.get(key))
      if (request.method === 'GET') return page('Pago de prueba', url.search, plan === 'year' ? 'Pagar un año' : 'Pagar un mes')
      await subscribe(user, 'stripe', plan)
      return [303, '', 'text/plain', `${back}?pago=ok`]
    }
    if (pathname === '/demo/suscripcion') {
      if (request.method === 'GET') return page('Tu suscripción', url.search, 'Cancelar la renovación')
      await db.query("UPDATE public.subscriptions SET status = 'canceled' WHERE user_id = $1", [searchParams.get('user')])
      return [303, '', 'text/plain', searchParams.get('back')]
    }
    if (pathname.startsWith('/functions/v1/')) {
      const body = JSON.parse(raw)
      const back = encodeURIComponent(`${request.headers.origin}/`)
      if (pathname.endsWith('/pagar')) return [200, { url: `${origin}/demo/pago?user=${userId}&plan=${body.plan}&back=${back}` }]
      if (pathname.endsWith('/gestionar-pago')) return [200, { url: `${origin}/demo/suscripcion?user=${userId}&back=${back}` }]
      if (pathname.endsWith('/compra-google')) { await subscribe(userId, 'google', 'month'); return [200, {}] }
      return [404, {}]
    }
    if (pathname.startsWith('/storage/v1/')) return storage(decodeURIComponent(pathname.slice(12)), request.method, raw, userId)
    const body = raw.length > 0 ? JSON.parse(raw) : null
    if (pathname.startsWith('/auth/v1/')) return auth(pathname.slice(9), request.method, body, userId)

    const target = pathname.replace('/rest/v1/', '')
    const role = request.headers.apikey?.startsWith('sb_secret') ? 'service_role' : userId ? 'authenticated' : 'anon'
    if (target.startsWith('rpc/')) {
      const name = target.slice(4)
      const rows = await runAs(role, userId, `SELECT * FROM public.${name}(${Object.entries(body ?? {}).map(([key, value]) => `${key} => ${literal(value)}`)})`)
      if (name === 'delete_account') accounts.forEach((account, email) => { if (account.id === userId) accounts.delete(email) })
      if (name === 'send_test_push') onPush((await db.query('SELECT headers, body FROM net.calls')).rows.at(-1))
      const single = rows.length > 0 && Object.keys(rows[0]).join() === name
      return [200, JSON.stringify(single ? rows[0][name] || null : rows)]
    }
    const rows = await runAs(role, userId, toSql(request.method, target, searchParams, body, request.headers.prefer ?? ''))
    if (!request.headers.accept?.includes('pgrst.object')) return [200, rows]
    return rows.length === 1 ? [200, rows[0]] : [406, { code: 'PGRST116', message: `${rows.length} filas` }]
  }

  const server = http.createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    let answer
    if (request.method === 'OPTIONS') answer = [200, {}]
    else {
      try {
        answer = await handle(request, Buffer.concat(chunks))
      } catch (error) {
        if (!['23505', '23503', '23514', '42501', 'BB001', 'BB002', 'BB003'].includes(error.code)) log(`${error.message} <- ${request.method} ${decodeURIComponent(request.url).slice(0, 200)}`)
        answer = [error.code === '42501' ? 403 : 409, { code: error.code, message: error.message }]
      }
      if (state.lost) return // para probar que se corta la red justo después de guardar
    }
    const [status, content, type = 'application/json', location] = answer
    response.writeHead(status, {
      'content-type': type, 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,HEAD',
      'access-control-allow-headers': request.headers['access-control-request-headers'] ?? '*', ...(location ? { location } : {}),
    })
    response.end(content === undefined || Buffer.isBuffer(content) || typeof content === 'string' ? content : JSON.stringify(content))
  })
  await new Promise(resolve => { server.listen(port, '127.0.0.1', resolve) })
  return { db, accounts, photos, state, addAccount, subscribe, runAs, close: () => server.close() }
}

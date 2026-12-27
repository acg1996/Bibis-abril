// Prueba la versión comercial en este ordenador, sin Supabase: `npm run demo`.
import { createServer } from 'vite'
import { startServer } from './servidor.mjs'

const port = Number(process.env.PUERTO ?? 54321)
const server = await startServer({
  port, log: console.error,
  onCode: (email, code) => console.log(`\n  ✉  Correo para ${email}: tu código de Bibis es ${code}\n`),
})

// Una familia de ejemplo. Son cuentas inventadas que solo existen aquí.
const PASSWORD = 'demo-bibis'
const people = {}
for (const [email, name] of [['marta@demo.test', 'Marta'], ['pau@demo.test', 'Pau'], ['gratis@demo.test', 'Lía']]) people[name] = await server.addAccount(email, PASSWORD)
const call = async (name, sql) => Object.values((await server.runAs('authenticated', people[name].id, sql))[0])[0]
const birth = new Date(Date.now() - 100 * 864e5).toISOString().slice(0, 10)
const baby = await call('Marta', `SELECT create_baby('Ona', 'Marta', 'f', '${birth}', 'Europe/Madrid')`)
await call('Pau', `SELECT join_baby('${await call('Marta', `SELECT create_invitation('${baby}')`)}', 'Pau')`)
await call('Lía', `SELECT create_baby('Leo', 'Lía', 'm', '${birth}', 'Europe/Madrid')`)
await server.subscribe(people.Marta.id, 'stripe', 'year')
await server.db.exec(`
  INSERT INTO feedings (baby_id, created_at, amount_ml, milk_type, interval_minutes, logged_by)
    SELECT '${baby}', now() - i * interval '190 minutes' - interval '40 minutes', 90 + (i * 7) % 4 * 10, (ARRAY['Materna', 'Formula', 'Formula'])[1 + i % 3], 180, NULL
    FROM generate_series(0, 200) i;
  INSERT INTO events (baby_id, kind, detail, started_at)
    SELECT '${baby}', 'diaper', (ARRAY['Pis', 'Caca', 'Pis y caca'])[1 + i % 3], now() - i * interval '4 hours' - interval '20 minutes' FROM generate_series(0, 150) i;
  INSERT INTO events (baby_id, kind, started_at, ended_at)
    SELECT '${baby}', 'sleep', now() - i * interval '1 day' - interval '9 hours', now() - i * interval '1 day' - interval '4 hours' FROM generate_series(0, 27) i;
  INSERT INTO events (baby_id, kind, started_at, weight_kg, height_cm)
    SELECT '${baby}', 'growth', now() - i * interval '30 days', 5.9 - i * 0.85, 60 - i * 3.4 FROM generate_series(0, 3) i;
  INSERT INTO events (baby_id, kind, detail, started_at) VALUES ('${baby}', 'milestone', 'Primera sonrisa', now() - interval '50 days');
  INSERT INTO appointments (baby_id, title, starts_at, place) VALUES ('${baby}', 'Pediatra', now() + interval '2 days', 'CAP');`)

process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${port}`
process.env.VITE_SUPABASE_ANON_KEY = 'demo'
const vite = await createServer({ server: { host: 'localhost' } })
await vite.listen()
console.log(`
  Demo de Bibis: datos en memoria, no toca ninguna base de datos real.

  Con Bibis Plus: marta@demo.test y pau@demo.test (comparten a Ona)
  Plan gratis:    gratis@demo.test
  Contraseña:     ${PASSWORD}

  Si creas una cuenta nueva, su código saldrá aquí. Se cierra con Ctrl+C.
`)
vite.printUrls()

import type { Feeding } from '../types'

/**
 * Cuándo podría volver a pedir, aprendido de las tomas anteriores.
 * Es una regresión pequeña que se rehace con cada toma: relaciona el tiempo hasta la siguiente con cuánto
 * ha comido, si ha sido pecho o biberón y la hora del día. Lo reciente cuenta más, para seguir su crecimiento.
 */

/** Con menos tomas no hay de dónde aprender. */
export const MIN_GAPS = 20
/** De cuántos días se aprende. */
export const HISTORY_DAYS = 45
/** Cada cuántos días una toma pasa a contar la mitad. */
const HALF_LIFE_DAYS = 10
/** Pecho de un lado y luego del otro, o pecho y biberón seguidos: es la misma toma. */
const SAME_FEEDING_MINUTES = 30
/** Un pecho más largo es que se olvidó pulsar «Terminar». */
const MAX_NURSING_MINUTES = 90
/** Más tiempo sin comer es que falta alguna toma por apuntar. */
const MAX_GAP_MINUTES = 12 * 60
/** Cuánto hace falta ver algo repetido para creérselo. */
const CAUTION = 4
/** Tomas pasadas con las que se mide cuánto falla. */
const CHECKED = 40

export type PastFeeding = Pick<Feeding, 'id' | 'created_at' | 'milk_type' | 'amount_ml' | 'ended_at'>

interface Session {
  start: number
  end: number
  ml: number
  /** Minutos de pecho; null si no se sabe o aún no ha terminado. */
  nursing: number | null
  breast: boolean
}

export interface Estimate {
  time: number
  /** Entre estas horas pidió 7 de cada 10 veces. */
  from: number
  to: number
  /** Minutos que se adelanta (negativo) o se retrasa por lo que ha comido esta vez. */
  shift: number
  /** De cuántas tomas ha aprendido. */
  count: number
}

const minutes = (ms: number) => ms / 60000

function toSessions(feedings: PastFeeding[]): Session[] {
  const sessions: Session[] = []
  for (const feeding of feedings.toSorted((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    const start = Date.parse(feeding.created_at)
    const breast = feeding.milk_type === 'Pecho'
    const lasted = feeding.ended_at ? minutes(Date.parse(feeding.ended_at) - start) : null
    const known = lasted !== null && lasted <= MAX_NURSING_MINUTES
    const nursing = !breast ? 0 : known ? lasted : null
    const end = known ? Date.parse(feeding.ended_at!) : start
    const last = sessions.at(-1)
    if (last && minutes(start - last.end) < SAME_FEEDING_MINUTES) {
      last.end = Math.max(last.end, end)
      last.ml += feeding.amount_ml
      last.nursing = last.nursing === null || nursing === null ? null : last.nursing + nursing
      last.breast ||= breast
    } else {
      sessions.push({ start, end, ml: feeding.amount_ml, nursing, breast })
    }
  }
  return sessions
}

interface Scale { mean: number; spread: number; low: number; high: number }

function scaleOf(values: { value: number; weight: number }[]): Scale {
  const total = values.reduce((sum, { weight }) => sum + weight, 0)
  if (total === 0) return { mean: 0, spread: 1, low: 0, high: 0 }
  const mean = values.reduce((sum, { value, weight }) => sum + value * weight, 0) / total
  const variance = values.reduce((sum, { value, weight }) => sum + weight * (value - mean) ** 2, 0) / total
  const seen = values.map(({ value }) => value)
  return { mean, spread: Math.max(Math.sqrt(variance), mean / 10, 1), low: Math.min(...seen), high: Math.max(...seen) }
}

/** Cuánto se sale de lo normal. Una toma nunca vista, o un «Terminar» olvidado, cuenta como la más larga conocida. */
const unusual = (value: number, { mean, spread, low, high }: Scale) =>
  Math.max(-2.5, Math.min(2.5, (Math.max(low, Math.min(high, value)) - mean) / spread))

/** Resuelve un sistema de ecuaciones pequeño por eliminación de Gauss. */
function solve(matrix: number[][], values: number[]): number[] {
  const rows = matrix.map((row, i) => [...row, values[i]])
  const size = rows.length
  for (let i = 0; i < size; i++) {
    const best = rows.findIndex((row, r) => r >= i && Math.abs(row[i]) === Math.max(...rows.slice(i).map(other => Math.abs(other[i]))))
    ;[rows[i], rows[best]] = [rows[best], rows[i]]
    for (let r = 0; r < size; r++) {
      if (r === i) continue
      const factor = rows[r][i] / rows[i][i]
      for (let c = i; c <= size; c++) rows[r][c] -= factor * rows[i][c]
    }
  }
  return rows.map((row, i) => row[size] / row[i])
}

/** Aprende de `sessions` y predice los minutos hasta la toma siguiente a la última. */
function predict(sessions: Session[]): { gap: number; usual: number; count: number } | null {
  const last = sessions.at(-1)!
  const past = sessions.slice(0, -1)
    .map((session, i) => ({
      session,
      gap: minutes(sessions[i + 1].start - session.start),
      weight: 0.5 ** (minutes(last.start - session.start) / (24 * 60 * HALF_LIFE_DAYS)),
    }))
    .filter(({ gap }) => gap <= MAX_GAP_MINUTES)
  if (past.length < MIN_GAPS) return null

  const nursing = scaleOf(past.flatMap(({ session, weight }) => session.breast && session.nursing !== null ? [{ value: session.nursing, weight }] : []))
  const bottle = scaleOf(past.flatMap(({ session, weight }) => session.ml > 0 ? [{ value: session.ml, weight }] : []))
  const features = (session: Session) => {
    const day = new Date(session.start)
    const angle = (day.getHours() + day.getMinutes() / 60) / 24 * 2 * Math.PI
    return [
      1,
      session.breast ? 0.5 : -0.5,
      session.breast && session.nursing !== null ? unusual(session.nursing, nursing) : 0,
      session.ml > 0 ? unusual(session.ml, bottle) : 0,
      Math.sin(angle),
      Math.cos(angle),
      minutes(session.start - last.start) / (24 * 60 * HALF_LIFE_DAYS), // si últimamente aguanta más o menos
    ]
  }

  const rows = past.map(({ session, gap, weight }) => ({ x: features(session), y: Math.log(gap), weight }))
  const guess = (x: number[], factors: number[]) => x.reduce((sum, value, i) => sum + value * factors[i], 0)
  let trust = rows.map(() => 1)
  let factors: number[] = []
  // Se repite dando menos peso a lo que no encaja: tomas sin apuntar o días raros.
  for (let round = 0; round < 5; round++) {
    const matrix = rows[0].x.map((_, i) => rows[0].x.map((__, j) => i === j && i > 0 ? CAUTION : 0))
    const values = rows[0].x.map(() => 0)
    rows.forEach(({ x, y, weight }, r) => {
      const w = weight * trust[r]
      for (let i = 0; i < x.length; i++) {
        values[i] += w * x[i] * y
        for (let j = 0; j < x.length; j++) matrix[i][j] += w * x[i] * x[j]
      }
    })
    factors = solve(matrix, values)
    const misses = rows.map(({ x, y }) => Math.abs(y - guess(x, factors)))
    const limit = 2 * misses.toSorted((a, b) => a - b)[Math.floor(misses.length / 2)] + 0.01
    trust = misses.map(miss => miss <= limit ? 1 : limit / miss)
  }

  const x = features(last)
  return {
    gap: Math.exp(guess(x, factors)),
    usual: Math.exp(guess(x.map((value, i) => i === 2 || i === 3 ? 0 : value), factors)),
    count: past.length,
  }
}

/** Devuelve la estimación o, si aún no hay bastante, cuántas tomas lleva aprendidas. */
export function estimateNext(feedings: PastFeeding[]): Estimate | { learning: number } {
  const sessions = toSessions(feedings)
  const next = sessions.length > 0 ? predict(sessions) : null
  if (!next) return { learning: Math.max(0, sessions.length - 1) }

  // Cuánto falla: se repite el cálculo para las últimas tomas usando solo lo que se sabía entonces.
  const misses: number[] = []
  for (let i = Math.max(1, sessions.length - CHECKED); i < sessions.length; i++) {
    const then = predict(sessions.slice(0, i))
    const gap = minutes(sessions[i].start - sessions[i - 1].start)
    if (then && gap <= MAX_GAP_MINUTES) misses.push(Math.abs(Math.log(gap / then.gap)))
  }
  // Con pocas comprobaciones se supone un fallo amplio, de un tercio.
  const miss = misses.length < 10 ? Math.log(4 / 3) : misses.toSorted((a, b) => a - b)[Math.floor(misses.length * 0.7)]

  const start = sessions.at(-1)!.start
  const at = (gap: number) => start + gap * 60000
  return { time: at(next.gap), from: at(next.gap / Math.exp(miss)), to: at(next.gap * Math.exp(miss)), shift: next.gap - next.usual, count: next.count }
}

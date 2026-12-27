import type { BabyData } from '../lib/baby'
import { fetchAll } from '../lib/db'
import { locale, plural, t } from '../lib/i18n'
import { DIAPER_LABELS, MILK_LABELS, type BabyEvent, type Feeding, type MilkType, type Sex, type VitaminDLog } from '../types'
import { barChart, COLORS, decimal, growthChart, lineChart, rhythmChart, type Chart, type Series } from './charts'
import type { Measure } from './growth'
import {
  addDays, dayKey, formatDate, formatDay, formatDuration, formatShortDate, formatTime, minutesBetween, minutesWithin, parseDay, startOfDay,
} from './dateHelpers'

export const PERIODS = [
  { id: 'week', label: t('7 días') },
  { id: 'month', label: t('30 días') },
  { id: 'all', label: t('Todo') },
  { id: 'custom', label: t('Fechas') },
] as const

export type PeriodId = typeof PERIODS[number]['id']

/** Días incluidos, los dos extremos dentro. Sin inicio = desde el primer registro. */
export interface Range { from: string | null; to: string }

export function getRange(period: Exclude<PeriodId, 'custom'>, now = new Date()): Range {
  const days = { week: 7, month: 30, all: 0 }[period]
  return { from: days ? dayKey(addDays(startOfDay(now), 1 - days)) : null, to: dayKey(now) }
}

export interface Records { feedings: Feeding[]; vitamins: VitaminDLog[]; events: BabyEvent[] }

export interface DayStat {
  key: string
  start: Date
  feedings: Feeding[]
  ml: number
  nursing: number
  pee: number
  poop: number
  both: number
  diapers: number
  night: number
  nap: number
  sleep: number
  vitamins: VitaminDLog[]
  baths: number
}

export interface Tile { label: string; value: string; change?: string }

export interface Report {
  range: { from: string; to: string }
  records: Records
  days: DayStat[]
  /** Minutos desde la toma anterior, por id de la toma. */
  gaps: Map<string, number>
  tiles: Tile[]
  highlights: string[]
  charts: Chart[]
}

export const MILKS: { type: MilkType; label: string; color: string }[] = [
  { type: 'Materna', label: MILK_LABELS.Materna, color: COLORS.clay },
  { type: 'Formula', label: MILK_LABELS.Formula, color: COLORS.blue },
  { type: 'Mezcla', label: MILK_LABELS.Mezcla, color: COLORS.green },
  { type: 'Pecho', label: MILK_LABELS.Pecho, color: COLORS.violet },
]

const NIGHT = { from: 20, to: 8 }
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
const isNight = (date: string) => { const hour = new Date(date).getHours(); return hour >= NIGHT.from || hour < NIGHT.to }

const median = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export const mlOf = (feedings: Feeding[], type?: MilkType) =>
  sum(feedings.filter(f => f.milk_type !== 'Pecho' && (!type || f.milk_type === type)).map(f => f.amount_ml))

export const nursingOf = (feedings: Feeding[]) =>
  sum(feedings.filter(f => f.milk_type === 'Pecho' && f.ended_at).map(f => minutesBetween(f.created_at, f.ended_at!)))

// Map.groupBy no existe en los iPhone anteriores a iOS 17.4.
export function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const group = groups.get(key(row))
    if (group) group.push(row)
    else groups.set(key(row), [row])
  }
  return groups
}

const groupByDay = <T>(rows: T[], date: (row: T) => string) => groupBy(rows, row => dayKey(date(row)))

function buildDays(records: Records, from: string, to: string, now: Date): DayStat[] {
  const feedings = groupByDay(records.feedings, f => f.created_at)
  const vitamins = groupByDay(records.vitamins, v => v.created_at)
  const diapers = groupByDay(records.events.filter(e => e.kind === 'diaper'), e => e.started_at)
  const baths = groupByDay(records.events.filter(e => e.kind === 'bath'), e => e.started_at)
  const sleeps = records.events.filter(e => e.kind === 'sleep')
  const days: DayStat[] = []
  for (let start = parseDay(from); dayKey(start) <= to; start = addDays(start, 1)) {
    const key = dayKey(start)
    const at = (hour: number) => { const date = new Date(start); date.setHours(hour); return date }
    const within = (a: Date, b: Date) => sum(sleeps.map(s => minutesWithin(s.started_at, s.ended_at, a, b, now)))
    const changes = diapers.get(key) ?? []
    const count = (detail: string) => changes.filter(e => e.detail === detail).length
    const eaten = feedings.get(key) ?? []
    const nap = within(at(NIGHT.to), at(NIGHT.from))
    const night = within(start, at(NIGHT.to)) + within(at(NIGHT.from), addDays(start, 1))
    days.push({
      key, start, feedings: eaten, ml: mlOf(eaten), nursing: nursingOf(eaten),
      pee: count('Pis'), poop: count('Caca'), both: count('Pis y caca'), diapers: changes.length,
      night, nap, sleep: night + nap, vitamins: vitamins.get(key) ?? [],
      baths: baths.get(key)?.length ?? 0,
    })
  }
  return days
}

type Metric = (day: DayStat) => number

/** Media de los días que tienen ese dato. Hoy no cuenta si hay otros días: aún no ha terminado. */
function dailyAverage(days: DayStat[], metric: Metric, today: string) {
  const filled = days.filter(d => metric(d) > 0)
  const finished = filled.filter(d => d.key !== today)
  const counted = finished.length > 0 ? finished : filled
  return counted.length > 0 ? { value: sum(counted.map(metric)) / counted.length, days: counted.length } : null
}

const weekday = (date: Date) => date.toLocaleDateString(locale, { weekday: 'short' }).replace('.', '')

interface Bucket { short: string; long: string; days: DayStat[] }

/** Hasta un mes, una barra por día; después, medias por semana o por mes. */
function toBuckets(days: DayStat[]): { buckets: Bucket[]; per: string } {
  if (days.length <= 31) {
    return {
      per: t('por día'),
      buckets: days.map(d => ({
        short: days.length <= 7 ? `${weekday(d.start)} ${d.start.getDate()}` : formatShortDate(d.start),
        long: `${weekday(d.start)} ${formatShortDate(d.start)}`, days: [d],
      })),
    }
  }
  const monthly = days.length > 200
  const groups = groupBy(days, d => monthly ? d.key.slice(0, 7) : dayKey(addDays(d.start, -((d.start.getDay() + 6) % 7))))
  return {
    per: monthly ? t('media diaria de cada mes') : t('media diaria de cada semana'),
    buckets: [...groups].map(([key, group]) => monthly
      ? { short: `${key.slice(5)}/${key.slice(2, 4)}`, long: `${key.slice(5)}/${key.slice(0, 4)}`, days: group }
      : { short: formatShortDate(parseDay(key)), long: t('Semana del {0}', formatShortDate(parseDay(key))), days: group }),
  }
}

function buildCharts(records: Records, days: DayStat[], now: Date, birth: string | null, sex: Sex | null): Chart[] {
  const { buckets, per } = toBuckets(days)
  const bars = (title: string, unit: string, series: (Series & { metric: Metric })[], format: (v: number) => string, whole = false) => barChart({
    title, subtitle: `${unit}, ${per}`, series, format, whole,
    buckets: buckets.map(({ short, long, days: group }) => {
      const filled = group.filter(d => series.some(s => s.metric(d) > 0)).length || 1
      return { short, long, values: series.map(s => sum(group.map(s.metric)) / filled) }
    }),
  })
  const byHour = Array.from({ length: 24 }, (_, hour) => records.feedings.filter(f => new Date(f.created_at).getHours() === hour).length)
  const values = (kind: BabyEvent['kind'], field: 'temperature' | 'weight_kg' | 'height_cm' | 'head_cm') => records.events
    .flatMap(e => e.kind === kind && e[field] !== null ? [{ at: e.started_at, value: e[field] }] : [])
  // Con una sola medida no hay evolución que dibujar.
  const line = (title: string, unit: string, points: { at: string; value: number }[]) => points.length > 1 ? lineChart(title, unit, points) : null
  const grow = (title: string, unit: string, measure: Measure) => {
    const points = values('growth', measure)
    return (birth && sex ? growthChart(title, unit, measure, points, birth, sex) : null) ?? line(title, unit, points)
  }
  const sleeps = records.events.filter(e => e.kind === 'sleep')
  const amount = (unit: string) => (v: number) => `${decimal(v, 1)}${unit}`

  return [
    rhythmChart(days.slice(-14).map(d => ({
      start: d.start, label: `${weekday(d.start)} ${d.start.getDate()}`,
      summary: [plural(d.feedings.length, t('{0} toma', d.feedings.length), t('{0} tomas', d.feedings.length)), d.diapers > 0 && plural(d.diapers, t('{0} pañal', d.diapers), t('{0} pañales', d.diapers)),
        d.sleep > 0 && t('{0} de sueño', formatDuration(d.sleep))].filter(Boolean).join(' · '),
      feedings: d.feedings.map(f => f.created_at),
      diapers: records.events.filter(e => e.kind === 'diaper' && dayKey(e.started_at) === d.key).map(e => e.started_at),
      sleeps: sleeps.filter(s => minutesWithin(s.started_at, s.ended_at, d.start, addDays(d.start, 1), now) > 0)
        .map(s => ({ from: s.started_at, to: s.ended_at ?? now.toISOString() })),
    })), days.length > 14 ? t('Cada fila es un día, los últimos 14') : t('Cada fila es un día')),
    bars(t('Leche en biberón'), 'ml', MILKS.filter(m => m.type !== 'Pecho').map(m => ({ ...m, metric: d => mlOf(d.feedings, m.type) })), v => `${Math.round(v)} ml`),
    bars(t('Tomas'), t('Número'), MILKS.map(m => ({ ...m, metric: d => d.feedings.filter(f => f.milk_type === m.type).length })), amount(''), true),
    bars(t('Tiempo de pecho'), t('Minutos'), [{ label: t('Pecho'), color: COLORS.violet, metric: d => d.nursing }], formatDuration),
    barChart({
      title: t('A qué horas come'), subtitle: t('Tomas en cada hora del día, en todo el periodo'), whole: true, select: 'highest', format: v => plural(v, t('{0} toma', v), t('{0} tomas', v)),
      series: [{ label: t('Tomas'), color: COLORS.clay }],
      buckets: byHour.map((count, hour) => ({ short: `${hour} h`, long: t('De {0}:00 a {1}:00', hour, hour + 1), values: [count] })),
    }),
    bars(t('Sueño'), t('Horas'), [
      { label: t('Noche ({0}-{1} h)', NIGHT.from, NIGHT.to), color: COLORS.violet, metric: d => d.night / 60 },
      { label: t('Día'), color: COLORS.amber, metric: d => d.nap / 60 },
    ], v => formatDuration(v * 60)),
    bars(t('Pañales'), t('Número'), [
      { label: DIAPER_LABELS.Pis, color: COLORS.clay, metric: d => d.pee },
      { label: DIAPER_LABELS.Caca, color: COLORS.blue, metric: d => d.poop },
      { label: DIAPER_LABELS['Pis y caca'], color: COLORS.green, metric: d => d.both },
    ], amount(''), true),
    grow(t('Peso'), 'kg', 'weight_kg'),
    grow(t('Altura'), 'cm', 'height_cm'),
    grow(t('Perímetro de la cabeza'), 'cm', 'head_cm'),
    line(t('Temperatura'), '°C', values('temperature', 'temperature')),
  ].filter(chart => chart !== null)
}

function buildHighlights(records: Records, days: DayStat[], gaps: Map<string, number>, today: string): string[] {
  const list: string[] = []
  const { feedings, events } = records
  const weights = events.filter(e => e.kind === 'growth' && e.weight_kg !== null)
  if (weights.length > 1) {
    const [first, last] = [weights[0], weights[weights.length - 1]]
    const grams = Math.round((last.weight_kg! - first.weight_kg!) * 1000)
    list.push(t('Entre el {0} y el {1}, el peso ha pasado de {2} a {3} kg ({4}{5} g).', formatDate(first.started_at), formatDate(last.started_at), decimal(first.weight_kg!), decimal(last.weight_kg!), grams >= 0 ? '+' : '', grams))
  }
  const bestDay = days.filter(d => d.ml > 0).toSorted((a, b) => b.ml - a.ml)[0]
  if (bestDay && days.filter(d => d.ml > 0).length > 2) list.push(t('El día que más biberón tomó fue el {0}: {1} ml.', formatDay(bestDay.key), bestDay.ml))
  if (feedings.length >= 10) {
    const share = Math.round(feedings.filter(f => isNight(f.created_at)).length / feedings.length * 100)
    list.push(t('El {0} % de las tomas son de noche, entre las {1}:00 y las {2}:00.', share, NIGHT.from, NIGHT.to))
  }
  const longestGap = feedings.filter(f => gaps.has(f.id)).toSorted((a, b) => gaps.get(b.id)! - gaps.get(a.id)!)[0]
  if (longestGap && gaps.size > 2) list.push(t('El mayor rato entre dos tomas apuntadas fue de {0}, hasta las {1} del {2}.', formatDuration(gaps.get(longestGap.id)!), formatTime(longestGap.created_at), formatDate(longestGap.created_at)))
  const sleeps = events.filter(e => e.kind === 'sleep' && e.ended_at)
  const length = (e: BabyEvent) => minutesBetween(e.started_at, e.ended_at!)
  const longestSleep = sleeps.toSorted((a, b) => length(b) - length(a))[0]
  if (longestSleep) list.push(t('Lo máximo que ha dormido seguido son {0}, desde las {1} del {2}.', formatDuration(length(longestSleep)), formatTime(longestSleep.started_at), formatDate(longestSleep.started_at)))
  const missing = days.filter(d => d.key !== today && d.vitamins.length === 0)
  if (records.vitamins.length > 0 && missing.length > 0) {
    list.push(missing.length <= 5
      ? t('Sin vitamina D apuntada: {0}.', missing.map(d => formatShortDate(d.start)).join(', '))
      : t('Hay {0} días sin vitamina D apuntada.', missing.length))
  }
  return list
}

const ofDays = (count: number, total: number) => plural(total, t('{0} de {1} día', count, total), t('{0} de {1} días', count, total))

function buildTiles(records: Records, days: DayStat[], previous: DayStat[], gaps: Map<string, number>, today: string): Tile[] {
  const tiles: Tile[] = []
  const add = (label: string, metric: Metric, format: (v: number) => string) => {
    const now = dailyAverage(days, metric, today)
    if (!now) return
    const before = dailyAverage(previous, metric, today)
    // Con pocos días no se compara: la diferencia no diría nada.
    const comparable = before && now.days >= 3 && before.days >= 3 && before.days >= now.days / 2
    const difference = comparable ? now.value - before.value : 0
    const same = format(Math.abs(difference)) === format(0)
    tiles.push({
      label, value: format(now.value),
      change: !comparable ? undefined : same ? t('Igual que antes') : `${difference > 0 ? '+' : '-'}${format(Math.abs(difference))}`,
    })
  }
  add(t('Biberón al día'), d => d.ml, v => `${Math.round(v)} ml`)
  add(t('Tomas al día'), d => d.feedings.length, v => decimal(v, 1))
  if (gaps.size > 0) tiles.push({ label: t('Entre toma y toma'), value: formatDuration(median([...gaps.values()])) })
  const bottles = days.flatMap(d => d.feedings).filter(f => f.milk_type !== 'Pecho')
  if (bottles.length > 0) tiles.push({ label: t('Por biberón'), value: `${Math.round(mlOf(bottles) / bottles.length)} ml` })
  add(t('Pecho al día'), d => d.nursing, formatDuration)
  add(t('Sueño al día'), d => d.sleep, formatDuration)
  add(t('Pañales al día'), d => d.diapers, v => decimal(v, 1))
  const given = days.filter(d => d.vitamins.length > 0).length
  if (given > 0) tiles.push({ label: t('Vitamina D'), value: ofDays(given, days.length) })
  const bathed = days.filter(d => d.baths > 0).length
  if (bathed > 0) tiles.push({ label: t('Baños'), value: ofDays(bathed, days.length) })
  const weight = records.events.findLast(e => e.kind === 'growth' && e.weight_kg !== null)
  if (weight) tiles.push({ label: t('Peso el {0}', formatShortDate(weight.started_at)), value: `${decimal(weight.weight_kg!)} kg` })
  return tiles
}

/** `all` incluye también el periodo anterior, si se quiere comparar. */
export function buildReport(all: Records, range: Range, birth: string | null, sex: Sex | null, now = new Date()): Report {
  const today = dayKey(now)
  const to = range.to < today ? range.to : today
  const dates = [...all.feedings.map(f => f.created_at), ...all.vitamins.map(v => v.created_at), ...all.events.map(e => e.started_at)].map(d => dayKey(d)).sort()
  // No se enseñan días vacíos de antes de empezar a apuntar.
  const first = dates[0] ?? to
  const from = [range.from ?? first, first].sort()[1] > to ? range.from ?? to : [range.from ?? first, first].sort()[1]
  const inside = (date: string) => { const key = dayKey(date); return key >= from && key <= to }
  const end = addDays(parseDay(to), 1)
  const start = parseDay(from)
  const records: Records = {
    feedings: all.feedings.filter(f => inside(f.created_at)),
    vitamins: all.vitamins.filter(v => inside(v.created_at)),
    // Un sueño que empezó la noche anterior también cuenta.
    events: all.events.filter(e => inside(e.started_at) || (e.kind === 'sleep' && minutesWithin(e.started_at, e.ended_at, start, end, now) > 0)),
  }
  const days = buildDays(records, from, to, now)
  const gaps = new Map(all.feedings.slice(1).flatMap((f, i): [string, number][] =>
    inside(f.created_at) ? [[f.id, minutesBetween(all.feedings[i].created_at, f.created_at)]] : []))
  const beforeTo = dayKey(addDays(start, -1))
  const beforeFrom = [dayKey(addDays(start, -days.length)), first].sort()[1]
  const previous = range.from && beforeFrom <= beforeTo ? buildDays(all, beforeFrom, beforeTo, now) : []
  return {
    range: { from, to }, records, days, gaps,
    tiles: buildTiles(records, days, previous, gaps, today),
    highlights: buildHighlights(records, days, gaps, today),
    charts: buildCharts(records, days, now, birth, sex),
  }
}

export async function loadReport(range: Range, birth: string | null, sex: Sex | null): Promise<Report> {
  let from: Date | null = null
  if (range.from) {
    // El doble de días, para poder comparar con el periodo anterior.
    const start = parseDay(range.from)
    from = addDays(start, -Math.round((parseDay(range.to).getTime() - start.getTime()) / 86400000) - 1)
  }
  const [feedings, vitamins, events] = await Promise.all([
    fetchAll<Feeding>('feedings', 'created_at', from),
    fetchAll<VitaminDLog>('vitamin_d', 'created_at', from),
    fetchAll<BabyEvent>('events', 'started_at', from),
  ])
  return buildReport({ feedings, vitamins: vitamins.filter(v => v.took), events }, range, birth, sex)
}

export const illnessesIn = (data: BabyData, { from, to }: Report['range']) =>
  data.illnesses.filter(i => i.started_on <= to && (i.ended_on ?? to) >= from)

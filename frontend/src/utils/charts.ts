import { number, t } from '../lib/i18n'
import type { Sex } from '../types'
import { addDays, dayKey, formatAge, formatDate, formatShortDate, formatTime, minutesBetween, parseDay } from './dateHelpers'
import { MAX_AGE_DAYS, MONTH_DAYS, percentileOf, percentileShort, percentileText, valueAt, type Measure } from './growth'

/**
 * Las gráficas se describen con formas simples en un lienzo de 320 de ancho.
 * Así la app (SVG) y el PDF dibujan exactamente lo mismo.
 */
export type Shape =
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill: string; round?: boolean }
  | { t: 'line'; points: [number, number][]; stroke: string; width: number }
  | { t: 'dot'; x: number; y: number; r: number; fill: string }
  | { t: 'text'; x: number; y: number; text: string; anchor: 'start' | 'middle' | 'end'; bold?: boolean }

export interface Chart {
  title: string
  subtitle?: string
  legend: { label: string; color: string }[]
  height: number
  shapes: Shape[]
  /** Zonas que se pueden tocar, con lo que se lee en cada una. */
  axis: 'x' | 'y'
  hits: { from: number; to: number; label: string; text: string }[]
  selected: number
  table: { head: string[]; rows: string[][] }
}

export const CHART_WIDTH = 320
export const TEXT_SIZE = 10
export const COLORS = { clay: '#BE6444', blue: '#2a78d6', green: '#1baf7a', violet: '#4a3aa7', amber: '#eda100' }
export const GRID = '#ECE8DC'
const PAD = { left: 34, right: 10, top: 18, bottom: 20 }

export const decimal = (value: number, digits = 3) => number(Number(value.toFixed(digits)))

const niceStep = (range: number, whole = false) => {
  const power = 10 ** Math.floor(Math.log10(range / 3))
  const step = [1, 2, 5, 10].map(m => m * power).find(s => range / s <= 4) ?? 10 * power
  return whole ? Math.max(1, step) : step
}

const text = (x: number, y: number, value: string, anchor: 'start' | 'middle' | 'end' = 'middle', bold = false): Shape =>
  ({ t: 'text', x, y, text: value, anchor, bold })

export interface Series { label: string; color: string }

interface Bars {
  title: string
  subtitle?: string
  series: Series[]
  buckets: { short: string; long: string; values: number[] }[]
  format: (value: number) => string
  /** Los valores son recuentos: el eje no lleva decimales. */
  whole?: boolean
  /** Barra señalada al abrir; si no, la última con datos. */
  select?: 'highest'
}

/** Barras apiladas. Devuelve null si no hay nada que enseñar. */
export function barChart({ title, subtitle, series, buckets, format, whole, select }: Bars): Chart | null {
  // Una serie sin datos no ocupa sitio en la leyenda ni en la tabla.
  const used = series.map((s, i) => ({ ...s, i })).filter(({ i }) => buckets.some(b => b.values[i] > 0))
  if (used.length === 0) return null
  const totals = buckets.map(b => used.reduce((sum, { i }) => sum + b.values[i], 0))
  const height = 170
  const bottom = height - PAD.bottom
  const max = Math.max(...totals)
  const step = niceStep(max, whole)
  const top = Math.ceil(max / step - 1e-9) * step
  const y = (value: number) => bottom - value / top * (bottom - PAD.top)
  const slot = (CHART_WIDTH - PAD.left - PAD.right) / buckets.length
  const width = Math.min(24, slot * 0.7)
  const labelEvery = Math.ceil(buckets.length / Math.floor((CHART_WIDTH - PAD.left) / 42))
  const highest = totals.indexOf(max)
  const shapes: Shape[] = []

  for (let tick = 0; tick <= top + step / 2; tick += step) {
    shapes.push({ t: 'line', points: [[PAD.left, y(tick)], [CHART_WIDTH - PAD.right, y(tick)]], stroke: GRID, width: 1 })
    shapes.push(text(PAD.left - 6, y(tick) + 3.5, decimal(tick), 'end'))
  }
  buckets.forEach((bucket, b) => {
    const center = PAD.left + slot * (b + 0.5)
    const parts = used.filter(({ i }) => bucket.values[i] > 0)
    let base = 0
    parts.forEach(({ i, color }, index) => {
      const from = y(base)
      base += bucket.values[i]
      const last = index === parts.length - 1
      const h = from - y(base)
      shapes.push({ t: 'rect', x: center - width / 2, y: y(base) + (last || h < 4 ? 0 : 2), w: width, h: last || h < 4 ? h : h - 2, fill: color, round: last })
    })
    if (totals[b] > 0 && (buckets.length <= 7 || b === highest)) shapes.push(text(center, y(totals[b]) - 5, decimal(totals[b], totals[b] >= 100 ? 0 : 1), 'middle', true))
    if (b % labelEvery === 0) shapes.push(text(center, height - 5, bucket.short))
  })

  const detail = (values: number[]) => used.length < 2 ? '' : used.filter(({ i }) => values[i] > 0)
    .map(({ label, i }) => `${label} ${format(values[i])}`).join(' · ')
  const last = totals.findLastIndex(total => total > 0)
  return {
    title, subtitle, height, shapes, axis: 'x', selected: select === 'highest' ? highest : last,
    legend: used.length > 1 ? used.map(({ label, color }) => ({ label, color })) : [],
    hits: buckets.map((b, i) => ({
      from: PAD.left + slot * i, to: PAD.left + slot * (i + 1), label: `${b.long}: ${format(totals[i])}`, text: detail(b.values),
    })),
    table: {
      head: ['', ...(used.length > 1 ? used.map(s => s.label) : []), t('Total')],
      rows: buckets.map((b, i) => [b.long, ...(used.length > 1 ? used.map(s => format(b.values[s.i])) : []), format(totals[i])]),
    },
  }
}

/** Evolución de una medida en el tiempo. Los puntos van en orden cronológico. */
export function lineChart(title: string, unit: string, points: { at: string; value: number }[]): Chart | null {
  if (points.length === 0) return null
  const height = 170
  const bottom = height - PAD.bottom
  const times = points.map(p => new Date(p.at).getTime())
  const values = points.map(p => p.value)
  const spread = Math.max(...values) - Math.min(...values) || Math.max(...values) * 0.05 || 1
  const step = niceStep(spread)
  const flat = Math.max(...values) === Math.min(...values)
  // Si todas las medidas son iguales, la línea va por el centro.
  const low = Math.floor(Math.min(...values) / step + 1e-9) * step - (flat ? step : 0)
  const high = Math.max(Math.ceil(Math.max(...values) / step - 1e-9) * step, low + step * (flat ? 2 : 1))
  const [t0, t1] = [times[0], times[times.length - 1]]
  const right = CHART_WIDTH - PAD.right - 6
  const x = (t: number) => t1 === t0 ? (PAD.left + right) / 2 : PAD.left + 6 + (t - t0) / (t1 - t0) * (right - PAD.left - 6)
  const y = (v: number) => bottom - (v - low) / (high - low) * (bottom - PAD.top)
  const label = (at: string) => t1 - t0 < 2 * 86400000 && t1 !== t0 ? `${formatShortDate(at)} ${formatTime(at)}` : formatDate(at)
  const shapes: Shape[] = []
  for (let tick = low; tick <= high + step / 2; tick += step) {
    shapes.push({ t: 'line', points: [[PAD.left, y(tick)], [CHART_WIDTH - PAD.right, y(tick)]], stroke: GRID, width: 1 })
    shapes.push(text(PAD.left - 6, y(tick) + 3.5, decimal(tick), 'end'))
  }
  shapes.push({ t: 'line', points: points.map((p, i): [number, number] => [x(times[i]), y(p.value)]), stroke: COLORS.clay, width: 2 })
  points.forEach((p, i) => shapes.push({ t: 'dot', x: x(times[i]), y: y(p.value), r: 4, fill: COLORS.clay }))
  const end = points.length - 1
  shapes.push(text(x(t1), y(values[end]) - 9, decimal(values[end]), t1 === t0 ? 'middle' : 'end', true))
  shapes.push(text(x(t0), height - 5, label(points[0].at), t1 === t0 ? 'middle' : 'start'))
  if (t1 !== t0) shapes.push(text(x(t1), height - 5, label(points[end].at), 'end'))
  const xs = times.map(x)
  return {
    title, subtitle: unit, height, shapes, legend: [], axis: 'x', selected: end,
    hits: points.map((p, i) => ({
      from: i === 0 ? 0 : (xs[i - 1] + xs[i]) / 2, to: i === end ? CHART_WIDTH : (xs[i] + xs[i + 1]) / 2,
      label: `${decimal(p.value)} ${unit}`, text: `${formatDate(p.at)}, ${formatTime(p.at)}`,
    })),
    table: { head: [t('Fecha'), title], rows: points.map(p => [`${formatDate(p.at)}, ${formatTime(p.at)}`, `${decimal(p.value)} ${unit}`]) },
  }
}

/** Percentiles que se dibujan, con su desviación típica. */
const CURVES = [[3, -1.880794], [15, -1.036433], [50, 0], [85, 1.036433], [97, 1.880794]] as const
export const CURVE = '#B8AFA0'

/** Una medida sobre las curvas de la OMS. Devuelve null si no hay nada dentro de los dos primeros años. */
export function growthChart(title: string, unit: string, measure: Measure, points: { at: string; value: number }[], birth: string, sex: Sex): Chart | null {
  const start = parseDay(birth)
  const age = (at: string) => Math.floor(minutesBetween(start, at) / 1440)
  const shown = points.filter(p => age(p.at) >= 0 && age(p.at) <= MAX_AGE_DAYS)
  if (shown.length === 0) return null
  const height = 200
  const bottom = height - PAD.bottom
  const right = CHART_WIDTH - 26
  const ages = shown.map(p => age(p.at))
  const values = shown.map(p => p.value)
  const lastDay = Math.min(MAX_AGE_DAYS, Math.max(91, ages[ages.length - 1] * 1.25))
  const lowest = Math.min(valueAt(sex, measure, 0, CURVES[0][1]), ...values)
  const highest = Math.max(valueAt(sex, measure, lastDay, CURVES[4][1]), ...values)
  const step = niceStep(highest - lowest)
  const low = Math.floor(lowest / step) * step
  const high = Math.ceil(highest / step) * step
  const x = (day: number) => PAD.left + 6 + day / lastDay * (right - PAD.left - 6)
  const y = (value: number) => bottom - (value - low) / (high - low) * (bottom - PAD.top)
  const shapes: Shape[] = []
  for (let tick = low; tick <= high + step / 2; tick += step) {
    shapes.push({ t: 'line', points: [[PAD.left, y(tick)], [right, y(tick)]], stroke: GRID, width: 1 })
    shapes.push(text(PAD.left - 6, y(tick) + 3.5, decimal(tick), 'end'))
  }
  for (const [name, z] of CURVES) {
    const line = Array.from({ length: 41 }, (_, i): [number, number] => [x(lastDay * i / 40), y(valueAt(sex, measure, lastDay * i / 40, z))])
    shapes.push({ t: 'line', points: line, stroke: CURVE, width: name === 50 ? 2 : 1 })
    shapes.push(text(right + 4, line[40][1] + 3.5, `P${name}`, 'start'))
  }
  // Semanas al principio y meses después, sin amontonar las etiquetas.
  const weekly = lastDay <= 120
  const unitDays = weekly ? 28 : MONTH_DAYS * Math.ceil(lastDay / MONTH_DAYS / 6)
  for (let day = 0; day <= lastDay; day += unitDays) {
    shapes.push(text(x(day), height - 5, day === 0 ? t('Nace') : weekly ? t('{0} sem', day / 7) : `${Math.round(day / MONTH_DAYS)} m`))
  }
  const xs = ages.map(x)
  const end = shown.length - 1
  if (end > 0) shapes.push({ t: 'line', points: shown.map((p, i): [number, number] => [xs[i], y(p.value)]), stroke: COLORS.clay, width: 2 })
  shown.forEach((p, i) => shapes.push({ t: 'dot', x: xs[i], y: y(p.value), r: 4, fill: COLORS.clay }))
  const percentile = (i: number) => percentileOf(sex, measure, ages[i], values[i])!
  return {
    title, subtitle: sex === 'f' ? t('{0}, sobre los percentiles de la OMS para niñas', unit) : t('{0}, sobre los percentiles de la OMS para niños', unit), height, shapes, legend: [], axis: 'x', selected: end,
    hits: shown.map((p, i) => ({
      from: i === 0 ? 0 : (xs[i - 1] + xs[i]) / 2, to: i === end ? CHART_WIDTH : (xs[i] + xs[i + 1]) / 2,
      label: `${decimal(p.value)} ${unit}`, text: `${percentileText(percentile(i))} · ${formatDate(p.at)}, ${formatAge(birth, new Date(p.at)) || t('al nacer')}`,
    })),
    table: { head: [t('Fecha'), title, t('Percentil')], rows: shown.map((p, i) => [formatDate(p.at), `${decimal(p.value)} ${unit}`, percentileShort(percentile(i))]) },
  }
}

export interface RhythmDay {
  start: Date
  label: string
  summary: string
  feedings: string[]
  diapers: string[]
  sleeps: { from: string; to: string }[]
}

/** Una fila por día, de 0 a 24 h: de un vistazo se ve cuándo come, duerme y se la cambia. */
export function rhythmChart(days: RhythmDay[], subtitle: string): Chart | null {
  if (days.every(d => d.feedings.length + d.diapers.length + d.sleeps.length === 0)) return null
  const row = 22
  const header = 16
  const left = 44
  const height = header + days.length * row + 4
  const plot = CHART_WIDTH - left - PAD.right
  // Con la hora del reloj, un cambio de hora no descoloca el día.
  const at = (date: Date, day: Date) => {
    if (date <= day) return left
    if (dayKey(date) !== dayKey(day)) return left + plot
    return left + (date.getHours() + date.getMinutes() / 60) / 24 * plot
  }
  const shapes: Shape[] = []
  for (const hour of [0, 6, 12, 18, 24]) {
    const x = left + hour / 24 * plot
    shapes.push({ t: 'line', points: [[x, header], [x, height - 4]], stroke: GRID, width: 1 })
    shapes.push(text(x, 10, `${hour} h`, hour === 24 ? 'end' : 'middle'))
  }
  days.forEach((day, i) => {
    const middle = header + row * (i + 0.5)
    const next = addDays(day.start, 1)
    shapes.push(text(left - 8, middle + 3.5, day.label, 'end'))
    for (const sleep of day.sleeps) {
      const from = at(new Date(sleep.from), day.start)
      const to = new Date(sleep.to) >= next ? left + plot : at(new Date(sleep.to), day.start)
      shapes.push({ t: 'rect', x: from, y: middle - 9, w: Math.max(2, to - from), h: 18, fill: SLEEP_BAND })
    }
    day.diapers.forEach(d => shapes.push({ t: 'rect', x: at(new Date(d), day.start) - 3, y: middle + 2, w: 5, h: 5, fill: COLORS.blue }))
    day.feedings.forEach(f => shapes.push({ t: 'dot', x: at(new Date(f), day.start), y: middle - 3.5, r: 4, fill: COLORS.clay }))
  })
  return {
    title: t('Su ritmo'), subtitle, height, shapes, axis: 'y', selected: days.length - 1,
    legend: [
      { label: t('Toma'), color: COLORS.clay },
      ...(days.some(d => d.diapers.length > 0) ? [{ label: t('Pañal'), color: COLORS.blue }] : []),
      ...(days.some(d => d.sleeps.length > 0) ? [{ label: t('Sueño'), color: SLEEP_BAND }] : []),
    ],
    hits: days.map((d, i) => ({ from: header + row * i, to: header + row * (i + 1), label: formatDate(d.start), text: d.summary })),
    table: {
      head: [t('Día'), t('Tomas'), t('Pañales'), t('Sueño')],
      rows: days.map(d => [formatDate(d.start), d.feedings.map(formatTime).join(', ') || '-', d.diapers.map(formatTime).join(', ') || '-',
        d.sleeps.map(s => `${formatTime(s.from)}-${formatTime(s.to)}`).join(', ') || '-']),
    },
  }
}

export const SLEEP_BAND = '#C9C3EE'

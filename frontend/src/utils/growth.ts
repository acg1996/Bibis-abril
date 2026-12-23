/**
 * Patrones de crecimiento infantil de la OMS para niñas: L, M y S de cada edad.
 * Fuente: https://www.who.int/tools/child-growth-standards/standards (tablas de percentiles).
 */
export type Measure = 'weight_kg' | 'height_cm' | 'head_cm'
type Lms = [l: number, m: number, s: number]

const TABLES: Record<Measure, { weeks: Lms[]; months: Lms[] }> = {
  weight_kg: {
    // De 0 a 13 semanas
    weeks: [
      [0.3809, 3.2322, 0.14171], [0.2671, 3.3388, 0.146], [0.2304, 3.5693, 0.14339], [0.2024, 3.8352, 0.1406], [0.1789, 4.0987, 0.13805],
      [0.1582, 4.3476, 0.13583], [0.1395, 4.5793, 0.13392], [0.1224, 4.795, 0.13228], [0.1065, 4.9959, 0.13087], [0.0918, 5.1842, 0.12966],
      [0.0779, 5.3618, 0.12861], [0.0648, 5.5295, 0.1277], [0.0525, 5.6883, 0.12691], [0.0407, 5.8393, 0.12622],
    ],
    // De 0 a 24 meses
    months: [
      [0.3809, 3.2322, 0.14171], [0.1714, 4.1873, 0.13724], [0.0962, 5.1282, 0.13], [0.0402, 5.8458, 0.12619], [-0.005, 6.4237, 0.12402],
      [-0.043, 6.8985, 0.12274], [-0.0756, 7.297, 0.12204], [-0.1039, 7.6422, 0.12178], [-0.1288, 7.9487, 0.12181], [-0.1507, 8.2254, 0.12199],
      [-0.17, 8.48, 0.12223], [-0.1872, 8.7192, 0.12247], [-0.2024, 8.9481, 0.12268], [-0.2158, 9.1699, 0.12283], [-0.2278, 9.387, 0.12294],
      [-0.2384, 9.6008, 0.12299], [-0.2478, 9.8124, 0.12303], [-0.2562, 10.0226, 0.12306], [-0.2637, 10.2315, 0.12309], [-0.2703, 10.4393, 0.12315],
      [-0.2762, 10.6464, 0.12323], [-0.2815, 10.8534, 0.12335], [-0.2862, 11.0608, 0.1235], [-0.2903, 11.2688, 0.12369], [-0.2941, 11.4775, 0.1239],
    ],
  },
  height_cm: {
    // De 0 a 13 semanas
    weeks: [
      [1, 49.1477, 0.0379], [1, 50.3298, 0.03742], [1, 51.512, 0.03694], [1, 52.4695, 0.03669], [1, 53.3809, 0.03647],
      [1, 54.2454, 0.03627], [1, 55.0642, 0.03609], [1, 55.8406, 0.03593], [1, 56.5767, 0.03578], [1, 57.2761, 0.03564],
      [1, 57.9436, 0.03552], [1, 58.5816, 0.0354], [1, 59.1922, 0.0353], [1, 59.7773, 0.0352],
    ],
    // De 0 a 24 meses
    months: [
      [1, 49.1477, 0.0379], [1, 53.6872, 0.0364], [1, 57.0673, 0.03568], [1, 59.8029, 0.0352], [1, 62.0899, 0.03486],
      [1, 64.0301, 0.03463], [1, 65.7311, 0.03448], [1, 67.2873, 0.03441], [1, 68.7498, 0.0344], [1, 70.1435, 0.03444],
      [1, 71.4818, 0.03452], [1, 72.771, 0.03464], [1, 74.015, 0.03479], [1, 75.2176, 0.03496], [1, 76.3817, 0.03514],
      [1, 77.5099, 0.03534], [1, 78.6055, 0.03555], [1, 79.671, 0.03576], [1, 80.7079, 0.03598], [1, 81.7182, 0.0362],
      [1, 82.7036, 0.03643], [1, 83.6654, 0.03666], [1, 84.604, 0.03688], [1, 85.5202, 0.03711], [1, 86.4153, 0.03734],
    ],
  },
  head_cm: {
    // De 0 a 13 semanas
    weeks: [
      [1, 33.8787, 0.03496], [1, 34.5529, 0.03374], [1, 35.2272, 0.03251], [1, 35.843, 0.03231], [1, 36.3761, 0.03215],
      [1, 36.8472, 0.03202], [1, 37.2711, 0.03191], [1, 37.6584, 0.03182], [1, 38.0167, 0.03173], [1, 38.3516, 0.03166],
      [1, 38.6673, 0.03158], [1, 38.9661, 0.03152], [1, 39.2501, 0.03146], [1, 39.521, 0.0314],
    ],
    // De 0 a 24 meses
    months: [
      [1, 33.8787, 0.03496], [1, 36.5463, 0.0321], [1, 38.2521, 0.03168], [1, 39.5328, 0.0314], [1, 40.5817, 0.03119],
      [1, 41.459, 0.03102], [1, 42.1995, 0.03087], [1, 42.829, 0.03075], [1, 43.3671, 0.03063], [1, 43.83, 0.03053],
      [1, 44.2319, 0.03044], [1, 44.5844, 0.03035], [1, 44.8965, 0.03027], [1, 45.1752, 0.03019], [1, 45.4265, 0.03012],
      [1, 45.6551, 0.03006], [1, 45.865, 0.02999], [1, 46.0598, 0.02993], [1, 46.2424, 0.02987], [1, 46.4152, 0.02982],
      [1, 46.5801, 0.02977], [1, 46.7384, 0.02972], [1, 46.8913, 0.02967], [1, 47.0391, 0.02962], [1, 47.1822, 0.02957],
    ],
  },
}

export const MONTH_DAYS = 30.4375
export const MAX_AGE_DAYS = Math.floor(24 * MONTH_DAYS)
const WEEKLY_DAYS = 13 * 7

/** Valores para una edad en días, interpolando entre las dos edades más cercanas de la tabla. */
function lmsAt(measure: Measure, days: number): Lms {
  const { weeks, months } = TABLES[measure]
  const [rows, position] = days <= WEEKLY_DAYS ? [weeks, days / 7] : [months, days / MONTH_DAYS]
  const i = Math.min(Math.floor(position), rows.length - 2)
  const part = position - i
  return rows[i].map((value, j) => value + (rows[i + 1][j] - value) * part) as Lms
}

/** Valor de la medida en una desviación típica (z) dada. */
export function valueAt(measure: Measure, days: number, z: number): number {
  const [l, m, s] = lmsAt(measure, days)
  return Math.abs(l) < 1e-6 ? m * Math.exp(s * z) : m * (1 + l * s * z) ** (1 / l)
}

/** Distribución normal acumulada (aproximación de Abramowitz y Stegun, error < 1e-7). */
const normal = (z: number) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const tail = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) *
    t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return z > 0 ? 1 - tail : tail
}

/** Percentil de 0 a 100, o null si la edad queda fuera de las tablas. */
export function percentileOf(measure: Measure, days: number, value: number): number | null {
  if (days < 0 || days > MAX_AGE_DAYS || value <= 0) return null
  const [l, m, s] = lmsAt(measure, days)
  return normal(Math.abs(l) < 1e-6 ? Math.log(value / m) / s : ((value / m) ** l - 1) / (l * s)) * 100
}

export const percentileText = (percentile: number) =>
  percentile < 1 ? 'Por debajo del percentil 1' : percentile > 99 ? 'Por encima del percentil 99' : `Percentil ${Math.round(percentile)}`

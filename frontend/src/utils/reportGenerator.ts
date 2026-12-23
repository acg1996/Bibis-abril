import type { BabyData } from '../lib/baby'
import { fetchAll } from '../lib/db'
import { describeEvent, toEntries } from '../lib/describe'
import { MILK_LABELS, type BabyEvent, type Feeding, type Illness, type MilkType, type VitaminDLog } from '../types'
import {
  addDays, dayKey, formatAge, formatDate, formatDay, formatDuration, formatTime, minutesBetween, minutesWithin, parseDay, startOfDay,
} from './dateHelpers'

export type ReportPeriod = 'weekly' | 'monthly' | 'total'

export const PERIOD_LABELS: Record<ReportPeriod, string> = {
  weekly: '7 días',
  monthly: '30 días',
  total: 'Total',
}

interface ReportSource {
  data: BabyData
  babyName: string
  nameOf: (userId: string | null) => string | undefined
}

interface Table {
  title: string
  head?: string[]
  body: string[][]
  /** Columna de texto largo. */
  wide?: number
}

/** Primer día incluido en el periodo, o null si se quiere todo el historial. */
export function getPeriodStart(period: ReportPeriod, now = new Date()): Date | null {
  if (period === 'total') return null
  return addDays(startOfDay(now), period === 'weekly' ? -6 : -29)
}

// Las fuentes estándar del PDF no incluyen emojis ni otros alfabetos.
const pdfText = (text: string) => text.replace(/[^\n\x20-\x7E\u00A0-\u00FF]/gu, '').trim()

const decimal = (value: number | null, unit: string) => value === null ? '-' : `${String(value).replace('.', ',')} ${unit}`
const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

/** Convierte los registros (en orden cronológico) en las tablas del reporte. */
export function buildReport(
  { feedings, vitamins, events }: { feedings: Feeding[]; vitamins: VitaminDLog[]; events: BabyEvent[] },
  data: BabyData,
  from: Date | null,
  nameOf: ReportSource['nameOf'],
  now = new Date(),
): Table[] {
  const bottles = feedings.filter(f => f.milk_type !== 'Pecho')
  const breast = feedings.filter(f => f.milk_type === 'Pecho')
  const nursing = (list: Feeding[]) => list.reduce((sum, f) => f.ended_at ? sum + minutesBetween(f.created_at, f.ended_at) : sum, 0)
  const ml = (list: Feeding[], type?: MilkType) => list.reduce((sum, f) => type && f.milk_type !== type ? sum : sum + f.amount_ml, 0)
  const taken = vitamins.filter(v => v.took)
  const sleeps = events.filter(e => e.kind === 'sleep')
  const totalMl = ml(bottles)
  const gaps = new Map(feedings.slice(1).map((f, i) => [f.id, minutesBetween(feedings[i].created_at, f.created_at)]))
  const gapValues = [...gaps.values()]
  const entries = toEntries({ feedings, vitamins: taken, events }, data.medications)

  // Un sueño que pasa de medianoche cuenta en los dos días.
  const keys = new Set(entries.map(entry => dayKey(entry.at)))
  sleeps.forEach(s => {
    const last = dayKey(s.ended_at ?? now)
    for (let day = startOfDay(s.started_at); dayKey(day) <= last; day = addDays(day, 1)) keys.add(dayKey(day))
  })
  const days = [...keys].filter(key => !from || key >= dayKey(from)).sort().map(key => {
    const start = parseDay(key)
    const on = <T extends { created_at: string }>(list: T[]) => list.filter(item => dayKey(item.created_at) === key)
    return {
      key,
      feedings: on(feedings),
      vitamins: on(taken),
      diapers: events.filter(e => e.kind === 'diaper' && dayKey(e.started_at) === key).length,
      sleep: sleeps.reduce((sum, s) => sum + minutesWithin(s.started_at, s.ended_at, start, addDays(start, 1), now), 0),
    }
  })
  const feedingDays = days.filter(d => d.feedings.length > 0).length
  const bottleDays = days.filter(d => d.feedings.some(f => f.milk_type !== 'Pecho')).length
  const sleepDays = days.filter(d => d.sleep > 0)
  const diaperDays = days.filter(d => d.diapers > 0)

  const summary = [
    ['Tomas registradas', String(feedings.length)],
    ['Volumen total en biberón', `${totalMl} ml`],
    ['Días con vitamina D', String(days.filter(d => d.vitamins.length > 0).length)],
  ]
  if (feedingDays > 0) summary.push(['Tomas por día con tomas', (feedings.length / feedingDays).toFixed(1).replace('.', ',')])
  if (bottles.length > 0) {
    const amounts = bottles.map(f => f.amount_ml)
    summary.push(
      ['Media por día con biberón', `${Math.round(totalMl / bottleDays)} ml`],
      ['Media por biberón', `${Math.round(totalMl / bottles.length)} ml`],
      ['Biberón menor / mayor', `${Math.min(...amounts)} ml / ${Math.max(...amounts)} ml`],
    )
  }
  if (gapValues.length > 0) {
    summary.push(
      ['Tiempo medio entre tomas', formatDuration(average(gapValues))],
      ['Tiempo máximo entre tomas', formatDuration(Math.max(...gapValues))],
    )
  }
  if (diaperDays.length > 0) summary.push(['Pañales por día con pañales', average(diaperDays.map(d => d.diapers)).toFixed(1).replace('.', ',')])
  if (sleepDays.length > 0) summary.push(['Sueño por día con sueño', formatDuration(average(sleepDays.map(d => d.sleep)))])

  const tables: Table[] = [
    { title: 'Resumen', body: summary },
    {
      title: 'Por tipo de leche', head: ['Tipo', 'Tomas', 'Cantidad', '% del volumen'],
      body: (Object.keys(MILK_LABELS) as MilkType[]).map(type => type === 'Pecho'
        ? [MILK_LABELS[type], String(breast.length), formatDuration(nursing(breast)), '-']
        : [MILK_LABELS[type], String(bottles.filter(f => f.milk_type === type).length), `${ml(bottles, type)} ml`,
            `${totalMl > 0 ? Math.round(ml(bottles, type) / totalMl * 100) : 0} %`]),
    },
    {
      title: 'Día a día',
      head: ['Fecha', 'Tomas', 'Biberón', 'Materna', 'Fórmula', 'Mezcla', 'Pecho', 'Pañales', 'Sueño', 'Vit. D'],
      body: days.map(d => [
        formatDay(d.key), String(d.feedings.length), `${ml(d.feedings)} ml`,
        ...(['Materna', 'Formula', 'Mezcla'] as const).map(type => `${ml(d.feedings, type)} ml`),
        formatDuration(nursing(d.feedings.filter(f => f.milk_type === 'Pecho'))), String(d.diapers), formatDuration(d.sleep),
        d.vitamins.map(v => formatTime(v.created_at)).join(', ') || '-',
      ]),
    },
  ]

  const firstDay = from ? dayKey(from) : ''
  const illnesses = data.illnesses.filter(i => (i.ended_on ?? dayKey(now)) >= firstDay)
  if (illnesses.length > 0) {
    tables.push({
      title: 'Episodios de salud', head: ['Qué ha tenido', 'Desde', 'Hasta', 'Notas'], wide: 3,
      body: illnesses.map(i => [i.title, formatDay(i.started_on), i.ended_on ? formatDay(i.ended_on) : 'Sigue', i.notes ?? '']),
    })
  }
  const growth = events.filter(e => e.kind === 'growth')
  if (growth.length > 0) {
    tables.push({
      title: 'Crecimiento', head: ['Fecha', 'Peso', 'Altura', 'Cabeza'],
      body: growth.map(e => [formatDate(e.started_at), decimal(e.weight_kg, 'kg'), decimal(e.height_cm, 'cm'), decimal(e.head_cm, 'cm')]),
    })
  }
  const vaccines = data.vaccines.filter(v => v.given_on && v.given_on >= firstDay)
  if (vaccines.length > 0) {
    tables.push({ title: 'Vacunas puestas', head: ['Vacuna', 'Fecha', 'Notas'], wide: 2, body: vaccines.map(v => [v.name, formatDay(v.given_on!), v.notes ?? '']) })
  }
  const appointments = data.appointments.filter(a => dayKey(a.starts_at) >= firstDay && new Date(a.starts_at) <= now)
  if (appointments.length > 0) {
    tables.push({
      title: 'Citas', head: ['Fecha', 'Cita', 'Qué nos dijeron'], wide: 2,
      body: appointments.map(a => [formatDate(a.starts_at), a.title, a.outcome ?? '']),
    })
  }
  tables.push({
    title: 'Historial completo', head: ['Fecha', 'Hora', 'Registro', 'Detalle', 'Desde la toma anterior', 'Quién', 'Notas'], wide: 6,
    body: entries.map(entry => [
      formatDate(entry.at), formatTime(entry.at), entry.title, entry.detail,
      gaps.has(entry.record.id) ? formatDuration(gaps.get(entry.record.id)!) : '-', nameOf(entry.loggedBy) ?? '-', entry.notes ?? '',
    ]),
  })
  return tables
}

const slugify = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'bebe'

async function createPdf(title: string, lines: string[], tables: Table[], name: string): Promise<File> {
  // La librería de PDF pesa bastante: solo se descarga al pedir un PDF.
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const now = new Date()
  const doc = new jsPDF({ compress: true })
  const margin = 14
  const pageHeight = doc.internal.pageSize.getHeight()
  const width = doc.internal.pageSize.getWidth() - margin * 2
  let y = 20

  doc.setProperties({ title })
  doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(74)
  const heading: string[] = doc.splitTextToSize(pdfText(title), width)
  doc.text(heading, margin, y)
  y += heading.length * 7
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(110)
  for (const line of [...lines, `Generado el ${formatDate(now)} a las ${formatTime(now)}`]) {
    const wrapped: string[] = doc.splitTextToSize(pdfText(line), width)
    doc.text(wrapped, margin, y)
    y += wrapped.length * 5
  }
  y += 5

  for (const { title: tableTitle, head, body, wide } of tables) {
    if (y > pageHeight - 45) {
      doc.addPage()
      y = 20
    }
    doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(74)
    doc.text(tableTitle, margin, y)
    autoTable(doc, {
      startY: y + 3,
      margin: { left: margin, right: margin, bottom: 18 },
      head: head ? [head] : undefined,
      body: body.length > 0 ? body.map(row => row.map(pdfText)) : [[{ content: 'Sin registros', colSpan: head?.length ?? 1 }]],
      theme: 'striped',
      rowPageBreak: 'avoid',
      styles: { fontSize: (head?.length ?? 0) > 6 ? 8 : 9, cellPadding: 1.8, textColor: 60 },
      headStyles: { fillColor: [190, 100, 68], textColor: 255 },
      alternateRowStyles: { fillColor: [250, 246, 238] },
      columnStyles: wide === undefined ? {} : { [wide]: { cellWidth: (head?.length ?? 0) > 6 ? 45 : 70 } },
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12
  }

  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page)
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(130)
    doc.text(`Página ${page} de ${pages}`, margin + width, pageHeight - 8, { align: 'right' })
  }
  return new File([doc.output('blob')], `${name}-${dayKey(now)}.pdf`, { type: 'application/pdf' })
}

export async function createReportFile({ period, data, babyName, nameOf }: ReportSource & { period: ReportPeriod }): Promise<File> {
  const from = getPeriodStart(period)
  const [feedings, vitamins, events] = await Promise.all([
    fetchAll<Feeding>('feedings', 'created_at', from),
    fetchAll<VitaminDLog>('vitamin_d', 'created_at', from),
    fetchAll<BabyEvent>('events', 'started_at', from),
  ])
  const dates = [...feedings.map(f => f.created_at), ...vitamins.map(v => v.created_at), ...events.map(e => e.started_at)]
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
  const range = dates.length > 0 ? `${formatDate(dates[0])} - ${formatDate(dates[dates.length - 1])}` : 'sin registros'
  const suffix = { weekly: '7-dias', monthly: '30-dias', total: 'completo' }[period]
  return createPdf(`Reporte de ${babyName}`, [`Periodo: ${PERIOD_LABELS[period]} (${range})`],
    buildReport({ feedings, vitamins, events }, data, from, nameOf), `reporte-${slugify(babyName)}-${suffix}`)
}

export async function createIllnessFile({ illness, data, babyName, nameOf }: ReportSource & { illness: Illness }): Promise<File> {
  const events = data.events.filter(e => e.illness_id === illness.id).reverse()
  const temperatures = events.filter(e => e.kind === 'temperature')
  const when = (e: BabyEvent) => [formatDate(e.started_at), formatTime(e.started_at)]
  const { profile } = data
  const summary = [
    ['Desde', formatDay(illness.started_on)],
    ['Hasta', illness.ended_on ? formatDay(illness.ended_on) : 'Sigue mala'],
    ['Temperatura máxima', temperatures.length > 0 ? decimal(Math.max(...temperatures.map(e => e.temperature ?? 0)), '°C') : '-'],
    ['Alergias', profile?.allergies || 'Sin indicar'],
  ]
  if (illness.notes) summary.push(['Notas', illness.notes])
  const tables: Table[] = [
    { title: 'Resumen', body: summary },
    { title: 'Temperaturas', head: ['Fecha', 'Hora', 'Temperatura', 'Notas'], wide: 3, body: temperatures.map(e => [...when(e), decimal(e.temperature, '°C'), e.notes ?? '']) },
    { title: 'Síntomas', head: ['Fecha', 'Hora', 'Síntoma', 'Notas'], wide: 3, body: events.filter(e => e.kind === 'symptom').map(e => [...when(e), e.detail ?? '', e.notes ?? '']) },
    {
      title: 'Medicinas dadas', head: ['Fecha', 'Hora', 'Medicina', 'Cantidad', 'Quién', 'Notas'], wide: 5,
      body: events.filter(e => e.kind === 'medicine').map(e => {
        const { title, detail } = describeEvent(e, data.medications)
        return [...when(e), title, detail || '-', nameOf(e.logged_by) ?? '-', e.notes ?? '']
      }),
    },
  ]
  const appointments = data.appointments.filter(a => a.illness_id === illness.id)
  if (appointments.length > 0) {
    tables.push({
      title: 'Citas', head: ['Fecha', 'Cita', 'Preguntas', 'Qué nos dijeron'], wide: 3,
      body: appointments.map(a => [`${formatDate(a.starts_at)} ${formatTime(a.starts_at)}`, a.title, a.questions ?? '', a.outcome ?? '']),
    })
  }
  const born = profile?.birth_date ? [`Nacida el ${formatDay(profile.birth_date)} (${formatAge(profile.birth_date)})`] : []
  return createPdf(`${babyName}: ${illness.title}`, born, tables, `salud-${slugify(babyName)}-${slugify(illness.title)}`)
}

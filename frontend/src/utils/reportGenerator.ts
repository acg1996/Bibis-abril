import type { jsPDF } from 'jspdf'
import type { BabyData } from '../lib/baby'
import { describeEvent, toEntries } from '../lib/describe'
import { milestoneName } from '../lib/milestones'
import type { BabyEvent, BabyProfile, Illness } from '../types'
import { CHART_WIDTH, decimal, lineChart, TEXT_SIZE, type Chart } from './charts'
import { dayKey, formatAge, formatDate, formatDay, formatDuration, formatTime, minutesBetween, parseDay } from './dateHelpers'
import { percentileOf, percentileShort, type Measure } from './growth'
import { groupBy, illnessesIn, MILKS, mlOf, nursingOf, type Report, type Tile } from './report'
import { t } from '../lib/i18n'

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

// Las fuentes estándar del PDF no incluyen emojis ni otros alfabetos.
const pdfText = (text: string) => text.replace(/[^\n\x20-\x7E\u00A0-\u00FF]/gu, '').trim()

const measure = (value: number | null, unit: string) => value === null ? '-' : `${decimal(value)} ${unit}`

/** Una medida con su percentil de la OMS, si se conoce la fecha de nacimiento y qué curvas usar. */
const withPercentile = (event: BabyEvent, key: Measure, unit: string, { birth_date: birth, sex }: BabyProfile) => {
  const value = event[key]
  const age = birth ? Math.floor(minutesBetween(parseDay(birth), event.started_at) / 1440) : -1
  const percentile = value === null || !sex ? null : percentileOf(sex, key, age, value)
  const text = percentile === null ? '' : ` (P${percentileShort(percentile)})`
  return measure(value, unit) + text
}

/** Las tablas que acompañan a las gráficas. Las que no tienen datos no salen. */
export function buildTables(report: Report, data: BabyData, nameOf: ReportSource['nameOf'], history: boolean, now = new Date()): Table[] {
  const { records: { feedings, vitamins, events }, days, gaps, range } = report
  const inRange = (key: string) => key >= range.from && key <= range.to
  const bottleMl = mlOf(feedings)
  const breast = feedings.filter(f => f.milk_type === 'Pecho')
  const withNursing = breast.length > 0
  const withBaths = days.some(d => d.baths > 0)
  const tables: Table[] = []
  const add = (table: Table) => { if (table.body.length > 0) tables.push(table) }

  add({
    title: t('Por tipo de leche'), head: [t('Tipo'), t('Tomas'), t('Total'), t('% del biberón')],
    body: MILKS.map(m => ({ ...m, rows: feedings.filter(f => f.milk_type === m.type) })).filter(m => m.rows.length > 0).map(m => m.type === 'Pecho'
      ? [m.label, String(m.rows.length), formatDuration(nursingOf(m.rows)), '-']
      : [m.label, String(m.rows.length), `${mlOf(m.rows)} ml`, `${bottleMl > 0 ? Math.round(mlOf(m.rows) / bottleMl * 100) : 0} %`]),
  })
  const illnesses = illnessesIn(data, range)
  add({
    title: t('Episodios de salud'), head: [t('Qué ha tenido'), t('Desde'), t('Hasta'), t('Temp. máxima'), t('Notas')], wide: 4,
    body: illnesses.map(i => {
      const temperatures = data.events.flatMap(e => e.illness_id === i.id && e.temperature !== null ? [e.temperature] : [])
      return [i.title, formatDay(i.started_on), i.ended_on ? formatDay(i.ended_on) : t('Sigue'),
        temperatures.length > 0 ? measure(Math.max(...temperatures), '°C') : '-', i.notes ?? '']
    }),
  })
  add({
    title: t('Medicinas dadas'), head: [t('Medicina'), t('Dosis dadas'), t('Primera'), t('Última')],
    body: [...groupBy(events.filter(e => e.kind === 'medicine'), e => describeEvent(e, data.medications).title)].map(([name, doses]) => {
      const when = (e: BabyEvent) => `${formatDate(e.started_at)} ${formatTime(e.started_at)}`
      return [name, String(doses.length), when(doses[0]), when(doses[doses.length - 1])]
    }),
  })
  add({
    title: t('Crecimiento'), head: [t('Fecha'), t('Peso'), t('Altura'), t('Cabeza')],
    body: events.filter(e => e.kind === 'growth').map(e => [formatDate(e.started_at), withPercentile(e, 'weight_kg', 'kg', data.profile), withPercentile(e, 'height_cm', 'cm', data.profile), withPercentile(e, 'head_cm', 'cm', data.profile)]),
  })
  add({
    title: t('Vacunas puestas'), head: [t('Vacuna'), t('Fecha'), t('Notas')], wide: 2,
    body: data.vaccines.filter(v => v.given_on && inRange(v.given_on)).map(v => [v.name, formatDay(v.given_on!), v.notes ?? '']),
  })
  add({
    title: t('Citas'), head: [t('Fecha'), t('Cita'), t('Qué nos dijeron')], wide: 2,
    body: data.appointments.filter(a => inRange(dayKey(a.starts_at)) && new Date(a.starts_at) <= now)
      .map(a => [formatDate(a.starts_at), a.title, a.outcome ?? '']),
  })
  add({
    title: t('Hitos'), head: [t('Fecha'), t('Hito'), t('Notas')], wide: 2,
    body: events.filter(e => e.kind === 'milestone').map(e => [formatDate(e.started_at), milestoneName(e.detail), e.notes ?? '']),
  })
  add({
    title: t('Día a día'),
    head: [t('Fecha'), t('Tomas'), t('Biberón'), ...(withNursing ? ['Pecho'] : []), t('Pañales'), t('Con caca'), t('Sueño'), t('Vitamina D'), ...(withBaths ? [t('Baño')] : [])],
    body: days.filter(d => d.feedings.length + d.diapers + d.sleep + d.vitamins.length + d.baths > 0).map(d => [
      formatDay(d.key), String(d.feedings.length || '-'), d.ml > 0 ? `${d.ml} ml` : '-',
      ...(withNursing ? [d.nursing > 0 ? formatDuration(d.nursing) : '-'] : []),
      String(d.diapers || '-'), String(d.poop + d.both || '-'), d.sleep > 0 ? formatDuration(d.sleep) : '-',
      d.vitamins.map(v => formatTime(v.created_at)).join(', ') || '-',
      ...(withBaths ? [d.baths > 0 ? t('Sí') : '-'] : []),
    ]),
  })
  if (history) {
    add({
      title: t('Todos los registros'), head: [t('Fecha'), t('Hora'), t('Registro'), t('Detalle'), t('Desde la anterior'), t('Quién'), t('Notas')], wide: 6,
      body: toEntries({ feedings, vitamins, events }, data.medications).map(entry => [
        formatDate(entry.at), formatTime(entry.at), entry.title, entry.detail,
        gaps.has(entry.record.id) ? formatDuration(gaps.get(entry.record.id)!) : '-', nameOf(entry.loggedBy) ?? '-', entry.notes ?? '',
      ]),
    })
  }
  return tables
}

const slugify = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'bebe'

const TEXT = 74
const MUTED = 110

/** Dibuja en el PDF la misma gráfica que se ve en la app. `width` en milímetros. */
function drawChart(doc: jsPDF, chart: Chart, x: number, y: number, width: number) {
  const k = width / CHART_WIDTH
  doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(TEXT).text(pdfText(chart.title), x, y + 4)
  if (chart.subtitle) doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(MUTED).text(pdfText(chart.subtitle), x, y + 8)
  const top = y + CHART_HEADER
  for (const s of chart.shapes) {
    if (s.t === 'rect') {
      doc.setFillColor(s.fill)
      const [rx, ry, rw, rh] = [x + s.x * k, top + s.y * k, s.w * k, s.h * k]
      const r = s.round ? Math.min(4 * k, rw / 2, rh / 2) : 0
      if (r > 0) {
        doc.roundedRect(rx, ry, rw, rh, r, r, 'F')
        doc.rect(rx, ry + r, rw, rh - r, 'F')
      } else {
        doc.rect(rx, ry, rw, rh, 'F')
      }
    } else if (s.t === 'line') {
      doc.setDrawColor(s.stroke).setLineWidth(s.width * k * 0.8).setLineJoin('round')
      s.points.slice(1).forEach((p, i) => doc.line(x + s.points[i][0] * k, top + s.points[i][1] * k, x + p[0] * k, top + p[1] * k))
    } else if (s.t === 'dot') {
      doc.setFillColor(s.fill).setDrawColor(255).setLineWidth(1.5 * k).circle(x + s.x * k, top + s.y * k, s.r * k, 'FD')
    } else {
      // De unidades del lienzo a puntos tipográficos.
      doc.setFont('helvetica', s.bold ? 'bold' : 'normal').setFontSize(Math.min(8, Math.max(6, TEXT_SIZE * k * 72 / 25.4))).setTextColor(s.bold ? TEXT : MUTED)
      doc.text(pdfText(s.text), x + s.x * k, top + s.y * k, { align: ({ start: 'left', middle: 'center', end: 'right' } as const)[s.anchor] })
    }
  }
  let legendX = x
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(TEXT)
  for (const { label, color } of chart.legend) {
    const legendY = top + chart.height * k + 4
    doc.setFillColor(color).rect(legendX, legendY - 2.2, 2.4, 2.4, 'F').text(pdfText(label), legendX + 3.4, legendY)
    legendX += doc.getTextWidth(pdfText(label)) + 8
  }
}

const CHART_HEADER = 10
const chartHeight = (chart: Chart, width: number) => CHART_HEADER + chart.height * width / CHART_WIDTH + (chart.legend.length > 0 ? 6 : 0)

interface PdfContent { title: string; lines: string[]; name: string; tiles?: Tile[]; highlights?: string[]; charts?: Chart[]; tables: Table[] }

async function createPdf({ title, lines, name, tiles = [], highlights = [], charts = [], tables }: PdfContent): Promise<File> {
  // La librería de PDF pesa bastante: solo se descarga al pedir un PDF.
  const [{ jsPDF: Pdf }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const now = new Date()
  const doc = new Pdf({ compress: true })
  const margin = 14
  const pageHeight = doc.internal.pageSize.getHeight()
  const width = doc.internal.pageSize.getWidth() - margin * 2
  let y = 20

  doc.setProperties({ title })
  doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(TEXT)
  const heading: string[] = doc.splitTextToSize(pdfText(title), width)
  doc.text(heading, margin, y)
  y += heading.length * 7
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(MUTED)
  for (const line of [...lines, t('Generado el {0} a las {1}', formatDate(now), formatTime(now))]) {
    const wrapped: string[] = doc.splitTextToSize(pdfText(line), width)
    doc.text(wrapped, margin, y)
    y += wrapped.length * 5
  }
  y += 5

  const newPageIfNeeded = (height: number) => {
    if (y + height <= pageHeight - 18) return
    doc.addPage()
    y = 20
  }
  const heading2 = (text: string) => {
    doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(TEXT).text(text, margin, y)
    y += 4
  }

  if (tiles.length > 0) {
    const gap = 3
    const tileWidth = (width - gap * 3) / 4
    tiles.forEach((tile, i) => {
      const x = margin + (i % 4) * (tileWidth + gap)
      const tileY = y + Math.floor(i / 4) * 21
      doc.setFillColor(250, 246, 238).roundedRect(x, tileY, tileWidth, 18, 2, 2, 'F')
      doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(MUTED).text(pdfText(tile.label), x + 3, tileY + 5)
      doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(TEXT).text(pdfText(tile.value), x + 3, tileY + 11.5)
      if (tile.change) doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(MUTED).text(pdfText(tile.change), x + 3, tileY + 15.8)
    })
    y += Math.ceil(tiles.length / 4) * 21 + 1
    const note = t('Medias de los días con ese dato apuntado, sin contar el día en curso.') + (tiles.some(tile => tile.change) ? ' ' + t('Debajo, la diferencia con el periodo anterior.') : '')
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(MUTED).text(note, margin, y + 1)
    y += 10
  }
  if (highlights.length > 0) {
    heading2(t('Lo más destacado'))
    y += 2
    doc.setFont('helvetica', 'normal').setFontSize(9.5).setTextColor(60)
    for (const text of highlights) {
      const wrapped: string[] = doc.splitTextToSize(pdfText(text), width - 5)
      doc.setFillColor(190, 100, 68).circle(margin + 1, y - 1.1, 0.7, 'F').text(wrapped, margin + 4, y)
      y += wrapped.length * 4.6
    }
    y += 5
  }
  // La gráfica del ritmo ocupa todo el ancho; el resto va de dos en dos.
  const column = (width - 8) / 2
  const wideCharts = charts.filter(c => c.axis === 'y')
  const pairs = charts.filter(c => c.axis === 'x')
  const chartWidth = width * 0.8
  const drawWide = (chart: Chart) => {
    newPageIfNeeded(chartHeight(chart, chartWidth))
    drawChart(doc, chart, margin + width * 0.1, y, chartWidth)
    y += chartHeight(chart, chartWidth) + 6
  }
  // Si no cabe en lo que queda de página, va al final para no dejar un hueco en blanco.
  const fits = (chart: Chart) => y + chartHeight(chart, chartWidth) <= pageHeight - 18
  const later = wideCharts.filter(chart => !fits(chart))
  wideCharts.filter(fits).forEach(drawWide)
  for (let i = 0; i < pairs.length; i += 2) {
    const row = pairs.slice(i, i + 2)
    const height = Math.max(...row.map(c => chartHeight(c, column)))
    newPageIfNeeded(height)
    row.forEach((chart, j) => drawChart(doc, chart, margin + j * (column + 8), y, column))
    y += height + 6
  }
  later.forEach(drawWide)
  if (charts.length > 0) y += 4

  for (const { title: tableTitle, head, body, wide } of tables) {
    newPageIfNeeded(27)
    heading2(tableTitle)
    autoTable(doc, {
      startY: y - 1,
      margin: { left: margin, right: margin, bottom: 18 },
      head: head ? [head] : undefined,
      body: body.length > 0 ? body.map(row => row.map(pdfText)) : [[{ content: t('Sin registros'), colSpan: head?.length ?? 1 }]],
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
    doc.text(t('Página {0} de {1}', page, pages), margin + width, pageHeight - 8, { align: 'right' })
  }
  return new File([doc.output('blob')], `${name}-${dayKey(now)}.pdf`, { type: 'application/pdf' })
}

const born = ({ profile }: BabyData, at?: Date) =>
  profile.birth_date ? [t('Fecha de nacimiento: {0} ({1})', formatDay(profile.birth_date), formatAge(profile.birth_date, at))] : []

export async function createReportFile({ report, data, babyName, nameOf, history }: ReportSource & { report: Report; history: boolean }): Promise<File> {
  const { range, tiles, highlights, charts } = report
  return createPdf({
    title: t('Reporte de {0}', babyName),
    lines: [...born(data), t('Del {0} al {1}', formatDay(range.from), formatDay(range.to))],
    name: `${slugify(t('Reportes'))}-${slugify(babyName)}-${range.from}`,
    tiles, highlights, charts, tables: buildTables(report, data, nameOf, history),
  })
}

export async function createIllnessFile({ illness, data, babyName, nameOf }: ReportSource & { illness: Illness }): Promise<File> {
  const events = data.events.filter(e => e.illness_id === illness.id).reverse()
  const temperatures = events.filter(e => e.kind === 'temperature')
  const when = (e: BabyEvent) => [formatDate(e.started_at), formatTime(e.started_at)]
  const { profile } = data
  const summary = [
    [t('Desde'), formatDay(illness.started_on)],
    [t('Hasta'), illness.ended_on ? formatDay(illness.ended_on) : t('Sigue')],
    [t('Temperatura máxima'), temperatures.length > 0 ? measure(Math.max(...temperatures.map(e => e.temperature ?? 0)), '°C') : '-'],
    [t('Alergias'), profile.allergies || t('Sin indicar')],
  ]
  if (illness.notes) summary.push([t('Notas'), illness.notes])
  const tables: Table[] = [
    { title: t('Resumen'), body: summary },
    { title: t('Temperaturas'), head: [t('Fecha'), t('Hora'), t('Temperatura'), t('Notas')], wide: 3, body: temperatures.map(e => [...when(e), measure(e.temperature, '°C'), e.notes ?? '']) },
    { title: t('Síntomas'), head: [t('Fecha'), t('Hora'), t('Síntoma'), t('Notas')], wide: 3, body: events.filter(e => e.kind === 'symptom').map(e => [...when(e), e.detail ?? '', e.notes ?? '']) },
    {
      title: t('Medicinas dadas'), head: [t('Fecha'), t('Hora'), t('Medicina'), t('Cantidad'), t('Quién'), t('Notas')], wide: 5,
      body: events.filter(e => e.kind === 'medicine').map(e => {
        const { title, detail } = describeEvent(e, data.medications)
        return [...when(e), title, detail || '-', nameOf(e.logged_by) ?? '-', e.notes ?? '']
      }),
    },
  ]
  const appointments = data.appointments.filter(a => a.illness_id === illness.id)
  if (appointments.length > 0) {
    tables.push({
      title: t('Citas'), head: [t('Fecha'), t('Cita'), t('Preguntas'), t('Qué nos dijeron')], wide: 3,
      body: appointments.map(a => [`${formatDate(a.starts_at)} ${formatTime(a.starts_at)}`, a.title, a.questions ?? '', a.outcome ?? '']),
    })
  }
  const chart = temperatures.length > 1
    ? lineChart(t('Temperatura'), '°C', temperatures.map(e => ({ at: e.started_at, value: e.temperature! })))
    : null
  return createPdf({
    title: `${babyName}: ${illness.title}`, lines: born(data), name: `${slugify(t('Salud'))}-${slugify(babyName)}-${slugify(illness.title)}`,
    charts: chart ? [chart] : [], tables,
  })
}

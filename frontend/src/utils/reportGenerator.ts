import { supabase } from '../lib/supabase'
import { MILK_LABELS, type Feeding, type MilkType, type VitaminDLog } from '../types'
import { formatDate, formatTime, startOfDay } from './dateHelpers'

export type ReportPeriod = 'weekly' | 'monthly' | 'total'

export const PERIOD_LABELS: Record<ReportPeriod, string> = {
  weekly: '7 días',
  monthly: '30 días',
  total: 'Total',
}

const PAGE_SIZE = 1000
const MILK_TYPES = Object.keys(MILK_LABELS) as MilkType[]

/** Primer día incluido en el periodo, o null si se quiere todo el historial. */
export function getPeriodStart(period: ReportPeriod, now = new Date()): Date | null {
  if (period === 'total') return null
  const start = startOfDay(now)
  start.setDate(start.getDate() - (period === 'weekly' ? 6 : 29))
  return start
}

/** Supabase devuelve como mucho 1000 filas por consulta: se piden por páginas. */
async function fetchAll<T>(table: 'feedings' | 'vitamin_d', columns: string, from: Date | null): Promise<T[]> {
  const rows: T[] = []
  while (true) {
    let query = supabase.from(table).select(columns)
    if (from) query = query.gte('created_at', from.toISOString())
    const { data, error } = await query
      .order('created_at').order('id')
      .range(rows.length, rows.length + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...(data as T[]))
    if (data.length < PAGE_SIZE) return rows
  }
}

const formatDuration = (minutes: number) => {
  const total = Math.round(minutes)
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, '0')} min`
}

// Las fuentes estándar del PDF no incluyen emojis ni otros alfabetos.
const pdfText = (text: string) => text.replace(/[^\n\x20-\x7E\u00A0-\u00FF]/gu, '').trim()

/** Convierte los registros (en orden cronológico) en las tablas del reporte. */
export function buildReport(feedings: Feeding[], vitaminLogs: VitaminDLog[]) {
  const vitamins = vitaminLogs.filter(v => v.took)
  const totalMl = feedings.reduce((sum, f) => sum + f.amount_ml, 0)
  const amounts = feedings.map(f => f.amount_ml)
  const gaps = feedings.slice(1).map((f, i) =>
    (new Date(f.created_at).getTime() - new Date(feedings[i].created_at).getTime()) / 60000)

  const days = new Map<string, { feedings: Feeding[]; vitamins: VitaminDLog[] }>()
  const events = [
    ...feedings.map((feeding, i) => ({ at: feeding.created_at, feeding, gap: i > 0 ? gaps[i - 1] : null })),
    ...vitamins.map(vitamin => ({ at: vitamin.created_at, vitamin })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())

  for (const event of events) {
    const key = formatDate(event.at)
    const day = days.get(key) ?? { feedings: [], vitamins: [] }
    if ('feeding' in event) day.feedings.push(event.feeding)
    else day.vitamins.push(event.vitamin)
    days.set(key, day)
  }

  const allDays = [...days]
  const feedingDays = allDays.filter(([, day]) => day.feedings.length > 0).length
  const vitaminDays = allDays.filter(([, day]) => day.vitamins.length > 0).length
  const mlOf = (list: Feeding[], type?: MilkType) =>
    list.reduce((sum, f) => type && f.milk_type !== type ? sum : sum + f.amount_ml, 0)

  const summary: string[][] = [
    ['Tomas registradas', String(feedings.length)],
    ['Volumen total', `${totalMl} ml`],
    ['Días con tomas', String(feedingDays)],
    ['Días con vitamina D', String(vitaminDays)],
  ]
  if (feedings.length > 0) {
    summary.push(
      ['Media por día con tomas', `${Math.round(totalMl / feedingDays)} ml`],
      ['Tomas por día con tomas', (feedings.length / feedingDays).toFixed(1).replace('.', ',')],
      ['Media por toma', `${Math.round(totalMl / feedings.length)} ml`],
      ['Toma menor / mayor', `${Math.min(...amounts)} ml / ${Math.max(...amounts)} ml`],
    )
  }
  if (gaps.length > 0) {
    summary.push(
      ['Tiempo medio entre tomas', formatDuration(gaps.reduce((a, b) => a + b, 0) / gaps.length)],
      ['Tiempo máximo entre tomas', formatDuration(Math.max(...gaps))],
    )
  }

  return {
    summary,
    byType: MILK_TYPES.map(type => {
      const list = feedings.filter(f => f.milk_type === type)
      const ml = mlOf(list)
      return [
        MILK_LABELS[type],
        String(list.length),
        `${ml} ml`,
        `${totalMl > 0 ? Math.round(ml / totalMl * 100) : 0} %`,
      ]
    }),
    byDay: allDays.map(([date, day]) => [
      date,
      String(day.feedings.length),
      `${mlOf(day.feedings)} ml`,
      ...MILK_TYPES.map(type => `${mlOf(day.feedings, type)} ml`),
      day.vitamins.map(v => formatTime(v.created_at)).join(', ') || '-',
    ]),
    history: events.map(event => 'feeding' in event
      ? [
          formatDate(event.at),
          formatTime(event.at),
          MILK_LABELS[event.feeding.milk_type] ?? event.feeding.milk_type,
          `${event.feeding.amount_ml} ml`,
          event.gap === null ? '-' : formatDuration(event.gap),
          pdfText(event.feeding.notes ?? ''),
        ]
      : [formatDate(event.at), formatTime(event.at), 'Vitamina D', '-', '-', '']),
    range: events.length > 0
      ? `${formatDate(events[0].at)} - ${formatDate(events[events.length - 1].at)}`
      : 'Sin registros en este periodo',
  }
}

export async function createReportFile(period: ReportPeriod, babyName: string): Promise<File> {
  const from = getPeriodStart(period)
  // La librería de PDF pesa bastante: solo se descarga al pedir un reporte.
  const [feedings, vitamins, { jsPDF }, { default: autoTable }] = await Promise.all([
    fetchAll<Feeding>('feedings', 'id,created_at,amount_ml,milk_type,notes,interval_minutes', from),
    fetchAll<VitaminDLog>('vitamin_d', 'id,created_at,took', from),
    import('jspdf'),
    import('jspdf-autotable'),
  ])
  const report = buildReport(feedings, vitamins)
  const now = new Date()
  const doc = new jsPDF({ compress: true })
  const margin = 14
  const pageHeight = doc.internal.pageSize.getHeight()
  let y = 20

  doc.setProperties({ title: `Reporte de alimentación de ${babyName}` })
  doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(74)
  doc.text(`Reporte de alimentación de ${pdfText(babyName)}`, margin, y)
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(110)
  doc.text(`Periodo: ${PERIOD_LABELS[period]} (${report.range})`, margin, y + 7)
  doc.text(`Generado el ${formatDate(now)} a las ${formatTime(now)}`, margin, y + 12)
  y += 22

  const addTable = (title: string, head: string[] | null, body: string[][], notesColumn?: number) => {
    if (y > pageHeight - 45) {
      doc.addPage()
      y = 20
    }
    doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(74)
    doc.text(title, margin, y)
    autoTable(doc, {
      startY: y + 3,
      margin: { left: margin, right: margin, bottom: 18 },
      head: head ? [head] : undefined,
      body: body.length > 0 ? body : [[{ content: 'Sin registros en este periodo', colSpan: head?.length ?? 1 }]],
      theme: 'striped',
      rowPageBreak: 'avoid',
      styles: { fontSize: 9, cellPadding: 2, textColor: 60 },
      headStyles: { fillColor: [190, 100, 68], textColor: 255 },
      alternateRowStyles: { fillColor: [250, 246, 238] },
      columnStyles: notesColumn === undefined ? {} : { [notesColumn]: { cellWidth: 60 } },

    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12
  }

  addTable('Resumen', null, report.summary)
  addTable('Por tipo de leche', ['Tipo', 'Tomas', 'Volumen', '% del volumen'], report.byType)
  addTable('Día a día', ['Fecha', 'Tomas', 'Total', 'Materna', 'Fórmula', 'Mezcla', 'Vitamina D'], report.byDay)
  addTable('Historial completo', ['Fecha', 'Hora', 'Tipo', 'Cantidad', 'Desde la anterior', 'Notas'], report.history, 5)

  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page)
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(130)
    doc.text(`Página ${page} de ${pages}`, doc.internal.pageSize.getWidth() - margin, pageHeight - 8, { align: 'right' })
  }

  const slug = babyName.normalize('NFD').replace(/[^a-zA-Z0-9]+/g, '').toLowerCase() || 'bebe'
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-')
  const suffix = { weekly: '7-dias', monthly: '30-dias', total: 'completo' }[period]
  return new File([doc.output('blob')], `reporte-${slug}-${suffix}-${day}.pdf`, { type: 'application/pdf' })
}

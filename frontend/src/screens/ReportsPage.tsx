import { useEffect, useState } from 'react'
import { ChartView } from '../components/ChartView'
import { PdfButton } from '../components/PdfButton'
import { useBaby } from '../lib/baby'
import { addDays, dayKey, formatDay } from '../utils/dateHelpers'
import { getRange, illnessesIn, loadReport, PERIODS, type PeriodId, type Report } from '../utils/report'
import { createReportFile } from '../utils/reportGenerator'
import { t } from '../lib/i18n'

export const ReportsPage = () => {
  const { data, babyName, nameOf, version } = useBaby()
  const [period, setPeriod] = useState<PeriodId>('week')
  const [custom, setCustom] = useState(() => ({ from: dayKey(addDays(new Date(), -13)), to: dayKey() }))
  const [report, setReport] = useState<Report | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [history, setHistory] = useState(true)

  const { birth_date: birth, sex } = data.profile
  const range = period === 'custom' ? custom : getRange(period)
  const { from, to } = range
  const valid = to !== '' && from !== '' && (from === null || from <= to)

  useEffect(() => {
    if (!valid) return
    let active = true
    setState('loading')
    loadReport({ from, to }, birth, sex).then(
      result => { if (active) { setReport(result); setState('ready') } },
      error => {
        console.error('Error al preparar el reporte:', error)
        if (active) setState('failed')
      },
    )
    return () => { active = false }
  }, [from, to, valid, version, attempt, birth, sex])

  const shown = valid && state !== 'failed' ? report : null
  const illnesses = shown ? illnessesIn(data, shown.range) : []
  const field = (id: 'from' | 'to', label: string) => (
    <label className="flex-1 min-w-0 text-sm font-medium text-brand-muted">{label}
      <input id={`report-${id}`} type="date" className="field w-full mt-1" max={dayKey()} value={custom[id]} onChange={e => setCustom({ ...custom, [id]: e.target.value })} />
    </label>
  )

  return (
    <div className="space-y-5">
      <div className="flex gap-2" role="group" aria-label={t('Periodo')}>
        {PERIODS.map(({ id, label }) => (
          <button key={id} aria-pressed={period === id} onClick={() => setPeriod(id)} className={`choice flex-1 px-1 text-sm font-bold ${period === id ? 'selected' : ''}`}>{label}</button>
        ))}
      </div>
      {period === 'custom' && <div className="flex gap-3">{field('from', t('Desde'))}{field('to', t('Hasta'))}</div>}
      {!valid && <p role="alert" className="text-sm text-red-700">{t('Elige dos fechas, la primera antes que la segunda.')}</p>}
      {valid && state === 'failed' && (
        <div role="alert" className="card text-center">
          <p>{t('No se pudo cargar el reporte.')}</p>
          <button className="btn-secondary mt-3" onClick={() => setAttempt(a => a + 1)}>{t('Reintentar')}</button>
        </div>
      )}
      {valid && state === 'loading' && !report && <p className="p-6 text-center text-brand-muted">{t('Preparando el reporte...')}</p>}

      {shown && (
        <div className={`space-y-5 ${state === 'loading' ? 'opacity-50' : ''}`} aria-busy={state === 'loading'}>
          <section className="card">
            <h2 className="text-lg font-bold">{t('Resumen')}</h2>
            <p className="text-sm text-brand-muted mb-4">{t('Del {0} al {1}', formatDay(shown.range.from), formatDay(shown.range.to))}</p>
            {shown.tiles.length === 0 && <p className="text-brand-muted">{t('No hay nada apuntado en estas fechas.')}</p>}
            <dl className="grid grid-cols-2 gap-2">
              {shown.tiles.map(tile => (
                <div key={tile.label} className="rounded-xl bg-brand-primary border border-brand-secondary p-3">
                  <dt className="text-xs text-brand-muted">{tile.label}</dt>
                  <dd className="text-xl font-bold">{tile.value}</dd>
                  {tile.change && <dd className="text-xs text-brand-muted">{tile.change}</dd>}
                </div>
              ))}
            </dl>
            {shown.tiles.length > 0 && (
              <p className="text-xs text-brand-muted mt-3">
                {t('Medias de los días con ese dato apuntado, sin contar hoy si hay más días.')}
                {shown.tiles.some(tile => tile.change) && ' '}{shown.tiles.some(tile => tile.change) && t('Debajo, la diferencia con el periodo anterior.')}
              </p>
            )}
          </section>

          <section className="card space-y-4">
            <PdfButton key={`${from}${to}${history}`} create={() => createReportFile({ report: shown, data, babyName, nameOf, history })} />
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" className="size-5 accent-brand-accent" checked={history} onChange={e => setHistory(e.target.checked)} />
              {t('Incluir en el PDF cada registro con su hora')}
            </label>
          </section>

          {shown.highlights.length > 0 && (
            <section className="card">
              <h2 className="text-lg font-bold mb-3">{t('Lo más destacado')}</h2>
              <ul className="space-y-2 text-sm list-disc pl-5">{shown.highlights.map(text => <li key={text}>{text}</li>)}</ul>
            </section>
          )}
          {illnesses.length > 0 && (
            <section className="card">
              <h2 className="text-lg font-bold mb-3">{t('Enfermedades')}</h2>
              <ul className="space-y-1 text-sm">
                {illnesses.map(i => <li key={i.id}><strong>{i.title}</strong> · {formatDay(i.started_on)} - {i.ended_on ? formatDay(i.ended_on) : t('sigue')}</li>)}
              </ul>
            </section>
          )}
          {shown.charts.map(chart => (
            <section key={chart.title} className="card">
              <h2 className="text-lg font-bold">{chart.title}</h2>
              {chart.subtitle && <p className="text-sm text-brand-muted mb-3">{chart.subtitle}</p>}
              <ChartView key={`${shown.range.from}${shown.range.to}`} chart={chart} />
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

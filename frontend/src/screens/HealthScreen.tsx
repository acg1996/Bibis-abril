import { useState } from 'react'
import { ChevronLeft, ChevronRight, HeartPulse, Pencil, Pill, Plus, Syringe } from 'lucide-react'
import { ChartView } from '../components/ChartView'
import { PdfButton } from '../components/PdfButton'
import { PlusCard } from '../components/PlusCard'
import { Timeline } from '../components/Timeline'
import { isMedicationActive, useBaby } from '../lib/baby'
import { toEntries } from '../lib/describe'
import { number, t } from '../lib/i18n'
import type { Illness } from '../types'
import { growthChart, lineChart } from '../utils/charts'
import { dayKey, formatDay, formatWhen } from '../utils/dateHelpers'
import { createIllnessFile } from '../utils/reportGenerator'

const MEASURES = [
  { id: 'weight_kg', label: t('Peso'), unit: 'kg' },
  { id: 'height_cm', label: t('Altura'), unit: 'cm' },
  { id: 'head_cm', label: t('Cabeza'), unit: 'cm' },
] as const

const illnessDates = (i: Illness) => i.ended_on ? `${formatDay(i.started_on)} - ${formatDay(i.ended_on)}` : t('Desde el {0}', formatDay(i.started_on))

const SectionTitle = ({ title, action, onAdd }: { title: string; action: string; onAdd: () => void }) => (
  <div className="flex items-center justify-between mb-3">
    <h2 className="text-lg font-bold">{title}</h2>
    <button className="btn-small btn-quiet flex items-center gap-1" onClick={onAdd}><Plus size={16} /> {action}</button>
  </div>
)

const IllnessDetail = ({ illness, onBack }: { illness: Illness; onBack: () => void }) => {
  const { data, babyName, plus, openForm, quickUpdate, nameOf } = useBaby()
  const events = data.events.filter(e => e.illness_id === illness.id)
  const defaults = { illness_id: illness.id }
  const appointments = data.appointments.filter(a => a.illness_id === illness.id)
  return (
    <div className="p-4 max-w-md mx-auto space-y-5">
      <button className="flex items-center gap-1 min-h-11 pr-4 font-medium" onClick={onBack}><ChevronLeft size={20} /> {t('Salud')}</button>
      <section className="card space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{illness.title}</h1>
            <p className="text-brand-muted">{illnessDates(illness)}</p>
          </div>
          <button className="p-2 text-brand-muted" aria-label={t('Corregir episodio')} onClick={() => openForm({ entity: 'illness', record: { ...illness } })}><Pencil size={20} /></button>
        </div>
        {illness.notes && <p className="whitespace-pre-line">{illness.notes}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-small btn-quiet" onClick={() => openForm({ entity: 'temperature', defaults })}>{t('Temperatura')}</button>
          <button className="btn-small btn-quiet" onClick={() => openForm({ entity: 'symptom', defaults })}>{t('Síntoma')}</button>
          <button className="btn-small btn-quiet" onClick={() => openForm({ entity: 'medication', defaults })}>{t('Nueva medicina')}</button>
          <button className="btn-small btn-quiet" onClick={() => openForm({ entity: 'appointment', defaults })}>{t('Cita')}</button>
        </div>
        {!illness.ended_on && (
          <button className="btn-secondary w-full" onClick={() => {
            if (window.confirm(t('¿Ya está bien? Sus medicinas dejarán de salir en Inicio.'))) {
              void quickUpdate('illnesses', illness.id, { ended_on: dayKey() }, t('¡Bien! Episodio cerrado'))
            }
          }}>{t('Ya está bien')}</button>
        )}
        {plus && <PdfButton label={t('PDF para el pediatra')} create={() => createIllnessFile({ illness, data, babyName, nameOf })} />}
      </section>
      {appointments.length > 0 && (
        <section className="card">
          <h2 className="text-lg font-bold mb-3">{t('Citas')}</h2>
          <ul className="space-y-2">{appointments.map(a => (
            <li key={a.id}><button className="row justify-between" onClick={() => openForm({ entity: 'appointment', record: { ...a } })}>
              <span className="font-bold">{a.title}</span><span className="text-sm">{formatWhen(a.starts_at)}</span>
            </button></li>
          ))}</ul>
        </section>
      )}
      <section className="card">
        <h2 className="text-lg font-bold mb-3">{t('Evolución')}</h2>
        <Timeline showDate entries={toEntries({ feedings: [], vitamins: [], events }, data.medications)} empty={t('Aún no hay nada apuntado.')} />
      </section>
    </div>
  )
}

const Growth = () => {
  const { data, openForm } = useBaby()
  const [measure, setMeasure] = useState<typeof MEASURES[number]['id']>('weight_kg')
  const growth = data.events.filter(e => e.kind === 'growth')
  const { unit, label } = MEASURES.find(m => m.id === measure)!
  const points = growth.flatMap(e => e[measure] === null ? [] : [{ at: e.started_at, value: e[measure] }]).reverse()
  const { birth_date: birth, sex } = data.profile
  const curves = birth && sex ? growthChart(label, unit, measure, points, birth, sex) : null
  const chart = curves ?? lineChart(label, unit, points)
  return (
    <section className="card">
      <SectionTitle title={t('Crecimiento')} action={t('Medidas')} onAdd={() => openForm({ entity: 'growth' })} />
      <div className="flex gap-2 mb-4">
        {MEASURES.map(m => (
          <button key={m.id} aria-pressed={measure === m.id} onClick={() => setMeasure(m.id)} className={`choice flex-1 py-2 text-sm font-bold ${measure === m.id ? 'selected' : ''}`}>{m.label}</button>
        ))}
      </div>
      {chart ? <ChartView key={measure} chart={chart} table={false} /> : <p className="text-brand-muted text-center p-4">{t('Sin datos de {0}.', label.toLowerCase())}</p>}
      {chart && (
        <p className="text-xs text-brand-muted mt-3">
          {curves
            ? (sex === 'f' ? t('Curvas de la OMS para niñas.') : t('Curvas de la OMS para niños.')) + ' ' + t('Es orientativo: importa más cómo evoluciona que un número suelto, y si nació antes de tiempo se mide de otra forma. Coméntalo con su pediatra.')
            : t('Pon en Más > Ficha de emergencia su fecha de nacimiento y si es niña o niño para ver los percentiles.')}
        </p>
      )}
      {growth.length > 0 && (
        <details className="mt-3">
          <summary className="text-sm font-medium cursor-pointer mb-2">{t('Ver todas las medidas')}</summary>
          <Timeline showDate entries={toEntries({ feedings: [], vitamins: [], events: growth }, [])} empty="" />
        </details>
      )}
    </section>
  )
}

export const HealthScreen = () => {
  const { data, openForm, openIllness } = useBaby()
  const [selected, setSelected] = useState<string | null>(null)
  const illness = data.illnesses.find(i => i.id === selected)
  if (illness) return <IllnessDetail illness={illness} onBack={() => setSelected(null)} />

  return (
    <div className="p-4 max-w-md mx-auto space-y-5">
      <h1 className="text-3xl font-bold">{t('Salud')}</h1>
      <PlusCard feature="health" text={t('Con Bibis Plus puedes apuntar enfermedades, medicinas, vacunas y medidas, y ver sus percentiles.')} />
      <section className="card">
        <SectionTitle title={t('Episodios')} action={t('Enfermedad')} onAdd={() => openIllness && !window.confirm(t('Ya hay un episodio abierto ({0}). ¿Abrir otro?', openIllness.title)) ? undefined : openForm({ entity: 'illness' })} />
        {data.illnesses.length === 0 && <p className="text-brand-muted">{t('Aún no hay ningún episodio.')}</p>}
        <ul className="space-y-2">
          {data.illnesses.map(i => (
            <li key={i.id}>
              <button className={`row ${i.ended_on ? '' : 'row-alert'}`} onClick={() => setSelected(i.id)}>
                <HeartPulse size={20} className={i.ended_on ? 'text-brand-muted' : 'text-red-600'} />
                <span className="flex-1"><span className="block font-bold">{i.title}</span><span className="block text-sm text-brand-muted">{illnessDates(i)}</span></span>
                <ChevronRight size={20} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <SectionTitle title={t('Medicinas')} action={t('Medicina')} onAdd={() => openForm({ entity: 'medication' })} />
        {data.medications.length === 0 && <p className="text-brand-muted">{t('Las que añadas saldrán en Inicio con su botón «Dar».')}</p>}
        <ul className="space-y-2">
          {data.medications.toSorted((a, b) => Number(isMedicationActive(b)) - Number(isMedicationActive(a))).map(m => (
            <li key={m.id}>
              <button className="row" onClick={() => openForm({ entity: 'medication', record: { ...m } })}>
                <Pill size={20} className={isMedicationActive(m) ? 'text-green-600' : 'text-brand-muted'} />
                <span className="flex-1">
                  <span className="block font-bold">{m.name}</span>
                  <span className="block text-sm text-brand-muted">
                    {[m.dose, m.interval_hours && t('cada {0} h', number(m.interval_hours)), m.remind && isMedicationActive(m) && t('con aviso'), !isMedicationActive(m) && t('terminada')].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <SectionTitle title={t('Vacunas')} action={t('Vacuna')} onAdd={() => openForm({ entity: 'vaccine' })} />
        {data.vaccines.length === 0 && <p className="text-brand-muted">{t('Copia aquí las de su calendario de vacunación.')}</p>}
        <ul className="space-y-2">
          {data.vaccines.map(v => (
            <li key={v.id}>
              <button className="row" onClick={() => openForm({ entity: 'vaccine', record: { ...v } })}>
                <Syringe size={20} className={v.given_on ? 'text-green-600' : 'text-brand-accent'} />
                <span className="flex-1">
                  <span className="block font-bold">{v.name}</span>
                  <span className="block text-sm text-brand-muted">{v.given_on ? t('Puesta el {0}', formatDay(v.given_on)) : v.due_on ? t('Toca el {0}', formatDay(v.due_on)) : t('Sin fecha')}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <Growth />
    </div>
  )
}

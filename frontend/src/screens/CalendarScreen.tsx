import { useEffect, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, HeartPulse, Plus, Syringe } from 'lucide-react'
import { Timeline } from '../components/Timeline'
import { useBaby } from '../lib/baby'
import { fetchDay, type DayRecords } from '../lib/db'
import { toEntries } from '../lib/describe'
import type { Appointment } from '../types'
import { addDays, dayKey, formatDay, formatTime, formatWhen, parseDay } from '../utils/dateHelpers'

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

/** Un aro, para no confundirlo con los puntos de color. */
const BATH_MARK = 'border-2 border-teal-600'

/** Semanas completas, de lunes a domingo, que cubren el mes. */
const monthDays = (month: Date) => {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = addDays(first, -((first.getDay() + 6) % 7))
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() + ((first.getDay() + 6) % 7)
  return Array.from({ length: Math.ceil(count / 7) * 7 }, (_, i) => addDays(start, i))
}

export const CalendarScreen = () => {
  const { data, openForm, nameOf, version } = useBaby()
  const [month, setMonth] = useState(() => new Date())
  const [selected, setSelected] = useState(() => dayKey())
  const [records, setRecords] = useState<{ day: string; data: DayRecords } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    fetchDay(parseDay(selected)).then(
      result => { if (active) { setRecords({ day: selected, data: result }); setFailed(false) } },
      () => { if (active) setFailed(true) },
    )
    return () => { active = false }
  }, [selected, version])

  const today = dayKey()
  const vaccineDay = (v: { given_on: string | null; due_on: string | null }) => v.given_on ?? v.due_on
  const appointmentDays = new Set(data.appointments.map(a => dayKey(a.starts_at)))
  const vaccineDays = new Set(data.vaccines.map(vaccineDay))
  const milestoneDays = new Set(data.events.filter(e => e.kind === 'milestone').map(e => dayKey(e.started_at)))
  const bathDays = new Set(data.events.filter(e => e.kind === 'bath').map(e => dayKey(e.started_at)))
  const illnessesOn = (key: string) => data.illnesses.filter(i => i.started_on <= key && key <= (i.ended_on ?? today))
  const move = (months: number) => setMonth(m => new Date(m.getFullYear(), m.getMonth() + months, 1))
  const upcoming = data.appointments.filter(a => new Date(a.starts_at) > new Date()).slice(0, 5)
  const shown = records?.day === selected ? records.data : null

  const appointmentRow = (a: Appointment, when: string) => (
    <li key={a.id}>
      <button className="row" onClick={() => openForm({ entity: 'appointment', record: { ...a } })}>
        <CalendarDays size={20} className="text-brand-accent shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block font-bold">{a.title}</span>
          <span className="block text-sm text-brand-muted">{[when, a.place, nameOf(a.parent_id)].filter(Boolean).join(' · ')}</span>
          {a.questions && <span className="block text-sm whitespace-pre-line mt-1">Preguntas:{'\n'}{a.questions}</span>}
          {a.outcome && <span className="block text-sm whitespace-pre-line mt-1">Nos dijeron:{'\n'}{a.outcome}</span>}
        </span>
      </button>
    </li>
  )

  return (
    <div className="p-4 max-w-md mx-auto space-y-5">
      <section className="card p-4">
        <div className="flex items-center justify-between mb-3">
          <button className="p-2" aria-label="Mes anterior" onClick={() => move(-1)}><ChevronLeft /></button>
          <h1 className="text-xl font-bold first-letter:uppercase">{month.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}</h1>
          <button className="p-2" aria-label="Mes siguiente" onClick={() => move(1)}><ChevronRight /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map(d => <span key={d} className="text-xs text-brand-muted" aria-hidden>{d}</span>)}
          {monthDays(month).map(date => {
            const key = dayKey(date)
            const ill = illnessesOn(key).length > 0
            const marks = [
              appointmentDays.has(key) && ['cita', 'bg-brand-accent'],
              vaccineDays.has(key) && ['vacuna', 'bg-sky-600'],
              milestoneDays.has(key) && ['hito', 'bg-amber-500'],
              bathDays.has(key) && ['baño', BATH_MARK],
            ].filter(mark => mark !== false)
            return (
              <button key={key} onClick={() => setSelected(key)} aria-pressed={selected === key}
                aria-label={[formatDay(key), ill && 'mala', ...marks.map(m => m[0])].filter(Boolean).join(', ')}
                className={`h-11 rounded-lg flex flex-col items-center justify-center text-sm ${ill ? 'bg-red-100' : ''}
                  ${selected === key ? 'ring-2 ring-brand-accent font-bold' : ''} ${key === today ? 'font-bold underline' : ''}
                  ${date.getMonth() === month.getMonth() ? '' : 'opacity-40'}`}>
                {date.getDate()}
                <span className="flex gap-0.5 h-1.5">{marks.map(([name, color]) => <span key={name} className={`size-1.5 rounded-full ${color}`} />)}</span>
              </button>
            )
          })}
        </div>
        <p className="flex flex-wrap justify-center gap-x-3 text-xs text-brand-muted mt-3">
          {[['Cita', 'bg-brand-accent'], ['Vacuna', 'bg-sky-600'], ['Hito', 'bg-amber-500'], ['Baño', BATH_MARK], ['Mala', 'bg-red-200']].map(([label, color]) => (
            <span key={label} className="flex items-center gap-1"><span className={`size-2 rounded-full ${color}`} />{label}</span>
          ))}
        </p>
      </section>

      <section className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">{selected === today ? 'Hoy' : formatDay(selected)}</h2>
          <button className="btn-small btn-quiet flex items-center gap-1" onClick={() => openForm({ entity: 'appointment', defaults: { starts_at: `${selected}T10:00` } })}>
            <Plus size={16} /> Cita
          </button>
        </div>
        <ul className="space-y-2 mb-2">
          {illnessesOn(selected).map(i => (
            <li key={i.id} className="row row-alert"><HeartPulse size={20} className="text-red-600" /><span className="font-bold">Mala: {i.title}</span></li>
          ))}
          {data.appointments.filter(a => dayKey(a.starts_at) === selected).map(a => appointmentRow(a, formatTime(a.starts_at)))}
          {data.vaccines.filter(v => vaccineDay(v) === selected).map(v => (
            <li key={v.id}>
              <button className="row" onClick={() => openForm({ entity: 'vaccine', record: { ...v } })}>
                <Syringe size={20} className="text-sky-600" /><span className="font-bold">{v.name}</span>
                <span className="text-sm text-brand-muted">{v.given_on ? 'Puesta' : 'Pendiente'}</span>
              </button>
            </li>
          ))}
        </ul>
        {failed && <p role="alert" className="text-sm text-red-700">No se pudo cargar este día.</p>}
        {selected <= today && shown && <Timeline entries={toEntries(shown, data.medications)} empty="No hay nada más apuntado este día." />}
      </section>

      <section className="card">
        <h2 className="text-lg font-bold mb-3">Próximas citas</h2>
        {upcoming.length > 0
          ? <ul className="space-y-2">{upcoming.map(a => appointmentRow(a, formatWhen(a.starts_at)))}</ul>
          : <p className="text-brand-muted">No hay citas pendientes.</p>}
      </section>
    </div>
  )
}

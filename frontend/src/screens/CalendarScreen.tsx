import { useEffect, useState } from 'react'
import {
  Baby, Bath, Bean, CalendarDays, ChevronLeft, ChevronRight, Droplet, HeartPulse, Milk, Moon, Pill, Plus, Ruler, SlidersHorizontal, Star, Sun, Syringe,
  Thermometer, type LucideIcon,
} from 'lucide-react'
import { Sheet } from '../components/Sheet'
import { Timeline } from '../components/Timeline'
import { useBaby } from '../lib/baby'
import {
  buildCells, DEFAULT_VIEW, MARKS, needsMonth, NUMBERS, readView, saveView, type CalendarView, type MarkId,
} from '../lib/calendarView'
import { fetchDay, fetchMonth, peekMonth, type DayRecords } from '../lib/db'
import { locale, t } from '../lib/i18n'
import { toEntries } from '../lib/describe'
import type { Appointment } from '../types'
import { addDays, dayKey, formatDay, formatTime, formatWhen, parseDay } from '../utils/dateHelpers'

// El 1 de enero de 2024 fue lunes.
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'narrow' }))

const LOOK: Record<Exclude<MarkId, 'illness'>, { icon: LucideIcon; tone: string }> = {
  appointment: { icon: CalendarDays, tone: 'text-brand-accent' },
  vaccine: { icon: Syringe, tone: 'text-sky-600' },
  milestone: { icon: Star, tone: 'text-amber-600' },
  bath: { icon: Bath, tone: 'text-teal-600' },
  poop: { icon: Bean, tone: 'text-amber-600' },
  pee: { icon: Droplet, tone: 'text-sky-600' },
  bottle: { icon: Milk, tone: 'text-brand-accent' },
  breast: { icon: Baby, tone: 'text-brand-accent' },
  sleep: { icon: Moon, tone: 'text-indigo-500' },
  vitamin: { icon: Sun, tone: 'text-green-600' },
  medicine: { icon: Pill, tone: 'text-green-600' },
  temperature: { icon: Thermometer, tone: 'text-red-600' },
  symptom: { icon: HeartPulse, tone: 'text-red-600' },
  growth: { icon: Ruler, tone: 'text-green-600' },
}

const MarkIcon = ({ id, size }: { id: MarkId; size: number }) => {
  if (id === 'illness') return <span className="rounded bg-red-200" style={{ width: size, height: size }} />
  const { icon: Icon, tone } = LOOK[id]
  return <Icon size={size} strokeWidth={2.75} className={`shrink-0 ${tone}`} aria-hidden />
}

/** Semanas completas, de lunes a domingo, que cubren el mes. */
const monthDays = (month: Date) => {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = addDays(first, -((first.getDay() + 6) % 7))
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() + ((first.getDay() + 6) % 7)
  return Array.from({ length: Math.ceil(count / 7) * 7 }, (_, i) => addDays(start, i))
}

const ViewSheet = ({ view, onChange, onClose }: { view: CalendarView; onChange: (view: CalendarView) => void; onClose: () => void }) => (
  <Sheet title={t('Qué se ve en el calendario')} onClose={onClose}>
    <div className="space-y-6">
      <section>
        <h3 className="font-bold mb-1">{t('Marcas en cada día')}</h3>
        <p className="text-sm text-brand-muted mb-3">{t('Toca para ponerlas o quitarlas.')}</p>
        <div className="flex flex-wrap gap-2">
          {MARKS.map(({ id, label }) => {
            const on = view.marks.includes(id)
            return (
              <button key={id} type="button" aria-pressed={on} className={`chip flex items-center gap-1.5 ${on ? 'selected' : ''}`}
                onClick={() => onChange({ ...view, marks: on ? view.marks.filter(other => other !== id) : [...view.marks, id] })}>
                <MarkIcon id={id} size={16} /> {label}
              </button>
            )
          })}
        </div>
      </section>
      <section>
        <h3 className="font-bold mb-1">{t('Número debajo de cada día')}</h3>
        <p className="text-sm text-brand-muted mb-3">{t('El total del día de lo que elijas.')}</p>
        <div className="flex flex-wrap gap-2">
          {NUMBERS.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={view.number === id} className={`chip ${view.number === id ? 'selected' : ''}`}
              onClick={() => onChange({ ...view, number: id })}>{label}</button>
          ))}
        </div>
      </section>
      <div className="space-y-2">
        <button type="button" className="btn-primary w-full" onClick={onClose}>{t('Listo')}</button>
        <button type="button" className="w-full min-h-11 text-brand-muted" onClick={() => onChange(DEFAULT_VIEW)}>{t('Dejarlo como al principio')}</button>
      </div>
    </div>
  </Sheet>
)

export const CalendarScreen = () => {
  const { data, user, plus, openForm, openPlus, nameOf, version } = useBaby()
  const [view, setView] = useState(() => readView(user.user_id))
  const [editing, setEditing] = useState(false)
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

  const days = monthDays(month)
  const firstDay = dayKey(days[0])
  const dayCount = days.length
  const wantsMonth = needsMonth(view)
  const [loaded, setLoaded] = useState<{ from: string; data: DayRecords } | null>(null)
  const [monthFailed, setMonthFailed] = useState(false)
  useEffect(() => {
    if (!wantsMonth) return
    let active = true
    const from = parseDay(firstDay)
    const seen = peekMonth(from)
    if (seen) setLoaded({ from: firstDay, data: seen })
    setMonthFailed(false)
    fetchMonth(from, addDays(from, dayCount)).then(
      result => { if (active) setLoaded({ from: firstDay, data: result }) },
      () => { if (active) setMonthFailed(true) },
    )
    return () => { active = false }
  }, [wantsMonth, firstDay, dayCount, version])

  const changeView = (next: CalendarView) => {
    setView(next)
    saveView(user.user_id, next)
  }

  const today = dayKey()
  const cells = buildCells(days, view, data, wantsMonth && loaded?.from === firstDay ? loaded.data : null)
  const vaccineDay = (v: { given_on: string | null; due_on: string | null }) => v.given_on ?? v.due_on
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
          {a.questions && <span className="block text-sm whitespace-pre-line mt-1">{t('Preguntas:')}{'\n'}{a.questions}</span>}
          {a.outcome && <span className="block text-sm whitespace-pre-line mt-1">{t('Nos dijeron:')}{'\n'}{a.outcome}</span>}
        </span>
      </button>
    </li>
  )

  return (
    <div className="p-4 max-w-md mx-auto space-y-5">
      <section className="card p-4">
        <div className="flex items-center justify-between mb-3">
          <button className="p-2" aria-label={t('Mes anterior')} onClick={() => move(-1)}><ChevronLeft /></button>
          <h1 className="text-xl font-bold first-letter:uppercase">{month.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</h1>
          <button className="p-2" aria-label={t('Mes siguiente')} onClick={() => move(1)}><ChevronRight /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((d, i) => <span key={i} className="text-xs text-brand-muted" aria-hidden>{d}</span>)}
          {days.map(date => {
            const key = dayKey(date)
            const { marks, number, numberLabel } = cells.get(key)!
            const icons = marks.filter(id => id !== 'illness')
            return (
              <button key={key} onClick={() => setSelected(key)} aria-pressed={selected === key}
                aria-label={[formatDay(key), ...marks.map(id => MARKS.find(mark => mark.id === id)!.one), numberLabel].filter(Boolean).join(', ')}
                className={`min-h-12 py-1 rounded-lg flex flex-col items-center text-sm ${marks.includes('illness') ? 'bg-red-100' : ''}
                  ${selected === key ? 'ring-2 ring-brand-accent font-bold' : ''} ${key === today ? 'font-bold' : ''}
                  ${date.getMonth() === month.getMonth() ? '' : 'opacity-40'}`}>
                <span className={key === today ? 'underline' : ''}>{date.getDate()}</span>
                {number && <span className="text-xs leading-4 font-bold text-brand-accent tabular-nums">{number}</span>}
                <span className="flex flex-wrap justify-center gap-px">{icons.map(id => <MarkIcon key={id} id={id} size={12} />)}</span>
              </button>
            )
          })}
        </div>
        {monthFailed && <p role="alert" className="text-sm text-red-700 text-center mt-3">{t('No se pudieron cargar todas las marcas de este mes.')}</p>}
        <p className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-brand-muted mt-3">
          {view.number !== 'none' && (
            <span className="flex items-center gap-1"><b className="text-brand-accent">1</b>{NUMBERS.find(number => number.id === view.number)!.label}</span>
          )}
          {MARKS.filter(mark => view.marks.includes(mark.id)).map(({ id, label }) => (
            <span key={id} className="flex items-center gap-1"><MarkIcon id={id} size={12} />{label}</span>
          ))}
        </p>
        <button className="btn-small btn-quiet flex items-center gap-2 mx-auto mt-3" onClick={() => plus ? setEditing(true) : openPlus('personal')}>
          <SlidersHorizontal size={16} /> {t('Elegir qué se ve')}
        </button>
        {editing && <ViewSheet view={view} onChange={changeView} onClose={() => setEditing(false)} />}
      </section>

      <section className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">{selected === today ? t('Hoy') : formatDay(selected)}</h2>
          <button className="btn-small btn-quiet flex items-center gap-1" onClick={() => openForm({ entity: 'appointment', defaults: { starts_at: `${selected}T10:00` } })}>
            <Plus size={16} /> {t('Cita')}
          </button>
        </div>
        <ul className="space-y-2 mb-2">
          {illnessesOn(selected).map(i => (
            <li key={i.id} className="row row-alert"><HeartPulse size={20} className="text-red-600" /><span className="font-bold">{t('Enfermedad: {0}', i.title)}</span></li>
          ))}
          {data.appointments.filter(a => dayKey(a.starts_at) === selected).map(a => appointmentRow(a, formatTime(a.starts_at)))}
          {data.vaccines.filter(v => vaccineDay(v) === selected).map(v => (
            <li key={v.id}>
              <button className="row" onClick={() => openForm({ entity: 'vaccine', record: { ...v } })}>
                <Syringe size={20} className="text-sky-600" /><span className="font-bold">{v.name}</span>
                <span className="text-sm text-brand-muted">{v.given_on ? t('Puesta') : t('Pendiente')}</span>
              </button>
            </li>
          ))}
        </ul>
        {failed && <p role="alert" className="text-sm text-red-700">{t('No se pudo cargar este día.')}</p>}
        {selected <= today && shown && <Timeline entries={toEntries(shown, data.medications)} empty={t('No hay nada más apuntado este día.')} />}
      </section>

      <section className="card">
        <h2 className="text-lg font-bold mb-3">{t('Próximas citas')}</h2>
        {upcoming.length > 0
          ? <ul className="space-y-2">{upcoming.map(a => appointmentRow(a, formatWhen(a.starts_at)))}</ul>
          : <p className="text-brand-muted">{t('No hay citas pendientes.')}</p>}
      </section>
    </div>
  )
}

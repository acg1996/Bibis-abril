import { useEffect, useState } from 'react'
import {
  Archive, Baby, Bath, Bean, Bell, CalendarDays, ChevronLeft, ChevronRight, Droplet, Droplets, HeartPulse, Milk, Moon, Pill, Star, Sun, Syringe,
} from 'lucide-react'
import { AlarmPicker } from '../components/AlarmPicker'
import { Timeline } from '../components/Timeline'
import { isMedicationActive, useBaby } from '../lib/baby'
import { fetchDay, peekDay, type DayRecords } from '../lib/db'
import { describeFeeding, toEntries } from '../lib/describe'
import { milestoneTime, pendingMilestones } from '../lib/milestones'
import type { Medication } from '../types'
import {
  addDays, dayKey, formatAge, formatDate, formatDay, formatDuration, formatTime, formatWhen, isToday, minutesBetween, minutesWithin, startOfDay,
} from '../utils/dateHelpers'

const NextFeeding = () => {
  const { reminder, parents, user, nameOf, quickUpdate, refresh } = useBaby()
  const [saving, setSaving] = useState(false)
  const { next, due, now } = reminder
  if (!next) return <section className="card"><p className="text-brand-muted">Aún no hay tomas registradas.</p></section>

  const alarms = next.alarms.filter(alarm => !alarm.acknowledged_at)
  const fromOther = alarms.find(alarm => alarm.for_user === user.user_id && alarm.created_by !== user.user_id)
  const last = describeFeeding(next.last)
  const nursing = next.last.milk_type === 'Pecho' && !next.last.ended_at

  const toggle = async (id: string, on: boolean) => {
    setSaving(true)
    await reminder.setAlarm(id, on)
    setSaving(false)
  }

  return (
    <section className={`card ${due ? 'bg-red-50 border-red-200' : ''}`}>
      <p className="text-sm font-medium text-brand-muted">Próxima toma</p>
      <p className="text-6xl font-bold text-brand-text tabular-nums [font-family:var(--font-title)]">{formatTime(new Date(next.time))}</p>
      <p className={`mt-1 font-medium ${due ? 'text-red-700' : 'text-brand-muted'}`}>
        {due ? `Tocaba hace ${formatDuration((now - next.time) / 60000)}` : `En ${formatDuration((next.time - now) / 60000)}`}
      </p>
      <p className="text-sm text-brand-muted mt-2">Última: {last.title} · {last.detail} · {formatWhen(next.last.created_at)}</p>
      {nursing && (
        <button className="btn-primary w-full mt-4" onClick={() => void quickUpdate('feedings', next.feedingId, { ended_at: new Date().toISOString() }, 'Toma de pecho terminada')}>
          Terminar pecho ({formatDuration((now - new Date(next.last.created_at).getTime()) / 60000)})
        </button>
      )}
      {!due && (
        <div className="mt-4">
          <p className="text-sm font-medium text-brand-muted mb-2">Poner alarma a:</p>
          <AlarmPicker parents={parents} selected={alarms.map(a => a.for_user)} onToggle={(id, on) => void toggle(id, on).then(refresh)} disabled={saving} />
          {fromOther && <p className="text-sm text-brand-muted mt-2">{nameOf(fromOther.created_by)} te ha puesto la alarma.</p>}
        </div>
      )}
      {reminder.error && <p role="alert" className="mt-3 text-sm text-red-700">{reminder.error}</p>}
    </section>
  )
}

const QuickActions = () => {
  const { data, openBottle, openForm, quickAdd, quickUpdate } = useBaby()
  const [busy, setBusy] = useState(false)
  const sleeping = data.sleeping
  const tap = (action: () => Promise<void>) => async () => {
    if (busy) return
    setBusy(true)
    await action()
    setBusy(false)
  }
  const diaper = (detail: string) => tap(() => quickAdd('events', { kind: 'diaper', detail }, `Pañal apuntado: ${detail.toLowerCase()}`))
  const sleep = tap(() => sleeping
    ? quickUpdate('events', sleeping.id, { ended_at: new Date().toISOString() }, 'Se ha despertado')
    : quickAdd('events', { kind: 'sleep' }, 'Se ha dormido'))

  const actions = [
    { label: 'Biberón', icon: Milk, tone: 'text-brand-accent', onClick: openBottle },
    { label: 'Pecho', icon: Baby, tone: 'text-brand-accent', onClick: () => openForm({ entity: 'breast' }) },
    { label: sleeping ? 'Se despierta' : 'Se duerme', icon: sleeping ? Sun : Moon, tone: 'text-indigo-500', onClick: () => void sleep(), on: Boolean(sleeping) },
    { label: 'Pis', icon: Droplet, tone: 'text-sky-600', onClick: () => void diaper('Pis')() },
    { label: 'Caca', icon: Bean, tone: 'text-amber-600', onClick: () => void diaper('Caca')() },
    { label: 'Pis y caca', icon: Droplets, tone: 'text-green-600', onClick: () => void diaper('Pis y caca')() },
  ]
  return (
    <section aria-label="Apuntar rápido" className="grid grid-cols-3 gap-2">
      {actions.map(({ label, icon: Icon, tone, onClick, on }) => (
        <button key={label} disabled={busy} onClick={onClick} className={`choice flex flex-col items-center gap-1 text-sm font-bold ${on ? 'selected' : 'bg-brand-surface'}`}>
          <Icon size={26} className={on ? '' : tone} /> {label}
        </button>
      ))}
    </section>
  )
}

const MedicineRow = ({ medication }: { medication: Medication }) => {
  const { data, giveMedicine, nameOf, reminder } = useBaby()
  const [busy, setBusy] = useState(false)
  const last = data.events.find(e => e.medication_id === medication.id)
  const nextAt = last && medication.interval_hours
    ? new Date(last.started_at).getTime() + medication.interval_hours * 3600000
    : null
  const early = nextAt !== null && nextAt > reminder.now
  const give = async () => {
    if (busy) return
    setBusy(true)
    await giveMedicine(medication)
    setBusy(false)
  }
  return (
    <li className="row">
      <Pill size={20} className="text-green-600 shrink-0" />
      <span className="flex-1 min-w-0">
        <span className="block font-bold">{medication.name}{medication.dose && <span className="font-normal"> · {medication.dose}</span>}</span>
        <span className="block text-sm text-brand-muted">
          {last ? `Última ${[formatWhen(last.started_at), nameOf(last.logged_by)].filter(Boolean).join(' · ')}` : 'Aún no se ha dado'}
        </span>
        {nextAt !== null && (
          <span className={`block text-sm font-medium ${early ? 'text-brand-muted' : 'text-green-700'}`}>
            {early ? `Siguiente a partir de ${formatWhen(new Date(nextAt))}` : 'Ya han pasado las horas indicadas'}
          </span>
        )}
      </span>
      <button className={early ? 'btn-small btn-quiet' : 'btn-small'} disabled={busy} onClick={() => void give()} aria-label={`Dar ${medication.name}`}>Dar</button>
    </li>
  )
}

const BathRow = () => {
  const { data, quickAdd, nameOf } = useBaby()
  const [busy, setBusy] = useState(false)
  const last = data.events.find(e => e.kind === 'bath')
  const days = last && Math.round((startOfDay().getTime() - startOfDay(last.started_at).getTime()) / 86400000)
  const add = async () => {
    if (busy) return
    setBusy(true)
    await quickAdd('events', { kind: 'bath' }, 'Baño apuntado')
    setBusy(false)
  }
  return (
    <li className="row">
      <Bath size={20} className="text-teal-600 shrink-0" />
      <span className="flex-1">
        <span className="block font-bold">Baño</span>
        <span className={`block text-sm ${days === 0 ? 'text-green-700' : 'text-brand-muted'}`}>
          {!last ? 'Aún no hay ninguno apuntado'
            : days === 0 ? `Bañada a las ${[formatTime(last.started_at), nameOf(last.logged_by)].filter(Boolean).join(' · ')}`
            : `El último, ${days === 1 ? 'ayer' : `hace ${days} días`}`}
        </span>
      </span>
      {days !== 0 && <button className="btn-small" disabled={busy} onClick={() => void add()} aria-label="Apuntar baño">Apuntar</button>}
    </li>
  )
}

const BACKUP_DAYS = 30

const Today = ({ vitamin, onOpenSettings }: { vitamin: { at: string; by: string | null } | null; onOpenSettings: () => void }) => {
  const { offline, data, openForm, quickAdd, nameOf } = useBaby()
  const [busy, setBusy] = useState(false)
  const soon = addDays(new Date(), 2)
  const appointments = data.appointments.filter(a => startOfDay(a.starts_at) >= startOfDay() && new Date(a.starts_at) < soon)
  const weekAhead = dayKey(addDays(new Date(), 7))
  const vaccines = data.vaccines.filter(v => !v.given_on && v.due_on && v.due_on <= weekAhead)

  const lastBackup = data.settings?.last_backup_at // sin definir = la base de datos aún no lo guarda
  const backupDue = lastBackup !== undefined && (!lastBackup || new Date(lastBackup) < addDays(new Date(), -BACKUP_DAYS))

  const special = pendingMilestones(data.events, data.profile?.birth_date).flatMap(group => group.ideas).filter(idea => idea.day === dayKey())

  const giveVitamin = async () => {
    if (busy) return
    setBusy(true)
    // Por si la acaba de apuntar el otro padre.
    const already = await fetchDay(new Date()).then(day => day.vitamins.length > 0, () => false)
    const question = already ? 'La vitamina D de hoy ya está apuntada. ¿Apuntar otra?'
      : offline ? 'Sin conexión no se puede saber si ya se la han dado hoy. Preguntad antes. ¿Apuntarla?' : ''
    if (!question || window.confirm(question)) {
      await quickAdd('vitamin_d', { took: true }, 'Vitamina D apuntada')
    }
    setBusy(false)
  }

  return (
    <section className="card">
      <h2 className="text-lg font-bold mb-3">Para hoy</h2>
      <ul className="space-y-2">
        {special.map(idea => (
          <li key={idea.name}>
            <button className="row" onClick={() => openForm({ entity: 'milestone', defaults: { detail: idea.name, started_at: milestoneTime(idea) } })}>
              <Star size={20} className="text-amber-600 shrink-0" />
              <span className="flex-1">
                <span className="block font-bold">{idea.name}</span>
                <span className="block text-sm text-brand-muted">¡Es hoy! Guárdalo con una foto</span>
              </span>
              <ChevronRight size={20} />
            </button>
          </li>
        ))}
        <li className="row">
          <Sun size={20} className="text-green-600 shrink-0" />
          <span className="flex-1">
            <span className="block font-bold">Vitamina D</span>
            <span className={`block text-sm ${vitamin ? 'text-green-700' : 'text-brand-muted'}`}>
              {vitamin ? `Tomada a las ${[formatTime(vitamin.at), nameOf(vitamin.by)].filter(Boolean).join(' · ')}` : 'Pendiente, sobre las 18:00'}
            </span>
          </span>
          {!vitamin && <button className="btn-small" disabled={busy} onClick={() => void giveVitamin()} aria-label="Dar vitamina D">Dar</button>}
        </li>
        <BathRow />
        {data.medications.filter(isMedicationActive).map(m => <MedicineRow key={m.id} medication={m} />)}
        {appointments.map(a => (
          <li key={a.id}>
            <button className="row" onClick={() => openForm({ entity: 'appointment', record: { ...a } })}>
              <CalendarDays size={20} className="text-brand-accent shrink-0" />
              <span className="flex-1">
                <span className="block font-bold">{a.title}</span>
                <span className="block text-sm text-brand-muted">{[formatWhen(a.starts_at), a.place, nameOf(a.parent_id)].filter(Boolean).join(' · ')}</span>
              </span>
            </button>
          </li>
        ))}
        {backupDue && (
          <li>
            <button className="row" onClick={onOpenSettings}>
              <Archive size={20} className="text-brand-accent shrink-0" />
              <span className="flex-1">
                <span className="block font-bold">Hacer una copia de seguridad</span>
                <span className="block text-sm text-brand-muted">{lastBackup ? `La última es del ${formatDate(lastBackup)}` : 'Aún no hay ninguna'}</span>
              </span>
              <ChevronRight size={20} />
            </button>
          </li>
        )}
        {vaccines.map(v => (
          <li key={v.id}>
            <button className="row" onClick={() => openForm({ entity: 'vaccine', record: { ...v } })}>
              <Syringe size={20} className="text-brand-accent shrink-0" />
              <span className="flex-1">
                <span className="block font-bold">Vacuna: {v.name}</span>
                <span className="block text-sm text-brand-muted">{v.due_on! < dayKey() ? 'Tocaba el' : 'Toca el'} {formatDay(v.due_on!)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export const HomeScreen = ({ onOpenHealth, onOpenSettings }: { onOpenHealth: () => void; onOpenSettings: () => void }) => {
  const { data, babyName, push, version, openIllness, reminder } = useBaby()
  const [day, setDay] = useState(() => dayKey())
  const [today, setToday] = useState(() => dayKey())
  const [records, setRecords] = useState<{ day: string; data: DayRecords } | null>(null)
  const [todayRecords, setTodayRecords] = useState<DayRecords | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      const current = dayKey()
      // Si la app sigue abierta al cambiar de día, pasa al nuevo.
      if (current !== today) {
        setToday(current)
        if (day === today) { setDay(current); return }
      }
      try {
        const selected = startOfDay(`${day}T00:00`)
        // Mientras carga, lo último que se vio.
        const saved = peekDay(selected)
        if (saved) setRecords(previous => previous?.day === day ? previous : { day, data: saved })
        const [shown, now] = await Promise.all([fetchDay(selected), day === current ? null : fetchDay(new Date())])
        if (!active) return
        setRecords({ day, data: shown })
        setTodayRecords(now ?? shown)
        setFailed(false)
      } catch (error) {
        console.error('Error al cargar el día:', error)
        if (active) setFailed(true)
      }
    }
    void load()
    return () => { active = false }
  }, [day, today, version])

  const start = startOfDay(`${day}T00:00`)
  const shown = records?.day === day ? records.data : null
  const vitamin = todayRecords?.vitamins.toSorted((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const lastTemperature = openIllness && data.events.find(e => e.kind === 'temperature' && e.illness_id === openIllness.id)

  const totals = shown && [
    { label: 'Biberón', value: `${shown.feedings.reduce((sum, f) => sum + f.amount_ml, 0)} ml` },
    { label: 'Tomas', value: String(shown.feedings.length) },
    { label: 'Pañales', value: String(shown.events.filter(e => e.kind === 'diaper').length) },
    { label: 'Sueño', value: formatDuration(shown.events.filter(e => e.kind === 'sleep')
      .reduce((sum, e) => sum + minutesWithin(e.started_at, e.ended_at, start, addDays(start, 1), new Date(reminder.now)), 0)).replace(' h 00 min', ' h').replace(/( h \d\d) min/, '$1') },
  ]

  return (
    <div className="p-4 max-w-md mx-auto space-y-5">
      <header className="flex justify-between items-center">
        <div>
          <h1 className="text-4xl font-bold text-brand-text">{babyName}</h1>
          {data.profile?.birth_date && <p className="text-brand-muted">{formatAge(data.profile.birth_date)}</p>}
        </div>
        {push.status !== 'on' && <button onClick={() => void push.enable()} title="Activar avisos" aria-label="Activar avisos"
          className="p-3 rounded-full bg-brand-soft text-brand-soft-text">
          <Bell size={20} />
        </button>}
      </header>
      {(push.message || push.status === 'off') && (
        <p className="text-sm text-brand-muted" role="status">{push.message || 'Pulsa la campana para recibir avisos aunque Bibis esté cerrada.'}</p>
      )}

      {openIllness && (
        <button className="row row-alert" onClick={onOpenHealth}>
          <HeartPulse className="text-red-600 shrink-0" />
          <span className="flex-1">
            <span className="block font-bold">Está mala: {openIllness.title}</span>
            <span className="block text-sm">
              Desde el {formatDay(openIllness.started_on)}
              {lastTemperature && ` · ${String(lastTemperature.temperature).replace('.', ',')} °C ${formatWhen(lastTemperature.started_at)}`}
            </span>
          </span>
          <ChevronRight size={20} />
        </button>
      )}

      <NextFeeding />
      <QuickActions />
      {data.sleeping && (
        <p className="text-center text-sm font-medium text-indigo-600">
          Durmiendo desde {formatWhen(data.sleeping.started_at)} ({formatDuration(minutesBetween(data.sleeping.started_at, new Date(reminder.now)))})
        </p>
      )}
      <Today vitamin={vitamin ? { at: vitamin.created_at, by: vitamin.logged_by } : null} onOpenSettings={onOpenSettings} />

      <section className="card">
        <div className="flex items-center justify-between mb-4">
          <button className="p-2" aria-label="Día anterior" onClick={() => setDay(dayKey(addDays(start, -1)))}><ChevronLeft /></button>
          <h2 className="text-lg font-bold">{isToday(start) ? 'Hoy' : formatDate(start)}</h2>
          <button className="p-2 disabled:invisible" aria-label="Día siguiente" disabled={isToday(start)} onClick={() => setDay(dayKey(addDays(start, 1)))}><ChevronRight /></button>
        </div>
        {failed && <p role="alert" className="text-sm text-red-700 mb-3">No se pudo cargar este día.</p>}
        {totals && (
          <dl className="grid grid-cols-4 gap-2 text-center mb-4">
            {totals.map(({ label, value }) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="text-xs text-brand-muted">{label}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {shown
          ? <Timeline entries={toEntries(shown, data.medications)} empty="No hay nada apuntado este día." />
          : !failed && <p className="p-6 text-center text-brand-muted">Cargando...</p>}
      </section>
    </div>
  )
}

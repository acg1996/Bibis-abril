import { useState } from 'react'
import {
  AlarmClock, Archive, Baby, Bath, Bean, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Droplet, Droplets, HeartPulse, Milk, Moon, Pill, Ruler,
  ShoppingCart, Star, Sun, Syringe, Thermometer, type LucideIcon,
} from 'lucide-react'
import { isMedicationActive, useBaby } from '../lib/baby'
import { fetchDay, type DayRecords } from '../lib/db'
import { describeFeeding, toEntries } from '../lib/describe'
import type { EntityId } from '../lib/entities'
import { QUICK_ACTIONS, type HomeLayout, type QuickId, type WidgetId } from '../lib/homeLayout'
import { clockLink, usesClock } from '../lib/iphoneClock'
import { number as decimal, plural, t } from '../lib/i18n'
import { milestoneName, milestoneTime, pendingMilestones } from '../lib/milestones'
import { usePhotoUrl } from '../lib/photos'
import type { PageId } from '../screens/MoreScreen'
import { DIAPER_LABELS, type EventKind, type Medication, type VitaminDLog } from '../types'
import {
  addDays, dayKey, formatDate, formatDay, formatDuration, formatTime, formatWhen, isToday, minutesBetween, minutesWithin, startOfDay,
} from '../utils/dateHelpers'
import { AlarmPicker } from './AlarmPicker'
import { Timeline } from './Timeline'

const QUICK_LOOK: Record<QuickId, { icon: LucideIcon; tone: string }> = {
  bottle: { icon: Milk, tone: 'text-brand-accent' },
  breast: { icon: Baby, tone: 'text-brand-accent' },
  sleep: { icon: Moon, tone: 'text-indigo-500' },
  pee: { icon: Droplet, tone: 'text-sky-600' },
  poop: { icon: Bean, tone: 'text-amber-600' },
  both: { icon: Droplets, tone: 'text-green-600' },
  bath: { icon: Bath, tone: 'text-teal-600' },
  vitamin: { icon: Sun, tone: 'text-green-600' },
  medicine: { icon: Pill, tone: 'text-green-600' },
  temperature: { icon: Thermometer, tone: 'text-red-600' },
  symptom: { icon: HeartPulse, tone: 'text-red-600' },
  growth: { icon: Ruler, tone: 'text-green-600' },
  appointment: { icon: CalendarPlus, tone: 'text-brand-accent' },
  milestone: { icon: Star, tone: 'text-amber-600' },
}

export const QuickIcon = ({ id }: { id: QuickId }) => {
  const { icon: Icon, tone } = QUICK_LOOK[id]
  return <Icon size={20} className={`shrink-0 ${tone}`} />
}

const daysSince = (date: string) => Math.round((startOfDay().getTime() - startOfDay(date).getTime()) / 86400000)

const NextFeeding = () => {
  const { reminder, parents, user, plus, nameOf, quickUpdate, refresh, openPlus } = useBaby()
  const [saving, setSaving] = useState(false)
  const { next, due, now } = reminder
  if (!next) return <section className="card"><p className="text-brand-muted">{t('Aún no hay tomas registradas.')}</p></section>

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
      <p className="text-sm font-medium text-brand-muted">{t('Próxima toma')}</p>
      <p className="text-6xl font-bold text-brand-text tabular-nums [font-family:var(--font-title)]">{formatTime(new Date(next.time))}</p>
      <p className={`mt-1 font-medium ${due ? 'text-red-700' : 'text-brand-muted'}`}>
        {due ? t('Tocaba hace {0}', formatDuration((now - next.time) / 60000)) : t('En {0}', formatDuration((next.time - now) / 60000))}
      </p>
      <p className="text-sm text-brand-muted mt-2">{t('Última: {0} · {1} · {2}', last.title, last.detail, formatWhen(next.last.created_at))}</p>
      {nursing && (
        <button className="btn-primary w-full mt-4" onClick={() => void quickUpdate('feedings', next.feedingId, { ended_at: new Date().toISOString() }, t('Toma de pecho terminada'))}>
          {t('Terminar pecho ({0})', formatDuration((now - new Date(next.last.created_at).getTime()) / 60000))}
        </button>
      )}
      {!due && (
        <div className="mt-4">
          <p className="text-sm font-medium text-brand-muted mb-2">{t('Poner alarma a:')}</p>
          <AlarmPicker parents={parents} selected={alarms.map(a => a.for_user)} onToggle={(id, on) => { if (on && !plus) openPlus('alarm'); else void toggle(id, on).then(refresh) }} disabled={saving} />
          {fromOther && <p className="text-sm text-brand-muted mt-2">{t('{0} te ha puesto la alarma.', nameOf(fromOther.created_by))}</p>}
          {usesClock() && alarms.some(alarm => alarm.for_user === user.user_id) && (
            <a className="btn-secondary w-full mt-3 flex items-center justify-center gap-2" href={clockLink(new Date(next.time))}>
              <AlarmClock size={18} /> {t('Ponerla en el Reloj a las {0}', formatTime(new Date(next.time)))}
            </a>
          )}
        </div>
      )}
      {reminder.error && <p role="alert" className="mt-3 text-sm text-red-700">{reminder.error}</p>}
    </section>
  )
}

/** La vitamina D de hoy: evita darla dos veces. */
const useGiveVitamin = () => {
  const { offline, quickAdd } = useBaby()
  return async () => {
    // Por si la acaba de apuntar el otro padre.
    const already = await fetchDay(new Date()).then(day => day.vitamins.length > 0, () => false)
    const question = already ? t('La vitamina D de hoy ya está apuntada. ¿Apuntar otra?')
      : offline ? t('Sin conexión no se puede saber si ya se la han dado hoy. Preguntad antes. ¿Apuntarla?') : ''
    if (!question || window.confirm(question)) await quickAdd('vitamin_d', { took: true }, t('Vitamina D apuntada'))
  }
}

const QuickActions = ({ quick }: { quick: QuickId[] }) => {
  const { data, reminder, openBottle, openForm, quickAdd, quickUpdate } = useBaby()
  const giveVitamin = useGiveVitamin()
  const [busy, setBusy] = useState(false)
  const sleeping = data.sleeping
  const tap = (action: () => Promise<void>) => async () => {
    if (busy) return
    setBusy(true)
    await action()
    setBusy(false)
  }
  const diaper = (detail: string) => tap(() => quickAdd('events', { kind: 'diaper', detail }, t('Pañal apuntado: {0}', DIAPER_LABELS[detail].toLowerCase())))
  const sleep = tap(() => sleeping
    ? quickUpdate('events', sleeping.id, { ended_at: new Date().toISOString() }, t('Se ha despertado'))
    : quickAdd('events', { kind: 'sleep' }, t('Se ha dormido')))
  const form = (entity: EntityId) => () => openForm({ entity })

  const actions: Record<QuickId, () => void> = {
    bottle: openBottle,
    breast: form('breast'),
    sleep: () => void sleep(),
    pee: () => void diaper('Pis')(),
    poop: () => void diaper('Caca')(),
    both: () => void diaper('Pis y caca')(),
    bath: () => void tap(() => quickAdd('events', { kind: 'bath' }, t('Baño apuntado')))(),
    vitamin: () => void tap(giveVitamin)(),
    // Sin medicinas dadas de alta, primero hay que crear una.
    medicine: form(data.medications.length ? 'medicine' : 'medication'),
    temperature: form('temperature'),
    symptom: form('symptom'),
    growth: form('growth'),
    appointment: form('appointment'),
    milestone: form('milestone'),
  }
  const columns = quick.length === 1 ? 'grid-cols-1' : quick.length === 2 || quick.length === 4 ? 'grid-cols-2' : 'grid-cols-3'
  return (
    <section aria-label={t('Apuntar rápido')}>
      <div className={`grid ${columns} gap-2`}>
        {quick.map(id => {
          const on = id === 'sleep' && Boolean(sleeping)
          const { icon, tone } = QUICK_LOOK[id]
          const Icon = on ? Sun : icon
          const label = id === 'sleep' ? (on ? t('Se despierta') : t('Se duerme')) : QUICK_ACTIONS.find(action => action.id === id)!.label
          return (
            <button key={id} disabled={busy} onClick={actions[id]} className={`choice flex flex-col items-center gap-1 text-sm font-bold ${on ? 'selected' : 'bg-brand-surface'}`}>
              <Icon size={26} className={on ? '' : tone} /> {label}
            </button>
          )
        })}
      </div>
      {sleeping && quick.includes('sleep') && (
        <p className="mt-3 text-center text-sm font-medium text-indigo-600">
          {t('Durmiendo desde {0} ({1})', formatWhen(sleeping.started_at), formatDuration(minutesBetween(sleeping.started_at, new Date(reminder.now))))}
        </p>
      )}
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
          {last ? t('Última {0}', [formatWhen(last.started_at), nameOf(last.logged_by)].filter(Boolean).join(' · ')) : t('Aún no se ha dado')}
        </span>
        {nextAt !== null && (
          <span className={`block text-sm font-medium ${early ? 'text-brand-muted' : 'text-green-700'}`}>
            {early ? t('Siguiente a partir de {0}', formatWhen(new Date(nextAt))) : t('Ya han pasado las horas indicadas')}
          </span>
        )}
      </span>
      <button className={early ? 'btn-small btn-quiet' : 'btn-small'} disabled={busy} onClick={() => void give()} aria-label={t('Dar {0}', medication.name)}>{t('Dar')}</button>
    </li>
  )
}

const BathRow = () => {
  const { data, quickAdd, nameOf } = useBaby()
  const [busy, setBusy] = useState(false)
  const last = data.events.find(e => e.kind === 'bath')
  const days = last && daysSince(last.started_at)
  const add = async () => {
    if (busy) return
    setBusy(true)
    await quickAdd('events', { kind: 'bath' }, t('Baño apuntado'))
    setBusy(false)
  }
  return (
    <li className="row">
      <Bath size={20} className="text-teal-600 shrink-0" />
      <span className="flex-1">
        <span className="block font-bold">{t('Baño')}</span>
        <span className={`block text-sm ${days === 0 ? 'text-green-700' : 'text-brand-muted'}`}>
          {!last ? t('Aún no hay ninguno apuntado')
            : days === 0 ? t('Baño a las {0}', [formatTime(last.started_at), nameOf(last.logged_by)].filter(Boolean).join(' · '))
            : days === 1 ? t('El último, ayer') : t('El último, hace {0} días', days)}
        </span>
      </span>
      {days !== 0 && <button className="btn-small" disabled={busy} onClick={() => void add()} aria-label={t('Apuntar baño')}>{t('Apuntar')}</button>}
    </li>
  )
}

const BACKUP_DAYS = 30

const Today = ({ vitamin, shown, onOpenPage }: { vitamin: VitaminDLog | undefined; shown: WidgetId[]; onOpenPage: (page: PageId) => void }) => {
  const { data, plus, openForm, nameOf } = useBaby()
  const give = useGiveVitamin()
  const [busy, setBusy] = useState(false)
  const soon = addDays(new Date(), 2)
  const appointments = data.appointments.filter(a => startOfDay(a.starts_at) >= startOfDay() && new Date(a.starts_at) < soon)
  const weekAhead = dayKey(addDays(new Date(), 7))
  const vaccines = data.vaccines.filter(v => !v.given_on && v.due_on && v.due_on <= weekAhead)

  const lastBackup = data.settings.last_backup_at
  // A quien acaba de empezar no se le pide todavía.
  const backupDue = lastBackup ? new Date(lastBackup) < addDays(new Date(), -BACKUP_DAYS) : daysSince(data.settings.created_at) >= BACKUP_DAYS

  const special = !plus ? [] : pendingMilestones(data.events, data.profile.birth_date).flatMap(group => group.ideas).filter(idea => idea.day === dayKey())

  const giveVitamin = async () => {
    if (busy) return
    setBusy(true)
    await give()
    setBusy(false)
  }

  return (
    <section className="card">
      <h2 className="text-lg font-bold mb-3">{t('Para hoy')}</h2>
      <ul className="space-y-2 peer">
        {special.map(idea => (
          <li key={idea.name}>
            <button className="row" onClick={() => openForm({ entity: 'milestone', defaults: { detail: idea.name, started_at: milestoneTime(idea) } })}>
              <Star size={20} className="text-amber-600 shrink-0" />
              <span className="flex-1">
                <span className="block font-bold">{milestoneName(idea.name)}</span>
                <span className="block text-sm text-brand-muted">{t('¡Es hoy! Guárdalo con una foto')}</span>
              </span>
              <ChevronRight size={20} />
            </button>
          </li>
        ))}
        {/* Lo que tiene su propio widget no se repite aquí. */}
        {!shown.includes('vitamin') && (
          <li className="row">
            <Sun size={20} className="text-green-600 shrink-0" />
            <span className="flex-1">
              <span className="block font-bold">{t('Vitamina D')}</span>
              <span className={`block text-sm ${vitamin ? 'text-green-700' : 'text-brand-muted'}`}>
                {vitamin ? t('Tomada a las {0}', [formatTime(vitamin.created_at), nameOf(vitamin.logged_by)].filter(Boolean).join(' · ')) : t('Pendiente')}
              </span>
            </span>
            {!vitamin && <button className="btn-small" disabled={busy} onClick={() => void giveVitamin()} aria-label={t('Dar vitamina D')}>{t('Dar')}</button>}
          </li>
        )}
        {!shown.includes('bath') && <BathRow />}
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
            <button className="row" onClick={() => onOpenPage('settings')}>
              <Archive size={20} className="text-brand-accent shrink-0" />
              <span className="flex-1">
                <span className="block font-bold">{t('Hacer una copia de seguridad')}</span>
                <span className="block text-sm text-brand-muted">{lastBackup ? t('La última es del {0}', formatDate(lastBackup)) : t('Aún no hay ninguna')}</span>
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
                <span className="block font-bold">{t('Vacuna: {0}', v.name)}</span>
                <span className="block text-sm text-brand-muted">{v.due_on! < dayKey() ? t('Tocaba el {0}', formatDay(v.due_on!)) : t('Toca el {0}', formatDay(v.due_on!))}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="hidden peer-empty:block text-brand-muted">{t('Nada pendiente.')}</p>
    </section>
  )
}

const DayList = ({ day, onDay, shown, failed }: { day: string; onDay: (day: string) => void; shown: DayRecords | null; failed: boolean }) => {
  const { data, reminder } = useBaby()
  const start = startOfDay(`${day}T00:00`)
  const totals = shown && [
    { label: t('Biberón'), value: `${shown.feedings.reduce((sum, f) => sum + f.amount_ml, 0)} ml` },
    { label: t('Tomas'), value: String(shown.feedings.length) },
    { label: t('Pañales'), value: String(shown.events.filter(e => e.kind === 'diaper').length) },
    { label: t('Sueño'), value: sleepTotal(shown, start, reminder.now) },
  ]

  return (
    <section className="card">
      <div className="flex items-center justify-between mb-4">
        <button className="p-2" aria-label={t('Día anterior')} onClick={() => onDay(dayKey(addDays(start, -1)))}><ChevronLeft /></button>
        <h2 className="text-lg font-bold">{isToday(start) ? t('Hoy') : formatDate(start)}</h2>
        <button className="p-2 disabled:invisible" aria-label={t('Día siguiente')} disabled={isToday(start)} onClick={() => onDay(dayKey(addDays(start, 1)))}><ChevronRight /></button>
      </div>
      {failed && <p role="alert" className="text-sm text-red-700 mb-3">{t('No se pudo cargar este día.')}</p>}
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
        ? <Timeline entries={toEntries(shown, data.medications)} empty={t('No hay nada apuntado este día.')} />
        : !failed && <p className="p-6 text-center text-brand-muted">{t('Cargando...')}</p>}
    </section>
  )
}

/** Widget pequeño: un dato y, al tocarlo, su formulario o su apartado. */
const Small = ({ label, icon: Icon, tone, value, detail, onClick, disabled }: {
  label: string; icon: LucideIcon; tone: string; value: string; detail?: string; onClick: () => void; disabled?: boolean
}) => (
  <button className="card p-4 w-full h-full flex flex-col text-left transition-transform active:scale-95" onClick={onClick} disabled={disabled}>
    <span className="flex items-center gap-2 text-sm font-medium text-brand-muted"><Icon size={18} className={`shrink-0 ${tone}`} /> {label}</span>
    <span className="block mt-2 max-w-full text-xl leading-tight font-bold break-words [font-family:var(--font-title)]">{value}</span>
    {detail && <span className="block mt-1 max-w-full text-sm text-brand-muted break-words first-letter:uppercase">{detail}</span>}
  </button>
)

const VitaminWidget = ({ vitamin }: { vitamin: VitaminDLog | undefined }) => {
  const { nameOf, openForm } = useBaby()
  const give = useGiveVitamin()
  const [busy, setBusy] = useState(false)
  const tap = async () => {
    if (busy) return
    setBusy(true)
    await give()
    setBusy(false)
  }
  return vitamin
    ? <Small label={t('Vitamina D')} icon={Sun} tone="text-green-600" value={t('Tomada')} detail={[formatTime(vitamin.created_at), nameOf(vitamin.logged_by)].filter(Boolean).join(' · ')}
        onClick={() => openForm({ entity: 'vitamin', record: { ...vitamin } })} />
    : <Small label={t('Vitamina D')} icon={Sun} tone="text-green-600" value={t('Pendiente')} detail={t('Toca para apuntarla')} disabled={busy} onClick={() => void tap()} />
}

const PhotoWidget = ({ onOpenPage }: { onOpenPage: (page: PageId) => void }) => {
  const { data } = useBaby()
  const event = data.events.find(e => e.kind === 'milestone' && e.photo_path)
  const url = usePhotoUrl(event?.photo_path ?? null)
  if (!event || !url) {
    return <Small label={t('Hitos')} icon={Star} tone="text-amber-600" value={event ? milestoneName(event.detail) : t('Sin fotos')} detail={event ? formatDate(event.started_at) : t('Añade un hito con foto')}
      onClick={() => onOpenPage('milestones')} />
  }
  return (
    <button className="card p-0 relative block w-full h-full min-h-44 overflow-hidden text-left" onClick={() => onOpenPage('milestones')}>
      <img src={url} alt="" className="absolute inset-0 size-full object-cover" />
      <span className="absolute inset-x-0 bottom-0 p-3 pt-10 text-white bg-linear-to-t from-black/75 to-transparent">
        <span className="block font-bold leading-tight">{milestoneName(event.detail)}</span>
        <span className="block text-sm">{formatDate(event.started_at)}</span>
      </span>
    </button>
  )
}

/** "1 h 20" en vez de "1 h 20 min", para que quepa en poco sitio. */
const shortDuration = (minutes: number) => formatDuration(minutes).replace(' h 00 min', ' h').replace(/( h \d\d) min/, '$1')

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const sleepTotal = (records: DayRecords, start: Date, now: number) =>
  shortDuration(records.events.filter(e => e.kind === 'sleep')
    .reduce((sum, e) => sum + minutesWithin(e.started_at, e.ended_at, start, addDays(start, 1), new Date(now)), 0))

export interface WidgetProps {
  id: WidgetId
  layout: HomeLayout
  day: string
  onDay: (day: string) => void
  /** Registros del día elegido en la lista. */
  shown: DayRecords | null
  failed: boolean
  today: DayRecords | null
  onOpenPage: (page: PageId) => void
}

export const Widget = ({ id, layout, day, onDay, shown, failed, today, onOpenPage }: WidgetProps) => {
  const { data, reminder, openForm, openBottle } = useBaby()
  const { now } = reminder
  const ago = (date: string) => t('hace {0}', shortDuration((now - new Date(date).getTime()) / 60000))
  const latest = (kind: EventKind, field?: 'weight_kg') => data.events.find(e => e.kind === kind && (!field || e[field] !== null))
  const vitamin = today?.vitamins.toSorted((a, b) => b.created_at.localeCompare(a.created_at))[0]

  switch (id) {
    case 'next': return <NextFeeding />
    case 'quick': return <QuickActions quick={layout.quick} />
    case 'today': return <Today vitamin={vitamin} shown={layout.widgets.map(w => w.id)} onOpenPage={onOpenPage} />
    case 'day': return <DayList day={day} onDay={onDay} shown={shown} failed={failed} />
    case 'vitamin': return <VitaminWidget vitamin={vitamin} />
    case 'photo': return <PhotoWidget onOpenPage={onOpenPage} />
    case 'last': {
      const last = reminder.next?.last
      const nursing = last?.milk_type === 'Pecho' && !last.ended_at
      const about = last && describeFeeding(last)
      return <Small label={t('Última toma')} icon={Milk} tone="text-brand-accent" value={!last ? t('Ninguna') : nursing ? t('En curso') : capital(ago(last.created_at))}
        detail={about && `${about.title} · ${about.detail}`} onClick={openBottle} />
    }
    case 'milk': {
      const feedings = today?.feedings ?? []
      return <Small label={t('Leche de hoy')} icon={Milk} tone="text-brand-accent" value={today ? `${feedings.reduce((sum, f) => sum + f.amount_ml, 0)} ml` : '…'}
        detail={plural(feedings.length, t('{0} toma', feedings.length), t('{0} tomas', feedings.length))} onClick={openBottle} />
    }
    case 'diapers': {
      const diapers = (today?.events ?? []).filter(e => e.kind === 'diaper').toSorted((a, b) => b.started_at.localeCompare(a.started_at))
      return <Small label={t('Pañales de hoy')} icon={Droplets} tone="text-sky-600" value={today ? String(diapers.length) : '…'}
        detail={diapers[0] ? `${DIAPER_LABELS[diapers[0].detail ?? ''] ?? diapers[0].detail}, ${ago(diapers[0].started_at)}` : t('Aún ninguno')} onClick={() => openForm({ entity: 'diaper' })} />
    }
    case 'sleep': {
      const { sleeping } = data
      const woke = (today?.events ?? []).flatMap(e => e.kind === 'sleep' && e.ended_at ? [e.ended_at] : []).sort().at(-1)
      const since = sleeping ? sleeping.started_at : woke
      return <Small label={t('Sueño')} icon={sleeping ? Moon : Sun} tone="text-indigo-500"
        value={sleeping ? t('Durmiendo') : t('No duerme')}
        detail={[since && ago(since), today && t('hoy ha dormido {0}', sleepTotal(today, startOfDay(), now))].filter(Boolean).join(' · ')}
        onClick={() => openForm(sleeping ? { entity: 'sleep', record: { ...sleeping } } : { entity: 'sleep' })} />
    }
    case 'bath': {
      const last = latest('bath')
      const days = last && daysSince(last.started_at)
      return <Small label={t('Baño')} icon={Bath} tone="text-teal-600" value={days === undefined ? t('Ninguno') : days === 0 ? t('Hoy') : days === 1 ? t('Ayer') : t('Hace {0} días', days)}
        detail={last && (days! <= 1 ? t('A las {0}', formatTime(last.started_at)) : formatWhen(last.started_at))} onClick={() => openForm({ entity: 'bath' })} />
    }
    case 'temperature': {
      const last = latest('temperature')
      return <Small label={t('Temperatura')} icon={Thermometer} tone="text-red-600" value={last ? `${decimal(last.temperature!)} °C` : t('Sin medir')}
        detail={last && formatWhen(last.started_at)} onClick={() => openForm({ entity: 'temperature' })} />
    }
    case 'weight': {
      const last = latest('growth', 'weight_kg')
      return <Small label={t('Peso')} icon={Ruler} tone="text-green-600" value={last ? `${decimal(last.weight_kg!)} kg` : t('Sin apuntar')}
        detail={last && formatDate(last.started_at)} onClick={() => openForm({ entity: 'growth' })} />
    }
    case 'appointment': {
      const next = data.appointments.find(a => new Date(a.starts_at).getTime() > now)
      return <Small label={t('Próxima cita')} icon={CalendarDays} tone="text-brand-accent" value={next?.title ?? t('Ninguna')}
        detail={next && formatWhen(next.starts_at)} onClick={() => openForm(next ? { entity: 'appointment', record: { ...next } } : { entity: 'appointment' })} />
    }
    case 'shopping': {
      const left = data.shopping.filter(item => !item.done)
      return <Small label={t('Compra')} icon={ShoppingCart} tone="text-brand-accent" value={left.length === 0 ? t('No falta nada') : plural(left.length, t('{0} cosa', left.length), t('{0} cosas', left.length))}
        detail={left.slice(0, 3).map(item => item.name).join(', ')} onClick={() => onOpenPage('shopping')} />
    }
  }
}

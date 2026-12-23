import { useState } from 'react'
import { ChevronLeft, ChevronRight, FileText, IdCard, Pencil, Phone, Plus, Settings as Gear, ShoppingCart, Star, Trash2, type LucideIcon } from 'lucide-react'
import { AccountSettings } from '../components/AccountSettings'
import { PdfButton } from '../components/PdfButton'
import { Settings } from '../components/Settings'
import { useBaby } from '../lib/baby'
import { deleteRow, errorText, saveRow } from '../lib/db'
import { usePhotoUrl } from '../lib/photos'
import type { BabyEvent } from '../types'
import { formatAge, formatDate, formatDay } from '../utils/dateHelpers'
import { createReportFile, PERIOD_LABELS, type ReportPeriod } from '../utils/reportGenerator'

const PAGES = [
  { id: 'shopping', label: 'Lista de la compra', icon: ShoppingCart },
  { id: 'milestones', label: 'Hitos', icon: Star },
  { id: 'profile', label: 'Ficha de emergencia', icon: IdCard },
  { id: 'reports', label: 'Reportes', icon: FileText },
  { id: 'settings', label: 'Ajustes', icon: Gear },
] as const satisfies { id: string; label: string; icon: LucideIcon }[]

type PageId = typeof PAGES[number]['id']

const Shopping = () => {
  const { data, refresh, notify, quickUpdate } = useBaby()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const done = data.shopping.filter(item => item.done)

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    try {
      await action()
    } catch (error) {
      notify({ ok: false, text: errorText(error) })
    }
    await refresh()
    setBusy(false)
  }

  const add = (e: React.FormEvent) => {
    e.preventDefault()
    if (name.trim()) void run(async () => { await saveRow('shopping_items', { name: name.trim() }); setName('') })
  }

  return (
    <section className="card">
      <form className="flex gap-2 mb-4" onSubmit={add}>
        <input className="field flex-1 min-w-0" aria-label="Qué hace falta" placeholder="Ej: pañales" maxLength={100} value={name} onChange={e => setName(e.target.value)} />
        <button className="btn-small" aria-label="Añadir" disabled={busy}><Plus size={20} /></button>
      </form>
      {data.shopping.length === 0 && <p className="text-brand-muted">No falta nada.</p>}
      <ul className="space-y-2">
        {data.shopping.toSorted((a, b) => Number(a.done) - Number(b.done)).map(item => (
          <li key={item.id}>
            <label className="row">
              <input type="checkbox" className="size-5 accent-brand-accent" checked={item.done} onChange={() => void quickUpdate('shopping_items', item.id, { done: !item.done })} />
              <span className={item.done ? 'line-through text-brand-muted' : 'font-medium'}>{item.name}</span>
            </label>
          </li>
        ))}
      </ul>
      {done.length > 0 && (
        <button className="mt-4 w-full flex items-center justify-center gap-2 text-brand-muted" disabled={busy}
          onClick={() => void run(() => Promise.all(done.map(item => deleteRow('shopping_items', item.id))))}>
          <Trash2 size={18} /> Quitar lo comprado
        </button>
      )}
    </section>
  )
}

const Milestone = ({ event }: { event: BabyEvent }) => {
  const { openForm, data } = useBaby()
  const url = usePhotoUrl(event.photo_path)
  return (
    <button className="card p-0 w-full text-left overflow-hidden" onClick={() => openForm({ entity: 'milestone', record: { ...event } })}>
      {url && <img src={url} alt={event.detail ?? ''} className="w-full max-h-96 object-cover" />}
      <span className="block p-4">
        <span className="block text-lg font-bold">{event.detail}</span>
        <span className="block text-sm text-brand-muted">
          {[formatDate(event.started_at), data.profile?.birth_date && formatAge(data.profile.birth_date, new Date(event.started_at))].filter(Boolean).join(' · ')}
        </span>
        {event.notes && <span className="block mt-1">{event.notes}</span>}
      </span>
    </button>
  )
}

const Milestones = () => {
  const { data, openForm } = useBaby()
  const milestones = data.events.filter(e => e.kind === 'milestone')
  return (
    <div className="space-y-4">
      <button className="btn-primary w-full" onClick={() => openForm({ entity: 'milestone' })}>Añadir hito</button>
      {milestones.length === 0 && <p className="text-center text-brand-muted">La primera sonrisa, el primer diente...</p>}
      {milestones.map(event => <Milestone key={event.id} event={event} />)}
    </div>
  )
}

const Profile = () => {
  const { data, babyName, openForm } = useBaby()
  const profile = data.profile
  const active = data.medications.filter(m => m.active).map(m => [m.name, m.dose].filter(Boolean).join(' '))
  const weight = data.events.find(e => e.kind === 'growth' && e.weight_kg !== null)
  const rows: [string, string | null | undefined][] = [
    ['Nacimiento', profile?.birth_date && `${formatDay(profile.birth_date)} (${formatAge(profile.birth_date)})`],
    ['Grupo sanguíneo', profile?.blood_type],
    ['Alergias', profile?.allergies],
    ['Avisos importantes', profile?.conditions],
    ['Último peso', weight && `${String(weight.weight_kg).replace('.', ',')} kg (${formatDate(weight.started_at)})`],
    ['Medicinas actuales', active.join('\n')],
  ]
  return (
    <section className="card space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">{babyName}</h2>
        <button className="btn-small flex items-center gap-1" onClick={() => openForm({ entity: 'profile', record: profile ? { ...profile, id: '1' } : undefined })}><Pencil size={16} /> Editar</button>
      </div>
      <dl className="space-y-3">
        {rows.map(([label, value]) => (
          <div key={label}><dt className="text-sm text-brand-muted">{label}</dt><dd className="font-medium whitespace-pre-line">{value || 'Sin rellenar'}</dd></div>
        ))}
      </dl>
      {profile?.contacts?.split('\n').filter(line => line.trim()).map((line, i) => {
        const phone = line.match(/\+?\d[\d\s]{6,}/)?.[0].replace(/\s/g, '')
        return phone
          ? <a key={i} href={`tel:${phone}`} className="row"><Phone size={20} className="text-green-600" /> {line}</a>
          : <p key={i} className="row">{line}</p>
      })}
      <a href="tel:112" className="btn-primary flex items-center justify-center gap-2"><Phone size={18} /> Emergencias 112</a>
    </section>
  )
}

const Reports = () => {
  const { data, babyName, nameOf } = useBaby()
  const [period, setPeriod] = useState<ReportPeriod>('total')
  return (
    <section className="card space-y-5">
      <div className="flex gap-2">
        {(Object.entries(PERIOD_LABELS) as [ReportPeriod, string][]).map(([value, label]) => (
          <button key={value} aria-pressed={period === value} onClick={() => setPeriod(value)} className={`choice flex-1 ${period === value ? 'selected' : ''}`}>{label}</button>
        ))}
      </div>
      <ul className="text-sm text-brand-muted space-y-1 list-disc list-inside">
        <li>Resumen de tomas, pañales y sueño</li>
        <li>Detalle día a día</li>
        <li>Episodios de salud, vacunas y crecimiento</li>
        <li>Historial completo con horas y notas</li>
      </ul>
      <PdfButton key={period} create={() => createReportFile({ period, data, babyName, nameOf })} />
      <p className="text-sm text-brand-muted">El PDF de una enfermedad concreta está en Salud, dentro de cada episodio.</p>
    </section>
  )
}

export const MoreScreen = () => {
  const { data, user, push, refresh } = useBaby()
  const [page, setPage] = useState<PageId | null>(null)
  const current = PAGES.find(p => p.id === page)

  if (!current) {
    const pending = data.shopping.filter(item => !item.done).length
    return (
      <div className="p-4 max-w-md mx-auto space-y-3">
        <h1 className="text-3xl font-bold mb-5">Más</h1>
        {PAGES.map(({ id, label, icon: Icon }) => (
          <button key={id} className="row row-menu" onClick={() => setPage(id)}>
            <Icon className="text-brand-accent" /><span className="flex-1 font-bold">{label}</span>
            {id === 'shopping' && pending > 0 && <span className="text-sm text-brand-muted">{pending}</span>}
            <ChevronRight size={20} />
          </button>
        ))}
      </div>
    )
  }
  return (
    <div className="p-4 max-w-md mx-auto space-y-5">
      <button className="flex items-center gap-1 font-medium" onClick={() => setPage(null)}><ChevronLeft size={20} /> Más</button>
      <h1 className="text-3xl font-bold">{current.label}</h1>
      {page === 'shopping' && <Shopping />}
      {page === 'milestones' && <Milestones />}
      {page === 'profile' && <Profile />}
      {page === 'reports' && <Reports />}
      {page === 'settings' && (
        <>
          <Settings settings={data.settings} onSaved={() => void refresh()} />
          <AccountSettings name={user.name} email={user.email} push={push} />
        </>
      )}
    </div>
  )
}

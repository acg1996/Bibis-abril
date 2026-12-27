import { useState } from 'react'
import { ChevronLeft, ChevronRight, FileText, IdCard, Languages, Pencil, Phone, Plus, Settings as Gear, ShoppingCart, Star, Trash2, type LucideIcon } from 'lucide-react'
import { AccountSettings } from '../components/AccountSettings'
import { AppearanceSettings } from '../components/AppearanceSettings'
import { BackupSettings } from '../components/BackupSettings'
import { FamilySettings, PlanSettings } from '../components/FamilySettings'
import { LanguagePicker } from '../components/LanguagePicker'
import { PdfButton } from '../components/PdfButton'
import { PlusCard } from '../components/PlusCard'
import { Settings } from '../components/Settings'
import { useBaby } from '../lib/baby'
import { deleteRow, errorText, saveRow } from '../lib/db'
import { number, t } from '../lib/i18n'
import { isUpcoming, milestoneName, milestoneTime, pendingMilestones } from '../lib/milestones'
import { usePhotoUrl } from '../lib/photos'
import type { BabyEvent } from '../types'
import { formatAge, formatDate, formatDay } from '../utils/dateHelpers'
import { ReportsPage } from './ReportsPage'

/** El 112 es el número de emergencias en Europa; en otros países puede no contestar nadie. */
const has112 = /^(Europe|Atlantic\/(Canary|Madeira|Azores|Reykjavik|Faroe))/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)

const PAGES = [
  { id: 'shopping', label: t('Lista de la compra'), icon: ShoppingCart },
  { id: 'milestones', label: t('Hitos'), icon: Star },
  { id: 'profile', label: t('Ficha de emergencia'), icon: IdCard },
  { id: 'reports', label: t('Reportes'), icon: FileText },
  { id: 'settings', label: t('Ajustes'), icon: Gear },
] as const satisfies { id: string; label: string; icon: LucideIcon }[]

export type PageId = typeof PAGES[number]['id']

const Shopping = () => {
  const { data, plus, refresh, notify, quickUpdate } = useBaby()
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
      <PlusCard feature="shopping" text={t('Apuntad lo que falta en casa y lo verá toda la familia.')} />
      {plus && <form className="flex gap-2 mb-4" onSubmit={add}>
        <input className="field flex-1 min-w-0" aria-label={t('Qué hace falta')} placeholder={t('Ej: pañales')} maxLength={100} value={name} onChange={e => setName(e.target.value)} />
        <button className="btn-small" aria-label={t('Añadir')} disabled={busy}><Plus size={20} /></button>
      </form>}
      {plus && data.shopping.length === 0 && <p className="text-brand-muted">{t('No falta nada.')}</p>}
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
          <Trash2 size={18} /> {t('Quitar lo comprado')}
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
      {url && <img src={url} alt={milestoneName(event.detail)} className="w-full max-h-96 object-cover" />}
      <span className="block p-4">
        <span className="block text-lg font-bold">{milestoneName(event.detail)}</span>
        <span className="block text-sm text-brand-muted">
          {[formatDate(event.started_at), data.profile.birth_date && formatAge(data.profile.birth_date, new Date(event.started_at))].filter(Boolean).join(' · ')}
        </span>
        {event.notes && <span className="block mt-1">{event.notes}</span>}
      </span>
    </button>
  )
}

const Milestones = () => {
  const { data, babyName, openForm, plus } = useBaby()
  const groups = pendingMilestones(data.events, data.profile.birth_date)
  const milestones = data.events.filter(e => e.kind === 'milestone')
  return (
    <div className="space-y-4">
      <PlusCard feature="milestones" text={t('Guarda sus primeras veces con foto y descárgalas en un álbum.')} />
      {plus && <button className="btn-primary w-full" onClick={() => openForm({ entity: 'milestone' })}>{t('Añadir hito')}</button>}
      {plus && groups.length > 0 && (
        <details className="card py-2" open={milestones.length === 0}>
          <summary className="font-bold">{t('Elegir de la lista ({0} por vivir)', groups.reduce((sum, group) => sum + group.ideas.length, 0))}</summary>
          <div className="space-y-5 pt-2 pb-3">
            {groups.map(({ label, ideas }) => (
              <section key={label}>
                <h2 className="text-sm text-brand-muted mb-2">{label}</h2>
                <div className="flex flex-wrap gap-2">
                  {ideas.filter(idea => !isUpcoming(idea)).map(idea => (
                    <button key={idea.name} className="chip" onClick={() => openForm({ entity: 'milestone', defaults: { detail: idea.name, started_at: milestoneTime(idea) } })}>{milestoneName(idea.name)}</button>
                  ))}
                </div>
                {ideas.some(isUpcoming) && (
                  <ul className="mt-2 space-y-1 text-sm">
                    {ideas.filter(isUpcoming).map(idea => (
                      <li key={idea.name} className="flex justify-between gap-3"><span>{milestoneName(idea.name)}</span><span className="text-brand-muted">{formatDay(idea.day!)}</span></li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </details>
      )}
      {plus && milestones.length > 0 && (
        <PdfButton secondary label={t('Álbum de {0} en PDF', babyName)} what={t('el álbum')} done={t('Álbum listo')}
          create={async () => (await import('../utils/album')).createAlbum({ milestones, babyName, birth: data.profile.birth_date })} />
      )}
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
    [t('Nacimiento'), profile.birth_date && `${formatDay(profile.birth_date)} (${formatAge(profile.birth_date)})`],
    [t('Grupo sanguíneo'), profile.blood_type],
    [t('Alergias'), profile.allergies],
    [t('Avisos importantes'), profile.conditions],
    [t('Último peso'), weight && `${number(weight.weight_kg!)} kg (${formatDate(weight.started_at)})`],
    [t('Medicinas actuales'), active.join('\n')],
  ]
  return (
    <section className="card space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">{babyName}</h2>
        <button className="btn-small btn-quiet flex items-center gap-1" onClick={() => openForm({ entity: 'profile', record: { ...profile } })}><Pencil size={16} /> {t('Editar')}</button>
      </div>
      <dl className="space-y-3">
        {rows.map(([label, value]) => (
          <div key={label}><dt className="text-sm text-brand-muted">{label}</dt><dd className="font-medium whitespace-pre-line">{value || t('Sin rellenar')}</dd></div>
        ))}
      </dl>
      {profile.contacts?.split('\n').filter(line => line.trim()).map((line, i) => {
        const phone = line.match(/\+?\d[\d\s]{6,}/)?.[0].replace(/\s/g, '')
        return phone
          ? <a key={i} href={`tel:${phone}`} className="row"><Phone size={20} className="text-green-600" /> {line}</a>
          : <p key={i} className="row">{line}</p>
      })}
      {has112 && <a href="tel:112" className="btn-primary flex items-center justify-center gap-2"><Phone size={18} /> {t('Emergencias 112')}</a>}
    </section>
  )
}

const LanguageSettings = () => (
  <section className="card space-y-4">
    <h2 className="text-xl font-bold flex items-center gap-2"><Languages size={20} /> {t('Idioma')}</h2>
    <LanguagePicker />
    <p className="text-sm text-brand-muted">{t('Solo cambia en este móvil. Lo que escribís vosotros se queda como está.')}</p>
  </section>
)

export const MoreScreen = ({ initialPage }: { initialPage: PageId | null }) => {
  const { data, user, push, plus, refresh, reloadFamily } = useBaby()
  const [page, setPage] = useState(initialPage)
  const current = PAGES.find(p => p.id === page)

  if (!current) {
    const pending = data.shopping.filter(item => !item.done).length
    return (
      <div className="p-4 max-w-md mx-auto space-y-3">
        <h1 className="text-3xl font-bold mb-5">{t('Más')}</h1>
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
      <button className="flex items-center gap-1 min-h-11 pr-4 font-medium" onClick={() => setPage(null)}><ChevronLeft size={20} /> {t('Más')}</button>
      <h1 className="text-3xl font-bold">{current.label}</h1>
      {page === 'shopping' && <Shopping />}
      {page === 'milestones' && <Milestones />}
      {page === 'profile' && <Profile />}
      {page === 'reports' && (plus ? <ReportsPage /> : <PlusCard feature="reports" text={t('Con Bibis Plus tienes gráficas y resúmenes de las fechas que quieras, y un PDF para enseñar en la consulta.')} />)}
      {page === 'settings' && (
        <>
          <PlanSettings />
          <FamilySettings />
          <Settings settings={data.settings} onSaved={() => { void refresh(); void reloadFamily() }} />
          <LanguageSettings />
          <AppearanceSettings />
          <BackupSettings />
          <AccountSettings name={user.name} email={user.email} push={push} />
        </>
      )}
    </div>
  )
}

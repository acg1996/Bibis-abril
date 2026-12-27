import { useEffect, useState } from 'react'
import { Bell, ChevronDown, ChevronRight, HeartPulse, LayoutGrid } from 'lucide-react'
import { HomeEditor } from '../components/HomeEditor'
import { Widget } from '../components/HomeWidgets'
import { android } from '../lib/android'
import { useBaby } from '../lib/baby'
import { fetchDay, peekDay, type DayRecords } from '../lib/db'
import { number, t } from '../lib/i18n'
import { useHomeLayout, type WidgetId } from '../lib/homeLayout'
import { dayKey, formatAge, formatDay, formatWhen, startOfDay } from '../utils/dateHelpers'
import type { PageId } from './MoreScreen'

export const HomeScreen = ({ onOpenHealth, onOpenPage }: { onOpenHealth: () => void; onOpenPage: (page: PageId) => void }) => {
  const { data, user, babyName, plus, push, version, openIllness, openBabies, openPlus } = useBaby()
  const [layout, setLayout] = useHomeLayout(user.user_id)
  const [editing, setEditing] = useState(false)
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

  const lastTemperature = openIllness && data.events.find(e => e.kind === 'temperature' && e.illness_id === openIllness.id)

  const widget = (id: WidgetId) => (
    <Widget id={id} layout={layout} day={day} onDay={setDay} shown={records?.day === day ? records.data : null} failed={failed}
      today={todayRecords} onOpenPage={onOpenPage} />
  )

  // Un widget pequeño sin pareja al lado ocupa toda la fila, para no dejar un hueco.
  let left = false // el anterior está a la izquierda esperando pareja
  const cells = layout.widgets.map(({ id, wide }, i) => {
    const alone = !wide && !left && (layout.widgets[i + 1]?.wide ?? true)
    left = !wide && !left && !alone
    return { id, full: wide || alone }
  })

  const edit = () => {
    if (!plus) return openPlus('personal')
    setEditing(true)
    window.scrollTo(0, 0)
  }

  if (editing) return <HomeEditor layout={layout} onChange={setLayout} onClose={() => { setEditing(false); window.scrollTo(0, 0) }} preview={widget} />

  return (
    <div className="p-4 max-w-md mx-auto space-y-5">
      <header className="flex justify-between items-center">
        <div>
          <h1>
            <button className="flex items-center gap-1 text-left text-4xl font-bold text-brand-text" title={t('Cambiar de bebé')} onClick={openBabies}>
              {babyName} <ChevronDown size={24} className="shrink-0 text-brand-muted" />
            </button>
          </h1>
          {data.profile.birth_date && <p className="text-brand-muted">{formatAge(data.profile.birth_date)}</p>}
        </div>
        <div className="flex gap-2">
          {push.status !== 'on' && !android && <button onClick={() => void push.enable()} title={t('Activar avisos')} aria-label={t('Activar avisos')}
            className="p-3 rounded-full bg-brand-soft text-brand-soft-text">
            <Bell size={20} />
          </button>}
          <button onClick={edit} title={t('Editar Inicio')} aria-label={t('Editar Inicio')}
            className="p-3 rounded-full bg-brand-soft text-brand-soft-text">
            <LayoutGrid size={20} />
          </button>
        </div>
      </header>
      {(push.message || push.status === 'off') && (
        <p className="text-sm text-brand-muted" role="status">{push.message || t('Pulsa la campana para recibir avisos aunque Bibis esté cerrada.')}</p>
      )}

      {openIllness && (
        <button className="row row-alert" onClick={onOpenHealth}>
          <HeartPulse className="text-red-600 shrink-0" />
          <span className="flex-1">
            <span className="block font-bold">{t('Enfermedad: {0}', openIllness.title)}</span>
            <span className="block text-sm">
              {t('Desde el {0}', formatDay(openIllness.started_on))}
              {lastTemperature && ` · ${number(lastTemperature.temperature!)} °C ${formatWhen(lastTemperature.started_at)}`}
            </span>
          </span>
          <ChevronRight size={20} />
        </button>
      )}

      <div className="grid grid-cols-2 gap-4">
        {cells.map(({ id, full }) => <div key={id} className={`min-w-0 ${full ? 'col-span-2' : ''}`}>{widget(id)}</div>)}
      </div>
      {layout.widgets.length === 0 && (
        <button className="btn-secondary w-full" onClick={edit}>{t('Añadir widgets')}</button>
      )}
    </div>
  )
}

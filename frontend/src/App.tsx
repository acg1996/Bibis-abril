import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { CalendarDays, HeartPulse, House, Menu, Plus } from 'lucide-react'
import { AddSheet } from './components/AddSheet'
import { AlarmScreen } from './components/AlarmScreen'
import { FeedingForm } from './components/FeedingForm'
import { Login } from './components/Login'
import { RecordForm } from './components/RecordForm'
import { Sheet } from './components/Sheet'
import { useAlarmSound } from './lib/alarmSound'
import { BabyProvider, useBaby, type FormRequest } from './lib/baby'
import { usePush } from './lib/push'
import { useNextFeeding } from './lib/reminders'
import { supabase } from './lib/supabase'
import { HomeScreen } from './screens/HomeScreen'
import type { Parent } from './types'

const CalendarScreen = lazy(() => import('./screens/CalendarScreen').then(m => ({ default: m.CalendarScreen })))
const HealthScreen = lazy(() => import('./screens/HealthScreen').then(m => ({ default: m.HealthScreen })))
const MoreScreen = lazy(() => import('./screens/MoreScreen').then(m => ({ default: m.MoreScreen })))

const TABS = [
  { id: 'home', label: 'Inicio', icon: House },
  { id: 'calendar', label: 'Calendario', icon: CalendarDays },
  { id: 'add', label: 'Apuntar', icon: Plus },
  { id: 'health', label: 'Salud', icon: HeartPulse },
  { id: 'more', label: 'Más', icon: Menu },
] as const

type TabId = Exclude<typeof TABS[number]['id'], 'add'>

const BottleSheet = ({ onClose }: { onClose: () => void }) => {
  const { data, parents, reminder, refresh, notify } = useBaby()
  const handleSaved = async (alarmsFor: string[]) => {
    const alarmsOk = await reminder.onFeedingSaved(alarmsFor)
    await refresh()
    notify(alarmsOk
      ? { ok: true, text: 'Biberón apuntado' }
      : { ok: false, text: 'El biberón se ha guardado, pero no la alarma. Ponla desde Inicio.' })
    onClose()
    return alarmsOk
  }
  return (
    <Sheet title="Biberón" onClose={onClose}>
      <FeedingForm defaultInterval={data.settings?.interval_minutes} parents={parents} onSaved={handleSaved} />
    </Sheet>
  )
}

function Main({ user, parents }: { user: Parent & { email: string }; parents: Parent[] }) {
  const reminder = useNextFeeding(user.user_id)
  const push = usePush()
  useAlarmSound(reminder.ringing)
  const [tab, setTab] = useState<TabId>('home')
  const [visit, setVisit] = useState(0) // al tocar una pestaña se vuelve a su portada
  const [adding, setAdding] = useState(false)
  const [bottle, setBottle] = useState(false)
  const [form, setForm] = useState<FormRequest | null>(null)

  const open = (id: typeof TABS[number]['id']) => {
    if (id === 'add') {
      setAdding(true)
      return
    }
    setTab(id)
    setVisit(v => v + 1)
    window.scrollTo(0, 0)
  }

  return (
    <BabyProvider user={user} parents={parents} reminder={reminder} push={push} openForm={setForm} openBottle={() => setBottle(true)}>
      <main className="min-h-screen pt-[calc(0.5rem+env(safe-area-inset-top))] pb-32">
        <Suspense fallback={<p className="p-10 text-center">Cargando...</p>}>
          {tab === 'home' && <HomeScreen key={visit} onOpenHealth={() => open('health')} />}
          {tab === 'calendar' && <CalendarScreen key={visit} />}
          {tab === 'health' && <HealthScreen key={visit} />}
          {tab === 'more' && <MoreScreen key={visit} />}
        </Suspense>
      </main>

      <nav className="tab-bar">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => open(id)} aria-current={tab === id ? 'page' : undefined}
            className={`nav-item ${tab === id ? 'active' : 'inactive'}`}>
            <Icon size={24} className={id === 'add' ? 'bg-brand-fill text-white rounded-full p-2.5 size-13 -mt-6 shadow-md' : ''} />
            <span className="text-xs font-bold">{label}</span>
          </button>
        ))}
      </nav>

      {adding && <AddSheet onClose={() => setAdding(false)} />}
      {bottle && <BottleSheet onClose={() => setBottle(false)} />}
      {form && <RecordForm request={form} onClose={() => setForm(null)} />}
      {reminder.ringing && <AlarmScreen name={user.name} error={reminder.error} onStop={() => void reminder.stopAlarm()} />}
    </BabyProvider>
  )
}

function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined) // undefined = comprobando
  const [parents, setParents] = useState<Parent[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    // Se conserva el mismo objeto al renovar la sesión para no recargar la pantalla.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(previous => previous?.id === session?.user.id && previous !== undefined ? previous : session?.user ?? null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = user?.id
  const loadParents = useCallback(async () => {
    setLoadError(false)
    const { data, error } = await supabase.from('parents').select('user_id,name').order('name')
    if (error) {
      setLoadError(true)
    } else if (!data.some(parent => parent.user_id === userId)) {
      setNotice('Este usuario no tiene acceso a Bibis.')
      await supabase.auth.signOut({ scope: 'local' })
    } else {
      setNotice('')
      setParents(data)
    }
  }, [userId])

  useEffect(() => {
    setParents(null)
    if (userId) void loadParents()
  }, [userId, loadParents])

  if (user === undefined) return <p className="p-10 text-center">Cargando...</p>
  if (user === null) return <Login key={notice} notice={notice} />
  if (loadError) {
    return (
      <div className="app-start-message" role="alert">
        <p>No se pudo conectar con los datos.</p>
        <button className="btn-secondary mt-3" onClick={() => void loadParents()}>Reintentar</button>
      </div>
    )
  }
  const parent = parents?.find(p => p.user_id === user.id)
  if (!parents || !parent) return <p className="p-10 text-center">Cargando...</p>
  return <Main key={user.id} user={{ ...parent, email: user.email ?? '' }} parents={parents} />
}

export default App

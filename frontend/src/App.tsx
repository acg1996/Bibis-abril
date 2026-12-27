import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { CalendarDays, HeartPulse, House, Menu, Plus } from 'lucide-react'
import { AddSheet } from './components/AddSheet'
import { AlarmScreen } from './components/AlarmScreen'
import { BabiesSheet } from './components/BabiesSheet'
import { BabyStart } from './components/BabyStart'
import { FeedingForm } from './components/FeedingForm'
import { LanguagePicker } from './components/LanguagePicker'
import { Login } from './components/Login'
import { PlusSheet } from './components/PlusSheet'
import { RecordForm } from './components/RecordForm'
import { Sheet } from './components/Sheet'
import { useAlarmSound } from './lib/alarmSound'
import { android, linkAndroid } from './lib/android'
import { confirmAndroidPurchases } from './lib/billing'
import { BabyProvider, useBaby, type FormRequest } from './lib/baby'
import { savedText, type Saved } from './lib/db'
import { chooseBaby, chosenBaby, isOldDatabase, loadFamily, peekFamily, type Family } from './lib/family'
import { language, t } from './lib/i18n'
import { pendingInvitation } from './lib/invitation'
import { clearCache, setBaby, setOfflineUser } from './lib/offline'
import { featureOf, isPlusEntity, type PlusFeature } from './lib/plan'
import { usePush } from './lib/push'
import { useNextFeeding } from './lib/reminders'
import { storedUser, supabase } from './lib/supabase'
import type { PageId } from './screens/MoreScreen'
import { HomeScreen } from './screens/HomeScreen'

const CalendarScreen = lazy(() => import('./screens/CalendarScreen').then(m => ({ default: m.CalendarScreen })))
const HealthScreen = lazy(() => import('./screens/HealthScreen').then(m => ({ default: m.HealthScreen })))
const MoreScreen = lazy(() => import('./screens/MoreScreen').then(m => ({ default: m.MoreScreen })))

const TABS = [
  { id: 'home', label: t('Inicio'), icon: House },
  { id: 'calendar', label: t('Calendario'), icon: CalendarDays },
  { id: 'add', label: t('Apuntar'), icon: Plus },
  { id: 'health', label: t('Salud'), icon: HeartPulse },
  { id: 'more', label: t('Más'), icon: Menu },
] as const

type TabId = Exclude<typeof TABS[number]['id'], 'add'>

const BottleSheet = ({ onClose }: { onClose: () => void }) => {
  const { data, parents, plus, reminder, refresh, notify, openPlus } = useBaby()
  const handleSaved = async (alarmsFor: string[], saved: Saved) => {
    const alarmsOk = await reminder.onFeedingSaved(alarmsFor)
    await refresh()
    notify(alarmsOk
      ? { ok: true, text: savedText(t('Biberón apuntado'), saved) }
      : { ok: false, text: t('El biberón se ha guardado, pero no la alarma. Ponla desde Inicio.') })
    onClose()
    return alarmsOk
  }
  return (
    <Sheet title={t('Biberón')} onClose={onClose}>
      <FeedingForm defaultInterval={data.settings.interval_minutes} parents={parents} onSaved={handleSaved} onAlarmLocked={plus ? undefined : () => openPlus('alarm')} />
    </Sheet>
  )
}

interface MainProps {
  user: User
  family: Family
  baby: Family['babies'][number]
  reloadFamily: () => Promise<Family | null>
  onChooseBaby: (id: string) => Promise<void>
}

function Main({ user: account, family, baby, reloadFamily, onChooseBaby }: MainProps) {
  const parents = baby.members
  const user = { user_id: account.id, email: account.email ?? '', name: parents.find(parent => parent.user_id === account.id)?.name ?? '' }
  const reminder = useNextFeeding(user.user_id, family.babies.length > 1)
  const push = usePush()
  useAlarmSound(reminder.ringing && !android) // en Android suena la alarma de la app
  useEffect(() => { void linkAndroid(user.user_id) }, [user.user_id])
  const [tab, setTab] = useState<TabId>('home')
  const [page, setPage] = useState<PageId | null>(null) // apartado de Más que se abre
  const [visit, setVisit] = useState(0) // al tocar una pestaña se vuelve a su portada
  const [adding, setAdding] = useState(false)
  const [bottle, setBottle] = useState(false)
  const [form, setForm] = useState<FormRequest | null>(null)
  const [paywall, setPaywall] = useState<{ feature?: PlusFeature } | null>(null)
  const [babies, setBabies] = useState(() => pendingInvitation() !== '')

  // Añadir lo que es de pago abre Bibis Plus; ver y corregir lo ya apuntado se puede siempre.
  const openForm = (request: FormRequest) => {
    if (!baby.plus && !request.record && isPlusEntity(request.entity)) setPaywall({ feature: featureOf(request.entity) })
    else setForm(request)
  }

  const open = (id: typeof TABS[number]['id'], section: PageId | null = null) => {
    if (id === 'add') {
      setAdding(true)
      return
    }
    setTab(id)
    setPage(section)
    setVisit(v => v + 1)
    window.scrollTo(0, 0)
  }

  return (
    <BabyProvider user={user} family={family} baby={baby} reminder={reminder} push={push} reloadFamily={reloadFamily}
      openForm={openForm} openBottle={() => setBottle(true)} openPlus={feature => setPaywall({ feature })} openBabies={() => setBabies(true)}>
      <main className="min-h-screen pt-[calc(0.5rem+env(safe-area-inset-top))] pb-32">
        <Suspense fallback={<p className="p-10 text-center">{t('Cargando...')}</p>}>
          {tab === 'home' && <HomeScreen key={visit} onOpenHealth={() => open('health')} onOpenPage={page => open('more', page)} />}
          {tab === 'calendar' && <CalendarScreen key={visit} />}
          {tab === 'health' && <HealthScreen key={visit} />}
          {tab === 'more' && <MoreScreen key={visit} initialPage={page} />}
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
      {paywall && <PlusSheet feature={paywall.feature} onClose={() => setPaywall(null)} />}
      {babies && <BabiesSheet onClose={() => setBabies(false)} onChoose={onChooseBaby} />}
      {form && <RecordForm request={form} onClose={() => setForm(null)} />}
      {reminder.ringing && <AlarmScreen name={user.name} error={reminder.error} onStop={() => void reminder.stopAlarm()} />}
    </BabyProvider>
  )
}

const Problem = ({ text, onRetry }: { text: string; onRetry?: () => void }) => (
  <div className="app-start-message" role="alert">
    <p>{text}</p>
    {onRetry && <button className="btn-secondary mt-3" onClick={onRetry}>{t('Reintentar')}</button>}
  </div>
)

/** Al volver de pagar en la web. El servidor puede tardar unos segundos en enterarse. */
const RETURN_FROM_PAYMENT = new URLSearchParams(window.location.search).get('pago') === 'ok'
if (RETURN_FROM_PAYMENT) window.history.replaceState(null, '', window.location.pathname)

function App() {
  const [user, setUser] = useState<User | null | undefined>(() => storedUser() ?? undefined) // undefined = comprobando
  const [family, setFamily] = useState(peekFamily)
  const [chosen, setChosen] = useState<string | null>(null)
  const [problem, setProblem] = useState<'connection' | 'database' | null>(null)

  useEffect(() => {
    android?.setLanguage(language)
    // Se conserva el mismo objeto al renovar la sesión para no recargar la pantalla.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Sin conexión no se puede renovar la sesión, pero sigue guardada en el móvil.
      if (event === 'INITIAL_SESSION' && !session && storedUser()) return
      // Lo pendiente de enviar se conserva: la sesión puede haber caducado.
      if (event === 'SIGNED_OUT') {
        clearCache()
        setFamily(null)
        android?.forget()
      }
      setUser(previous => previous?.id === session?.user.id && previous !== undefined ? previous : session?.user ?? null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = user?.id
  const reloadFamily = useCallback(async () => {
    try {
      const loaded = await loadFamily()
      setFamily(loaded)
      setProblem(null)
      return loaded
    } catch (error) {
      console.error('Error al cargar la familia:', error)
      setProblem(isOldDatabase(error) ? 'database' : 'connection')
      return null
    }
  }, [])

  useEffect(() => {
    if (!userId) return
    setOfflineUser(userId)
    setChosen(chosenBaby(userId))
    void reloadFamily()
    const onVisible = () => { if (!document.hidden) void reloadFamily() }
    const onPurchase = () => void confirmAndroidPurchases()
      .then(bought => bought ? reloadFamily() : null).catch(error => console.error('La compra se confirmará más tarde:', error))
    onPurchase()
    let checks = RETURN_FROM_PAYMENT ? 6 : 0
    const timer = window.setInterval(() => {
      if (checks-- > 0) void reloadFamily()
      else clearInterval(timer)
    }, 3000)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('bibis-compra', onPurchase)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('bibis-compra', onPurchase)
    }
  }, [userId, reloadFamily])

  const handleChoose = async (id: string) => {
    if (!userId) return
    chooseBaby(userId, id)
    if (!family?.babies.some(baby => baby.id === id)) await reloadFamily()
    setChosen(id)
  }

  if (user === null) return <Login />
  if (user && !family && problem) {
    return problem === 'database'
      ? <Problem text={t('Esta versión de Bibis necesita una base de datos nueva, que todavía no está preparada.')} />
      : <Problem text={t('No se pudo conectar con los datos.')} onRetry={() => void reloadFamily()} />
  }
  if (!user || !family) return <p className="p-10 text-center">{t('Cargando...')}</p>
  if (family.babies.length === 0) {
    return (
      <main className="min-h-screen max-w-md mx-auto p-4 pt-[calc(2rem+env(safe-area-inset-top))] space-y-6">
        <div className="text-center">
          <h1 className="text-4xl font-bold">Bibis</h1>
          <p className="text-brand-muted mt-2">{t('¿Para quién es?')}</p>
        </div>
        <section className="card"><BabyStart onDone={handleChoose} /></section>
        <button className="w-full min-h-11 text-brand-muted" onClick={() => void supabase.auth.signOut({ scope: 'local' })}>{t('Cerrar sesión de {0}', user.email)}</button>
        <LanguagePicker />
      </main>
    )
  }
  const baby = family.babies.find(({ id }) => id === chosen) ?? family.babies[0]
  setBaby(baby.id) // antes de pintar: lo que se lee y se guarda depende de él
  return <Main key={`${user.id}${baby.id}`} user={user} family={family} baby={baby} reloadFamily={reloadFamily} onChooseBaby={handleChoose} />
}

export default App

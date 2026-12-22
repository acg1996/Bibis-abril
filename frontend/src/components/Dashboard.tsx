import { useCallback, useEffect, useState } from 'react'
import { Bell, Clock, Info, Pill } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { FeedingReminder } from '../lib/reminders'
import { DEFAULT_INTERVAL_MINUTES, type Feeding, type VitaminDLog } from '../types'
import { calculateNextFeeding, formatTime, formatWhen, isToday, startOfDay } from '../utils/dateHelpers'
import { History } from './History'

const fetchTodayVitamin = () => supabase.from('vitamin_d')
  .select('id,created_at,took')
  .eq('took', true)
  .gte('created_at', startOfDay().toISOString())
  .order('created_at', { ascending: false })

export const Dashboard = ({ babyName, reminder }: { babyName: string; reminder: FeedingReminder }) => {
  const [feedings, setFeedings] = useState<Feeding[]>([])
  const [vitaminDLogs, setVitaminDLogs] = useState<VitaminDLog[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [vitaminError, setVitaminError] = useState('')
  const [savingVitamin, setSavingVitamin] = useState(false)

  const loadData = useCallback(async () => {
    const [feedResult, vitaminResult] = await Promise.all([
      // Suficiente para la última toma y todas las de hoy, sin bajar todo el historial.
      supabase.from('feedings')
        .select('id,created_at,amount_ml,milk_type,notes,interval_minutes')
        .order('created_at', { ascending: false })
        .limit(50),
      fetchTodayVitamin(),
    ])
    setLoadError(Boolean(feedResult.error))
    if (feedResult.data) setFeedings(feedResult.data)
    setVitaminError(vitaminResult.error ? 'No se pudo cargar la vitamina D.' : '')
    if (vitaminResult.data) setVitaminDLogs(vitaminResult.data)
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadData()
    // Al volver a la app se recogen las tomas registradas desde otro móvil.
    const onVisible = () => { if (!document.hidden) void loadData() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [loadData])

  const registerVitamin = async () => {
    if (savingVitamin) return
    setSavingVitamin(true)
    setVitaminError('')
    try {
      // Evita duplicarla si ya se ha registrado hoy desde otro móvil.
      const existing = await fetchTodayVitamin()
      if (existing.error) throw existing.error
      if (existing.data.length > 0) {
        setVitaminDLogs(existing.data)
        return
      }
      const { data, error } = await supabase.from('vitamin_d')
        .insert({ took: true }).select('id,created_at,took').single()
      if (error) throw error
      setVitaminDLogs([data])
    } catch (error) {
      console.error('Error al registrar vitamina D:', error)
      setVitaminError('No se pudo registrar la vitamina D. Inténtalo de nuevo.')
    } finally {
      setSavingVitamin(false)
    }
  }

  if (loading) return <div className="p-10 text-center">Cargando...</div>

  const isAlertActive = reminder.due
  const lastFeeding = feedings[0]
  const nextFeeding = lastFeeding &&
    calculateNextFeeding(lastFeeding.created_at, lastFeeding.interval_minutes || DEFAULT_INTERVAL_MINUTES)
  const todayFeedings = feedings.filter(f => isToday(f.created_at))
  const totalMLToday = todayFeedings.reduce((total, f) => total + f.amount_ml, 0)
  const todayVitamin = vitaminDLogs.filter(v => isToday(v.created_at))

  return (
    <div className={`p-4 max-w-md mx-auto bg-brand-primary transition-colors duration-500 ${isAlertActive ? 'border-4 border-brand-accent' : ''}`}>
      <header className="mb-8 text-center relative">
        <div className="flex justify-between items-center mb-1">
          <h1 className="text-4xl font-bold text-brand-text">{babyName}</h1>
          <button
            onClick={() => void reminder.enable()}
            className={`p-3 rounded-full transition-colors ${reminder.permission === 'granted' ? 'bg-green-100 text-green-600' : 'bg-gray-100 text-gray-400'}`}
            title="Activar notificaciones" aria-label="Activar notificaciones"
          >
            <Bell size={20} />
          </button>
        </div>
        <p className="text-brand-muted italic">Cuidando cada momento</p>
        <p className="text-sm text-brand-muted mt-2" role="status">
          {reminder.message || (reminder.permission === 'granted'
            ? 'Avisos locales activados.'
            : 'Pulsa la campana para activar avisos mientras Bibis esté abierta.')}
        </p>
      </header>

      {loadError && (
        <div className="card mb-5" role="alert">
          <p>No se pudieron cargar las tomas.</p>
          <button className="btn-secondary mt-3" onClick={() => void loadData()}>Reintentar</button>
        </div>
      )}

      <div className="dashboard-cards grid grid-cols-1 gap-5">
        <div className={`card transition-all ${isAlertActive ? 'bg-red-50 border-red-200' : ''}`}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold">Última toma</h3>
            <Clock className={isAlertActive ? 'text-red-600' : 'text-brand-accent'} />
          </div>
          {lastFeeding ? (
            <>
              <p className="text-4xl font-bold text-brand-text">
                {lastFeeding.amount_ml} <span className="text-xl">ml</span>
              </p>
              <p className="text-sm text-brand-muted mt-1">{formatWhen(lastFeeding.created_at)}</p>
            </>
          ) : (
            <p className="text-brand-muted">Aún no hay tomas registradas</p>
          )}
        </div>

        <div className={`card transition-all ${isAlertActive ? 'bg-red-50 border-red-200' : 'bg-brand-secondary border-brand-primary'}`}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold">Próxima toma</h3>
            <Info className={isAlertActive ? 'text-red-600' : 'text-brand-accent'} />
          </div>
          <p className="text-4xl font-bold text-brand-text">
            {nextFeeding ? formatTime(nextFeeding) : 'Sin datos'}
          </p>
          {isAlertActive && (
            <p className="text-sm text-red-600 font-bold mt-4">¡Es momento de la toma!</p>
          )}
        </div>

        <div className="card bg-brand-secondary border-none">
          <h3 className="text-lg font-bold mb-1">Total hoy</h3>
          <p className="text-5xl font-bold text-brand-accent">{totalMLToday} <span className="text-xl">ml</span></p>
        </div>

        <div className="card vitamin-card">
          <div className="flex items-center gap-2 mb-4">
            <Pill className="text-brand-accent shrink-0" size={22} />
            <h3 className="text-lg font-bold">Vitamina D diaria</h3>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={`font-medium ${todayVitamin.length > 0 ? 'text-green-700' : 'text-brand-muted'}`}>
              {todayVitamin.length > 0 ? `Tomada hoy a las ${formatTime(todayVitamin[0].created_at)}` : 'Pendiente'}
            </p>
            {todayVitamin.length === 0 && (
              <button disabled={savingVitamin} onClick={() => void registerVitamin()} className="btn-primary">
                {savingVitamin ? 'Guardando…' : 'Registrar vitamina D'}
              </button>
            )}
          </div>
          {todayVitamin.length === 0 && (
            <p className="text-sm text-brand-muted mt-3">
              Recuerda registrarla: la hora orientativa es alrededor de las 18:00.
            </p>
          )}
          {vitaminError && <p role="alert" className="mt-3 text-sm text-red-700">{vitaminError}</p>}
        </div>
      </div>

      <div className="mt-12">
        <h2 className="text-2xl font-bold text-brand-text mb-4">Historial de hoy</h2>
        <History feedings={todayFeedings} vitaminDLogs={todayVitamin} />
      </div>
    </div>
  )
}

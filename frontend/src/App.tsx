import { useCallback, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { useFeedingReminder } from './lib/reminders'
import type { AppSettings } from './types'
import { Dashboard } from './components/Dashboard'
import { FeedingForm } from './components/FeedingForm'
import { ReportPreview } from './components/ReportPreview'
import { Settings } from './components/Settings'

const TABS = [
  { id: 'dashboard', label: 'Inicio' },
  { id: 'registro', label: 'Registrar' },
  { id: 'reporte', label: 'Reportes' },
  { id: 'ajustes', label: 'Ajustes' },
] as const

type TabId = typeof TABS[number]['id']

function App() {
  const reminder = useFeedingReminder()
  const [activeTab, setActiveTab] = useState<TabId>('dashboard')
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [settingsStatus, setSettingsStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  // Los ajustes se cargan una sola vez y se comparten con todas las pestañas.
  const loadSettings = useCallback(async () => {
    const { data, error } = await supabase.from('settings')
      .select('id,baby_name,interval_minutes').order('id').limit(1).maybeSingle()
    if (!error) setSettings(data)
    setSettingsStatus(error ? 'error' : 'ready')
  }, [])

  useEffect(() => { void loadSettings() }, [loadSettings])

  const babyName = settings?.baby_name || 'Abril'

  return (
    <div className="min-h-screen bg-brand-primary">
      <main className="pt-6 pb-32">
        {settingsStatus === 'error' && (
          <div className="card max-w-md mx-auto mb-5" role="alert">
            <p>No se pudieron cargar los ajustes.</p>
            <button className="btn-secondary mt-3" onClick={() => void loadSettings()}>Reintentar</button>
          </div>
        )}
        {activeTab === 'dashboard' && <Dashboard babyName={babyName} reminder={reminder} />}
        {settingsStatus === 'loading' && activeTab !== 'dashboard' && <p className="p-10 text-center">Cargando...</p>}
        {settingsStatus !== 'loading' && activeTab === 'registro' && (
          <FeedingForm defaultInterval={settings?.interval_minutes} />
        )}
        {settingsStatus !== 'loading' && activeTab === 'reporte' && <ReportPreview babyName={babyName} />}
        {settingsStatus === 'ready' && activeTab === 'ajustes' && (
          <Settings settings={settings} onSaved={setSettings} />
        )}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 bg-white/80 backdrop-blur-md border-t border-brand-secondary px-4 py-6 sm:py-8 flex justify-around items-center shadow-lg z-50">
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            aria-current={activeTab === tab.id ? 'page' : undefined}
            className={`nav-item ${activeTab === tab.id ? 'active' : 'inactive'}`}
          >
            <span className="text-sm font-bold sm:text-base">{tab.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

export default App

import { useState, useEffect } from 'react'
import { supabase } from './lib/supabase'
import { useFeedingReminder } from './lib/reminders'
import { Dashboard } from './components/Dashboard'
import { FeedingForm } from './components/FeedingForm'
import { ReportPreview } from './components/ReportPreview'
import { Settings } from './components/Settings'

function App() {
  const reminder = useFeedingReminder()
  const [activeTab, setActiveTab] = useState<'dashboard' | 'registro' | 'reporte' | 'ajustes'>('dashboard')
  const [babyName, setBabyName] = useState<string>('Abril')

  // Cargar nombre del bebé desde settings al iniciar o cambiar de pestaña
  useEffect(() => {
    const fetchBabyName = async () => {
      const { data } = await supabase.from('settings').select('baby_name').single()
      if (data && data.baby_name) {
        setBabyName(data.baby_name)
      }
    }
    fetchBabyName()
  }, [])

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <div className="pb-32"><Dashboard reminder={reminder} /></div>
      case 'registro':
        return <div className="pb-32"><FeedingForm /></div>
      case 'reporte':
        return <div className="pb-32"><ReportPreview babyName={babyName} /></div>
      case 'ajustes':
        return <div className="pb-32"><Settings /></div>
      default:
        return <Dashboard reminder={reminder} />
    }
  }

  return (
    <div className="min-h-screen bg-brand-primary">
      <main className="pt-6">
        {renderContent()}
      </main>
    
      {/* Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white/80 backdrop-blur-md border-t border-brand-secondary px-4 py-3 flex justify-around items-center shadow-lg z-50">
        <button 
          onClick={() => setActiveTab('dashboard')}
          className={`nav-item ${activeTab === 'dashboard' ? 'active' : 'inactive'}`}
        >
          <span className="text-xs font-bold">Inicio</span>
        </button>
        <button 
          onClick={() => setActiveTab('registro')}
          className={`nav-item ${activeTab === 'registro' ? 'active' : 'inactive'}`}
        >
          <span className="text-xs font-bold">Registrar</span>
        </button>
        <button 
          onClick={() => setActiveTab('reporte')}
          className={`nav-item ${activeTab === 'reporte' ? 'active' : 'inactive'}`}
        >
          <span className="text-xs font-bold">Reportes</span>
        </button>
        <button 
          onClick={() => setActiveTab('ajustes')}
          className={`nav-item ${activeTab === 'ajustes' ? 'active' : 'inactive'}`}
        >
          <span className="text-xs font-bold">Ajustes</span>
        </button>
      </nav>
    </div>
  )
}

export default App

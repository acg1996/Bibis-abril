import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Clock, Info, Bell } from 'lucide-react'
import { calculateNextFeeding, isToday } from '../utils/dateHelpers'
import { History } from './History'
import { QuickAddForm } from '../models/QuickAddForm'

interface Feeding {
  id: string;
  created_at: string;
  amount_ml: number;
  milk_type: 'Materna' | 'Formula' | 'Mezcla';
  notes?: string;
  interval_minutes?: number;
}

export const Dashboard = ({ babyName }: { babyName?: string }) => {
  const [feedings, setFeedings] = useState<Feeding[]>([])
  const [settings, setSettings] = useState<{ interval_minutes: number; baby_name?: string } | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [notificationPermission, setNotificationPermission] = useState<string>('default')
  const [isAlertActive, setIsAlertActive] = useState<boolean>(false)
  const [showQuickAdd, setShowQuickAdd] = useState(false)

  useEffect(() => {
    const fetchData = async () => {
      try {
        const { data: feedData, error: feedingsError } = await supabase.from('feedings').select('*').order('created_at', { ascending: false })
        const { data: settingsData, error: settingsError } = await supabase.from('settings').select('*').single()
        
        if (feedingsError) {
          console.error('Error cargando feedings:', feedingsError)
        } else if (feedData) {
          setFeedings(feedData)
        }

        if (settingsError) {
          console.error('Error cargando settings:', settingsError)
        } else if (settingsData) {
          setSettings(settingsData)
        }
      } catch (error) {
        console.error('Error general al cargar datos:', error)
      } finally {
        setLoading(false)
      }
    }
    fetchData()
    
    if ("Notification" in window) {
      Notification.requestPermission().then(permission => {
        setNotificationPermission(permission)
      })
    }
  }, [])

  useEffect(() => {
    const displayName = babyName || settings?.baby_name || 'Abril'
    
    const interval = setInterval(() => {
      if (feedings.length === 0) return
      
      const lastFeedingDate = new Date(feedings[0].created_at)
      const feedInterval = feedings[0].interval_minutes || 120
      const nextFeedingDate = calculateNextFeeding(lastFeedingDate, feedInterval)
      const currentTime = new Date()
      
      const diff = (nextFeedingDate.getTime() - currentTime.getTime()) / 1000
      
      if (diff <= 60 && diff > -60) {
        triggerAlert(displayName)
      }
    }, 30000)
    
    return () => clearInterval(interval)
  }, [feedings, babyName])

  const triggerAlert = (name: string) => {
    setIsAlertActive(true)
    
    if (notificationPermission === 'granted' && "Notification" in window) {
      new Notification("¡Hora de la toma!", {
        body: `Es momento de la próxima toma para ${name}`,
      })
    }
    
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)()
      const oscillator = audioCtx.createOscillator()
      const gainNode = audioCtx.createGain()
    
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(440, audioCtx.currentTime)
      gainNode.gain.setValueAtTime(0.5, audioCtx.currentTime)
    
      oscillator.connect(gainNode)
      gainNode.connect(audioCtx.destination)
    
      oscillator.start()
      oscillator.stop(audioCtx.currentTime + 1)
    } catch (e) {
      console.error("Error playing alert sound", e)
    }
    
    setTimeout(() => setIsAlertActive(false), 10000)
  }

  const requestNotificationPermission = async () => {
    if ("Notification" in window) {
      const permission = await Notification.requestPermission()
      setNotificationPermission(permission)
    }
  }

  const calculateNextFeedingString = () => {
    if (feedings.length === 0) return 'No datos disponibles'
    const lastFeeding = new Date(feedings[0].created_at)
    const feedInterval = feedings[0].interval_minutes || 120
    const nextDate = calculateNextFeeding(lastFeeding, feedInterval)
    return nextDate.toLocaleString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  }

  const todayFeedings = feedings.filter((f: Feeding) => isToday(new Date(f.created_at)))
  const totalMLToday = todayFeedings.reduce((acc, f: Feeding) => acc + f.amount_ml, 0)
  const displayName = babyName || settings?.baby_name || 'Abril'

  const handleQuickAdd = async (amount: number, type: Feeding['milk_type']) => {
    try {
      const { data, error } = await supabase.from('feedings').insert({
        amount_ml: amount,
        milk_type: type,
        interval_minutes: 120,
      }).select().single()

      if (error) {
        console.error('Error al guardar toma:', error)
        alert(`Error al guardar la toma: ${error.message}`)
        return
      }

      setFeedings(prev => [data!, ...prev])
      
      // Mostrar confirmación visual
      const originalText = document.querySelector('.btn-primary')?.textContent
      if (originalText) {
        const btn = document.querySelector('.btn-primary') as HTMLElement
        btn.textContent = '¡Guardado! ✔️'
        btn.classList.add('bg-green-500')
        setTimeout(() => {
          btn.textContent = originalText || '⚡ Agregar toma rápida'
          btn.classList.remove('bg-green-500')
        }, 2000)
      }
    } catch (error) {
      console.error('Error al guardar toma:', error)
    }
  }

  const handleEdit = async (id: string) => {
    // Esta es la implementación básica - en un futuro podrías abrir un modal de edición
    alert('Función de editar pendiente de implementar')
  }

  const handleDelete = async (id: string) => {
    if (!confirm('¿Estás seguro de eliminar esta toma?')) return
    
    await supabase.from('feedings').delete().eq('id', id)
    setFeedings(prev => prev.filter(f => f.id !== id))
  }

  const toggleQuickAdd = () => {
    setShowQuickAdd(!showQuickAdd)
  }

  if (loading) return <div className="p-10 text-center">Cargando...</div>

  return (
    <div className={`p-4 max-w-md mx-auto min-h-screen bg-brand-primary transition-colors duration-500 ${isAlertActive ? 'animate-pulse border-4 border-brand-accent' : ''}`}>
      <header className="mb-8 text-center relative">
        <div className="flex justify-between items-center mb-1">
          <h1 className="text-4xl font-bold text-brand-text">{displayName}</h1>
          <button 
            onClick={requestNotificationPermission}
            className={`p-3 rounded-full transition-colors ${notificationPermission === 'granted' ? 'bg-green-100 text-green-600' : 'bg-gray-100 text-gray-400'}`}
            title="Notificaciones"
          >
            <Bell size={20} />
          </button>
        </div>
        <p className="text-brand-muted italic">Cuidando cada momento</p>
      </header>
    
      <div className="grid grid-cols-1 gap-6">
        <div className={`card transition-all ${isAlertActive ? 'bg-red-50 border-red-200 scale-[1.02]' : ''}`}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold">Última toma</h3>
            <Clock className={isAlertActive ? 'text-red-600' : 'text-brand-accent'} />
          </div>
          {feedings.length > 0 ? (
            <div className="flex flex-col">
              <p className="text-4xl font-bold text-brand-text">
                {feedings[0].amount_ml} <span className="text-xl">ml</span>
              </p>
              <p className="text-sm text-brand-muted mt-1">
                {new Date(feedings[0].created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          ) : (
            <p className="text-brand-muted">Aún no hay registros hoy</p>
          )}
        </div>
    
        <div className={`card transition-all ${isAlertActive ? 'bg-red-50 border-red-200 scale-[1.02]' : 'bg-brand-secondary border-brand-primary'}`}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold">Próxima toma</h3>
            <Info className={isAlertActive ? 'text-red-600' : 'text-brand-accent'} />
          </div>
          <p className="text-4xl font-bold text-brand-text">{calculateNextFeedingString()}</p>
          {isAlertActive && (
            <p className="text-sm text-red-600 font-bold mt-4 animate-bounce">
              ¡Es momento de la toma!
            </p>
          )}
        </div>
    
        <div className="card bg-brand-secondary border-none">
          <h3 className="text-lg font-bold mb-1">Total hoy</h3>
          <p className="text-5xl font-bold text-brand-accent">{totalMLToday} <span className="text-xl">ml</span></p>
        </div>
      </div>
    
      <div className="mt-12">
        <h2 className="px-6 text-2xl font-bold text-brand-text mb-4">Historial de hoy</h2>
        
        {/* Quick Add Button */}
        <div className="px-6 mb-4 flex justify-center">
          <button 
            onClick={toggleQuickAdd}
            className="btn-primary w-full"
          >
            ⚡ Agregar toma rápida
          </button>
          
          {showQuickAdd && (
            <QuickAddForm onQuickAdd={handleQuickAdd} />
          )}
        </div>
        
        <History feedings={todayFeedings} />
      </div>
    </div>
  )
}

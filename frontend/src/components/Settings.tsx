import { useState, useEffect } from 'react'
import { Clock, User } from 'lucide-react'
import { supabase } from '../lib/supabase'

export const Settings = () => {
  const [babyName, setBabyName] = useState('')
  const [intervalMinutes, setIntervalMinutes] = useState<number>(120)
  const [loading, setLoading] = useState<boolean>(false)
  const [message, setMessage] = useState<string | null>(null)

  // Cargar ajustes iniciales
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const { data, error } = await supabase
          .from('settings')
          .select('baby_name,interval_minutes')
          .limit(1)

        if (error) {
          console.error('Error fetching settings:', error)
        } else if (data && data.length > 0) {
          setBabyName(data[0].baby_name || '')
          setIntervalMinutes(data[0].interval_minutes || 120)
        }
      } catch (err) {
        console.error('Unexpected error fetching settings:', err)
      }
    }
    fetchSettings()
  }, [])

  const saveSettings = async () => {
    setLoading(true)
    setMessage(null)
    
    const dataToUpsert = { 
      baby_name: babyName, 
      interval_minutes: intervalMinutes
    }

    console.log('Attempting to save:', dataToUpsert)

    try {
      const { data, error } = await supabase
        .from('settings')
        .upsert(dataToUpsert, { onConflict: 'baby_name' })
        .select()
        .limit(1)

      if (error) {
        console.error('Save error:', error)
        setMessage('Error al guardar: ' + error.message)
      } else if (data && data.length > 0) {
        setBabyName(data[0].baby_name)
        setIntervalMinutes(data[0].interval_minutes)
        setMessage('Ajustes guardados correctamente')
        setTimeout(() => setMessage(null), 3000)
      }
    } catch (err) {
      console.error('Unexpected error during save:', err)
      setMessage('Error inesperado al guardar')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-4 max-w-md mx-auto">
      <div className="card">
        <h2 className="text-2xl font-bold mb-6 text-brand-text">Ajustes</h2>
        
        <div className="space-y-6">
          <div className="flex flex-col">
            <label className="flex items-center gap-2 mb-2 font-medium text-brand-muted">
              <User size={18} /> Nombre del Bebé
            </label>
            <input
              type="text"
              value={babyName}
              onChange={(e) => setBabyName(e.target.value)}
              className="p-3 rounded-[12px] border border-brand-secondary bg-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-accent"
              placeholder="Ej: Abril"
            />
          </div>

          <div className="flex flex-col">
            <label className="flex items-center gap-2 mb-2 font-medium text-brand-muted">
              <Clock size={18} /> Intervalo entre tomas (minutos)
            </label>
            <input
              type="number"
              value={intervalMinutes}
              onChange={(e) => setIntervalMinutes(parseInt(e.target.value) || 0)}
              className="p-3 rounded-[12px] border border-brand-secondary bg-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-accent"
            />
          </div>

          {message && (
            <p className="text-sm text-center font-bold text-brand-accent">
              {message}
            </p>
          )}

          <button
            onClick={saveSettings}
            disabled={loading}
            className="btn-primary w-full"
          >
            {loading ? 'Guardando...' : 'Guardar Ajustes'}
          </button>
        </div>
      </div>
    </div>
  )
}

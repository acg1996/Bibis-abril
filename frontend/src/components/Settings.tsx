import { useState } from 'react'
import { Clock, User } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { DEFAULT_INTERVAL_MINUTES, type AppSettings } from '../types'

interface SettingsProps {
  settings: AppSettings | null
  onSaved: (settings: AppSettings) => void
}

export const Settings = ({ settings, onSaved }: SettingsProps) => {
  const [babyName, setBabyName] = useState(settings?.baby_name ?? '')
  const [interval, setInterval] = useState(String(settings?.interval_minutes ?? DEFAULT_INTERVAL_MINUTES))
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    const values = { baby_name: babyName.trim(), interval_minutes: Number(interval) }
    if (!values.baby_name) {
      setMessage({ ok: false, text: 'Escribe el nombre del bebé.' })
      return
    }
    setSaving(true)
    setMessage(null)
    try {
      // Se modifica la fila existente para no crear otra al cambiar el nombre.
      const table = supabase.from('settings')
      const query = settings ? table.update(values).eq('id', settings.id) : table.insert(values)
      const { data, error } = await query.select('id,baby_name,interval_minutes').maybeSingle()
      if (error || !data) throw error ?? new Error('Supabase no ha permitido el cambio')
      onSaved(data)
      setMessage({ ok: true, text: 'Ajustes guardados correctamente' })
    } catch (error) {
      console.error('Error al guardar ajustes:', error)
      setMessage({ ok: false, text: 'No se pudieron guardar los ajustes. Inténtalo de nuevo.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="p-4 max-w-md mx-auto">
      <form className="card space-y-6" onSubmit={saveSettings}>
        <h2 className="text-2xl font-bold text-brand-text">Ajustes</h2>

        <div className="flex flex-col">
          <label htmlFor="baby-name" className="flex items-center gap-2 mb-2 font-medium text-brand-muted">
            <User size={18} /> Nombre del bebé
          </label>
          <input
            id="baby-name"
            type="text"
            required
            maxLength={50}
            value={babyName}
            onChange={e => setBabyName(e.target.value)}
            className="field"
            placeholder="Ej: Abril"
          />
        </div>

        <div className="flex flex-col">
          <label htmlFor="default-interval" className="flex items-center gap-2 mb-2 font-medium text-brand-muted">
            <Clock size={18} /> Intervalo entre tomas (minutos)
          </label>
          <input
            id="default-interval"
            type="number"
            inputMode="numeric"
            required
            min={15}
            max={1440}
            value={interval}
            onChange={e => setInterval(e.target.value)}
            className="field"
          />
        </div>

        {message && (
          <p role="status" className={`text-sm text-center font-bold ${message.ok ? 'text-green-700' : 'text-red-700'}`}>
            {message.text}
          </p>
        )}

        <button type="submit" disabled={saving} className="btn-primary w-full">
          {saving ? 'Guardando...' : 'Guardar ajustes'}
        </button>
      </form>
    </div>
  )
}

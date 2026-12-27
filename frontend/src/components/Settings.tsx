import { useState } from 'react'
import { Clock, User } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { AppSettings } from '../types'
import { t } from '../lib/i18n'

interface SettingsProps {
  settings: AppSettings
  onSaved: () => void
}

export const Settings = ({ settings, onSaved }: SettingsProps) => {
  const [babyName, setBabyName] = useState(settings.name)
  const [interval, setInterval] = useState(String(settings.interval_minutes))
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    const values = { name: babyName.trim(), interval_minutes: Number(interval) }
    if (!values.name) {
      setMessage({ ok: false, text: t('Escribe el nombre del bebé.') })
      return
    }
    setSaving(true)
    setMessage(null)
    try {
      const { data, error } = await supabase.from('babies').update(values).eq('id', settings.id).select('id').maybeSingle()
      if (error || !data) throw error ?? new Error('Supabase no ha permitido el cambio')
      onSaved()
      setMessage({ ok: true, text: t('Ajustes guardados correctamente') })
    } catch (error) {
      console.error('Error al guardar ajustes:', error)
      setMessage({ ok: false, text: t('No se pudieron guardar los ajustes. Inténtalo de nuevo.') })
    } finally {
      setSaving(false)
    }
  }

  return (
      <form className="card space-y-6" onSubmit={saveSettings}>
        <div className="flex flex-col">
          <label htmlFor="baby-name" className="flex items-center gap-2 mb-2 font-medium text-brand-muted">
            <User size={18} /> {t('Nombre del bebé')}
          </label>
          <input
            id="baby-name"
            type="text"
            required
            maxLength={50}
            value={babyName}
            onChange={e => setBabyName(e.target.value)}
            className="field"
          />
        </div>

        <div className="flex flex-col">
          <label htmlFor="default-interval" className="flex items-center gap-2 mb-2 font-medium text-brand-muted">
            <Clock size={18} /> {t('Intervalo entre tomas (minutos)')}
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
          {saving ? t('Guardando...') : t('Guardar ajustes')}
        </button>
      </form>
  )
}

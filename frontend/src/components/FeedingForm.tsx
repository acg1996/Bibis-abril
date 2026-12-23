import { useState } from 'react'
import { Clock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { DEFAULT_INTERVAL_MINUTES, MILK_LABELS, type MilkType, type Parent } from '../types'
import { AlarmPicker } from './AlarmPicker'

const QUICK_AMOUNTS = [30, 60, 90, 120, 150, 180]
const MILK_TYPES = (Object.entries(MILK_LABELS) as [MilkType, string][]).filter(([type]) => type !== 'Pecho')

interface FeedingFormProps {
  defaultInterval?: number | null
  parents: Parent[]
  /** Devuelve false si la toma se guardó pero no se pudieron poner las alarmas. */
  onSaved: (alarmsFor: string[]) => Promise<boolean>
}

export const FeedingForm = ({ defaultInterval, parents, onSaved }: FeedingFormProps) => {
  const [alarmsFor, setAlarmsFor] = useState<string[]>([])
  const initialInterval = String(defaultInterval || DEFAULT_INTERVAL_MINUTES)
  const [amount, setAmount] = useState('120')
  const [type, setType] = useState<MilkType>('Materna')
  const [notes, setNotes] = useState('')
  const [interval, setInterval] = useState(initialInterval)
  const [when, setWhen] = useState('') // vacío = ahora
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    if (when && new Date(when) > new Date()) {
      setMessage({ ok: false, text: 'La hora de la toma no puede ser futura.' })
      return
    }

    setSaving(true)
    setMessage(null)
    try {
      const { error } = await supabase.from('feedings').insert({
        amount_ml: Number(amount),
        milk_type: type,
        notes: notes.trim(),
        interval_minutes: Number(interval),
        ...(when && { created_at: new Date(when).toISOString() }),
      })
      if (error) throw error

      setAmount('120')
      setType('Materna')
      setNotes('')
      setInterval(initialInterval)
      setWhen('')
      setAlarmsFor([])
      const alarmsOk = await onSaved(alarmsFor)
      setMessage(alarmsOk
        ? { ok: true, text: '¡Toma registrada con éxito! 🎉' }
        : { ok: false, text: 'La toma se ha guardado, pero no la alarma. Ponla desde Inicio.' })
    } catch (error) {
      console.error('Error al guardar toma:', error)
      setMessage({ ok: false, text: 'No se pudo registrar la toma. Los datos siguen aquí: inténtalo de nuevo.' })
    } finally {
      setSaving(false)
    }
  }

  return (
        <form onSubmit={handleSubmit} className="space-y-8">
          <div className="space-y-3">
            <label htmlFor="amount" className="text-sm font-medium text-brand-muted">Cantidad (ml)</label>
            <div className="grid grid-cols-3 gap-2 mt-3">
              {QUICK_AMOUNTS.map(ml => (
                <button
                  key={ml}
                  type="button"
                  aria-pressed={Number(amount) === ml}
                  onClick={() => setAmount(String(ml))}
                  className={`choice ${Number(amount) === ml ? 'selected' : ''}`}
                >
                  {ml}
                </button>
              ))}
            </div>
            <input
              id="amount"
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={500}
              value={amount}
              onChange={e => setAmount(e.target.value)}
              className="field w-full"
              placeholder="Otra cantidad"
            />
          </div>

          <div className="space-y-3">
            <p className="text-sm font-medium text-brand-muted">Tipo de leche</p>
            <div className="flex gap-2">
              {MILK_TYPES.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={type === value}
                  onClick={() => setType(value)}
                  className={`choice flex-1 font-bold ${type === value ? 'selected' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <label htmlFor="when" className="text-sm font-medium text-brand-muted">
              Hora de la toma (vacío = ahora)
            </label>
            <input
              id="when"
              type="datetime-local"
              value={when}
              onChange={e => setWhen(e.target.value)}
              className="field w-full mt-3"
            />
          </div>

          <div className="space-y-3">
            <label htmlFor="interval" className="text-sm font-medium text-brand-muted">
              Intervalo de la próxima toma (min)
            </label>
            <div className="flex items-center gap-2 mt-3">
              <Clock size={18} className="text-brand-muted shrink-0" />
              <input
                id="interval"
                type="number"
                inputMode="numeric"
                required
                min={15}
                max={1440}
                value={interval}
                onChange={e => setInterval(e.target.value)}
                className="field flex-1 min-w-0"
              />
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-sm font-medium text-brand-muted">Alarma para la próxima toma (opcional)</p>
            <AlarmPicker
              parents={parents}
              selected={alarmsFor}
              onToggle={(id, on) => setAlarmsFor(list => on ? [...list, id] : list.filter(x => x !== id))}
            />
          </div>

          <div className="space-y-3">
            <label htmlFor="notes" className="text-sm font-medium text-brand-muted">Notas</label>
            <textarea
              id="notes"
              value={notes}
              maxLength={500}
              onChange={e => setNotes(e.target.value)}
              className="field w-full mt-3"
              placeholder="Ej: se durmió rápido..."
              rows={3}
            />
          </div>

          {message && (
            <p
              role={message.ok ? 'status' : 'alert'}
              className={`p-4 rounded-lg font-semibold animate-fade-in ${message.ok ? 'bg-green-100 text-green-800' : 'bg-red-50 text-red-700'}`}
            >
              {message.text}
            </p>
          )}

          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? 'Guardando...' : 'Registrar'}
          </button>
        </form>
  )
}

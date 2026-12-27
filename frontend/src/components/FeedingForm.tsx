import { useEffect, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { errorText, saveRow, type Saved } from '../lib/db'
import { currentBaby } from '../lib/offline'
import { supabase } from '../lib/supabase'
import { DEFAULT_INTERVAL_MINUTES, MILK_LABELS, type MilkType, type Parent } from '../types'
import { formatDuration, toLocalInput } from '../utils/dateHelpers'
import { AlarmPicker } from './AlarmPicker'
import { TimeChips } from './TimeChips'
import { t } from '../lib/i18n'

const QUICK_AMOUNTS = [30, 60, 90, 120, 150, 180]
const MILK_TYPES = (Object.entries(MILK_LABELS) as [MilkType, string][]).filter(([type]) => type !== 'Pecho')

interface FeedingFormProps {
  defaultInterval?: number | null
  parents: Parent[]
  /** Devuelve false si la toma se guardó pero no se pudieron poner las alarmas. */
  onSaved: (alarmsFor: string[], saved: Saved) => Promise<boolean>
  /** Sin Bibis Plus: se llama en vez de elegir la alarma. */
  onAlarmLocked?: () => void
}

export const FeedingForm = ({ defaultInterval, parents, onSaved, onAlarmLocked }: FeedingFormProps) => {
  const [alarmsFor, setAlarmsFor] = useState<string[]>([])
  const initialInterval = String(defaultInterval || DEFAULT_INTERVAL_MINUTES)
  // Se propone lo mismo que en el último biberón hasta que se elija otra cosa.
  const [last, setLast] = useState<{ amount_ml: number; milk_type: MilkType } | null>(null)
  const [chosenAmount, setAmount] = useState<string | null>(null)
  const [chosenType, setType] = useState<MilkType | null>(null)
  const amount = chosenAmount ?? String(last?.amount_ml ?? 120)
  const type = chosenType ?? last?.milk_type ?? 'Materna'
  const [notes, setNotes] = useState('')
  const [interval, setInterval] = useState(initialInterval)
  const [when, setWhen] = useState(() => toLocalInput(new Date()))
  const [whenTouched, setWhenTouched] = useState(false) // sin tocar = el momento de guardar
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let active = true
    void supabase.from('feedings').select('amount_ml,milk_type').eq('baby_id', currentBaby()).neq('milk_type', 'Pecho')
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => { if (active && data) setLast(data) })
    return () => { active = false }
  }, [])

  const pickTime = (value: string) => { setWhen(value); setWhenTouched(true) }
  const step = (ml: number) => setAmount(String(Math.min(500, Math.max(10, (Number(amount) || 0) + ml))))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    if (whenTouched && new Date(when) > new Date()) {
      setMessage({ ok: false, text: t('La hora de la toma no puede ser futura.') })
      return
    }

    if (!(Number(interval) >= 15 && Number(interval) <= 1440)) {
      setMessage({ ok: false, text: t('El intervalo debe estar entre 15 y 1440 minutos.') })
      return
    }

    setSaving(true)
    setMessage(null)
    try {
      const saved = await saveRow('feedings', {
        amount_ml: Number(amount),
        milk_type: type,
        notes: notes.trim(),
        interval_minutes: Number(interval),
        ...(whenTouched && { created_at: new Date(when).toISOString() }),
      })
      const alarmsOk = await onSaved(alarmsFor, saved)
      setMessage(alarmsOk
        ? { ok: true, text: t('¡Toma registrada con éxito! 🎉') }
        : { ok: false, text: t('La toma se ha guardado, pero no la alarma. Ponla desde Inicio.') })
    } catch (error) {
      console.error('Error al guardar toma:', error)
      setMessage({ ok: false, text: errorText(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <label htmlFor="amount" className="text-sm font-medium text-brand-muted">{t('Cantidad (ml)')}</label>
        <div className="flex items-center gap-3 mt-2">
          <button type="button" className="choice size-14 shrink-0 flex items-center justify-center" aria-label={t('10 ml menos')} onClick={() => step(-10)}><Minus /></button>
          <input
            id="amount"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={500}
            value={amount}
            onChange={e => setAmount(e.target.value)}
            onFocus={e => e.target.select()}
            className="field amount flex-1 min-w-0"
          />
          <button type="button" className="choice size-14 shrink-0 flex items-center justify-center" aria-label={t('10 ml más')} onClick={() => step(10)}><Plus /></button>
        </div>
        <div className="grid grid-cols-6 gap-1.5 mt-3">
          {QUICK_AMOUNTS.map(ml => (
            <button key={ml} type="button" aria-pressed={Number(amount) === ml} onClick={() => setAmount(String(ml))}
              className={`chip px-0 ${Number(amount) === ml ? 'selected' : ''}`}>{ml}</button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-sm font-medium text-brand-muted mb-2">{t('Tipo de leche')}</p>
        <div className="flex gap-2">
          {MILK_TYPES.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={type === value} onClick={() => setType(value)}
              className={`choice flex-1 font-bold ${type === value ? 'selected' : ''}`}>{label}</button>
          ))}
        </div>
      </div>

      <div>
        <label htmlFor="when" className="text-sm font-medium text-brand-muted">{t('Hora de la toma')}</label>
        <input id="when" type="datetime-local" required value={when} onChange={e => pickTime(e.target.value)} className="field w-full mt-2" />
        <TimeChips value={when} onPick={pickTime} />
      </div>

      <div>
        <p className="text-sm font-medium text-brand-muted mb-2">{t('Alarma para la próxima toma (opcional)')}</p>
        <AlarmPicker
          parents={parents}
          selected={alarmsFor}
          onToggle={(id, on) => onAlarmLocked ? onAlarmLocked() : setAlarmsFor(list => on ? [...list, id] : list.filter(x => x !== id))}
        />
      </div>

      <details>
        <summary className="font-medium text-brand-accent cursor-pointer py-2">{t('Notas e intervalo')}</summary>
        <div className="space-y-5 mt-3">
          <div>
            <label htmlFor="notes" className="text-sm font-medium text-brand-muted">{t('Notas')}</label>
            <textarea id="notes" value={notes} maxLength={500} rows={2} onChange={e => setNotes(e.target.value)}
              className="field w-full mt-2" placeholder={t('Ej: se durmió rápido...')} />
          </div>
          <div>
            <label htmlFor="interval" className="text-sm font-medium text-brand-muted">
              {t('Próxima toma, en minutos ({0})', formatDuration(Number(interval)))}
            </label>
            {/* Sin min ni max: plegado, el navegador no podría enseñar el aviso. */}
            <input id="interval" type="number" inputMode="numeric" value={interval} onChange={e => setInterval(e.target.value)} className="field w-full mt-2" />
          </div>
        </div>
      </details>

      <div className="sheet-footer">
        {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm font-medium mb-3 ${message.ok ? 'text-green-700' : 'text-red-700'}`}>{message.text}</p>}
        <button type="submit" disabled={saving} className="btn-primary w-full">{saving ? t('Guardando...') : t('Registrar')}</button>
      </div>
    </form>
  )
}

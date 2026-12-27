import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useBaby, type FormRequest } from '../lib/baby'
import { deleteRow, errorText, savedText, saveRow, type Row } from '../lib/db'
import { getEntity, type Field } from '../lib/entities'
import { milestoneKey, milestoneName } from '../lib/milestones'
import { deletePhoto, uploadPhoto, usePhotoUrl } from '../lib/photos'
import { supabase } from '../lib/supabase'
import { canTry, currentBaby } from '../lib/offline'
import { dayKey, formatWhen, toLocalInput } from '../utils/dateHelpers'
import { Sheet } from './Sheet'
import { TimeChips } from './TimeChips'
import { t } from '../lib/i18n'

type Value = string | boolean

const toInput = (field: Field, value: unknown): Value => {
  if (field.type === 'checkbox') return Boolean(value)
  if (value === null || value === undefined) return ''
  if (field.type === 'datetime') return toLocalInput(value === 'now' ? new Date() : String(value))
  if (field.type === 'date') return value === 'now' ? dayKey() : String(value)
  return String(value)
}

const toColumn = (field: Field, value: Value): unknown => {
  if (typeof value === 'boolean') return value
  const text = value.trim()
  if (text === '') return null
  if (field.type === 'number') return Number(text)
  if (field.type === 'datetime') return new Date(text).toISOString()
  return text
}

const isMilestoneName = (request: FormRequest, name: string) => request.entity === 'milestone' && name === 'detail'

/** Los hitos de la lista se guardan en castellano y se ven en el idioma de cada uno. */
const shownValue = (request: FormRequest, name: string) => {
  const value = (request.record ?? request.defaults)?.[name]
  return value && isMilestoneName(request, name) ? milestoneName(String(value)) : value
}

const Photo = ({ path }: { path: string }) => {
  const url = usePhotoUrl(path)
  return url && <img src={url} alt="" className="rounded-xl max-h-48 mt-2" />
}

export const RecordForm = ({ request, onClose }: { request: FormRequest; onClose: () => void }) => {
  const baby = useBaby()
  const { record, defaults } = request
  // La definición se fija al abrir para que un refresco no cambie el formulario a medias.
  const [entity] = useState(() => getEntity(request.entity, baby))
  const [values, setValues] = useState<Record<string, Value>>(() => Object.fromEntries(entity.fields.map(field =>
    [field.name, toInput(field, record ? shownValue(request, field.name) : shownValue(request, field.name) ?? field.initial)])))
  const [initialTime] = useState(values.started_at)
  const [photo, setPhoto] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (name: string, value: Value) => setValues(current => ({ ...current, [name]: value }))

  /** Pone el texto elegido y su fecha, sin pisar una fecha que se haya cambiado a mano. */
  const suggest = (field: Field, text: string) => {
    const options = field.suggestions?.flatMap(group => group.options) ?? []
    const [previous, next] = [values[field.name], text].map(value => options.find(option => option.value === value))
    setValues(current => ({
      ...current, [field.name]: text,
      ...(next && (current.started_at === previous?.at || current.started_at === initialTime) && { started_at: next.at }),
    }))
  }

  const validate = (): string => {
    for (const field of entity.fields) {
      const value = values[field.name]
      if (field.required && value === '') return t('Falta: {0}.', field.label.toLowerCase())
      if (field.past && value) {
        const future = field.type === 'date' ? String(value) > dayKey() : new Date(String(value)) > new Date()
        if (future) return t('{0}: no puede ser una fecha futura.', field.label)
      }
    }
    if (entity.range) {
      const [start, end] = entity.range.map(name => String(values[name]))
      if (end && end < start) return t('El final no puede ser anterior al inicio.')
    }
    if (request.entity === 'growth' && !values.weight_kg && !values.height_cm && !values.head_cm) return t('Pon al menos una medida.')
    if (request.entity === 'medication' && values.remind && !values.interval_hours) return t('Para avisar hace falta indicar cada cuántas horas.')
    return ''
  }

  const finish = async (text: string) => {
    await baby.refresh()
    baby.notify({ ok: true, text })
    onClose()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    const problem = validate()
    setError(problem)
    if (problem) return
    if (photo && !canTry()) {
      setError(t('Las fotos necesitan conexión. Guárdalo sin foto y añádela después.'))
      return
    }
    setSaving(true)
    let text = t('Guardado')
    let uploaded: string | null = null
    try {
      const row: Row = Object.fromEntries(entity.fields.map(field => [field.name, toColumn(field, values[field.name])]))
      if (request.entity === 'milestone') row.detail = milestoneKey(String(row.detail))
      if (photo) {
        uploaded = await uploadPhoto(photo)
        row.photo_path = uploaded
      }
      if (request.entity === 'profile') {
        const { error: failure } = await supabase.from('babies').update(row).eq('id', currentBaby())
        if (failure) throw failure
      } else {
        text = savedText(text, await saveRow(entity.table, record ? row : { ...entity.fixed, ...row }, record?.id))
      }
    } catch (err) {
      console.error('Error al guardar:', err)
      if (uploaded) await deletePhoto(uploaded)
      setError(errorText(err))
      setSaving(false)
      return
    }
    if (uploaded && record?.photo_path) await deletePhoto(String(record.photo_path))
    await finish(text)
  }

  const handleDelete = async () => {
    if (!record || !window.confirm(t('¿Borrar este registro? No se puede deshacer.'))) return
    setSaving(true)
    let text = t('Borrado')
    try {
      text = savedText(text, await deleteRow(entity.table, record.id))
    } catch (err) {
      console.error('Error al borrar:', err)
      setError(errorText(err))
      setSaving(false)
      return
    }
    if (record.photo_path) await deletePhoto(String(record.photo_path))
    await finish(text)
  }

  const renderField = (field: Field) => {
    const id = `campo-${field.name}`
    const value = values[field.name]
    const common = { id, required: field.required, className: 'field w-full mt-2', value: String(value) }
    if (field.type === 'checkbox') {
      return (
        <label key={field.name} className="flex items-center gap-3 font-medium">
          <input type="checkbox" className="size-5 accent-brand-accent" checked={Boolean(value)} onChange={e => set(field.name, e.target.checked)} />
          {field.label}
        </label>
      )
    }
    if (field.type === 'choice') {
      return (
        <fieldset key={field.name}>
          <legend className="text-sm font-medium text-brand-muted mb-2">{field.label}</legend>
          <div className="flex gap-2">
            {field.options?.map(option => (
              <button key={option.value} type="button" aria-pressed={value === option.value}
                onClick={() => set(field.name, option.value)}
                className={`choice flex-1 font-bold ${value === option.value ? 'selected' : ''}`}>{option.label}</button>
            ))}
          </div>
        </fieldset>
      )
    }
    return (
      <div key={field.name}>
        <label htmlFor={id} className="text-sm font-medium text-brand-muted">{field.label}</label>
        {field.suggestions && !record && !defaults?.[field.name] && (
          <select className="field w-full mt-2" aria-label={t('Elegir de la lista')} onChange={e => suggest(field, e.target.value)}
            value={field.suggestions.some(group => group.options.some(option => option.value === value)) ? String(value) : ''}>
            <option value="">{t('Elegir de la lista...')}</option>
            {field.suggestions.map(group => (
              <optgroup key={group.label} label={group.label}>
                {group.options.map(option => <option key={option.value} value={option.value}>{option.value}</option>)}
              </optgroup>
            ))}
          </select>
        )}
        {field.type === 'textarea' && (
          <textarea {...common} rows={3} maxLength={2000} placeholder={field.placeholder} onChange={e => set(field.name, e.target.value)} />
        )}
        {field.type === 'select' && (
          <select {...common} onChange={e => set(field.name, e.target.value)}>
            <option value="">{field.required ? t('Elige...') : t('Nada')}</option>
            {field.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        )}
        {field.type === 'photo' && (
          <>
            {value && !photo && <Photo path={String(value)} />}
            <input id={id} type="file" accept="image/*" className="field w-full mt-2" onChange={e => setPhoto(e.target.files?.[0] ?? null)} />
          </>
        )}
        {(field.type === 'text' || field.type === 'number' || field.type === 'date' || field.type === 'datetime') && (
          <input
            {...common}
            type={field.type === 'datetime' ? 'datetime-local' : field.type}
            inputMode={field.type === 'number' ? 'decimal' : undefined}
            step={field.type === 'number' ? 'any' : undefined}
            min={field.min}
            max={field.max}
            maxLength={field.type === 'text' ? 200 : undefined}
            placeholder={field.placeholder}
            onChange={e => set(field.name, e.target.value)}
          />
        )}
        {field.type === 'datetime' && field.initial === 'now' && !record && <TimeChips value={String(value)} onPick={time => set(field.name, time)} />}
        {field.hint && <p className="text-xs text-brand-muted mt-1">{field.hint}</p>}
      </div>
    )
  }

  const author = baby.nameOf(record?.logged_by as string | null)
  return (
    <Sheet title={entity.title} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-5">
        {entity.fields.map(renderField)}
        {record && 'saved_at' in record && (
          <p className="text-sm text-brand-muted">
            {record.saved_at
              ? author ? t('Apuntado por {0} ({1})', author, formatWhen(String(record.saved_at))) : t('Apuntado ({0})', formatWhen(String(record.saved_at)))
              : t('De este registro no se sabe cuándo se apuntó.')}
            {record.pending ? ' · ' : ''}{record.pending ? t('Sin enviar') : ''}
          </p>
        )}
        {record && request.entity !== 'profile' && (
          <button type="button" disabled={saving} onClick={() => void handleDelete()} className="w-full text-red-700 font-medium flex items-center justify-center gap-2 py-2">
            <Trash2 size={18} /> {t('Borrar')}
          </button>
        )}
        <div className="sheet-footer">
          {error && <p role="alert" className="text-sm text-red-700 font-medium mb-3">{error}</p>}
          <button type="submit" disabled={saving} className="btn-primary w-full">{saving ? t('Guardando...') : t('Guardar')}</button>
        </div>
      </form>
    </Sheet>
  )
}

import { useState } from 'react'
import { createBaby, familyError, joinBaby } from '../lib/family'
import { forgetInvitation, pendingInvitation } from '../lib/invitation'
import { dayKey } from '../utils/dateHelpers'
import { MessageText, TextField } from './Fields'
import { t } from '../lib/i18n'

export const SEXES = [{ value: 'f', label: t('Niña') }, { value: 'm', label: t('Niño') }] as const

/** Crear un bebé o unirse al que ya ha creado otra persona. */
export const BabyStart = ({ myName: knownName = '', onDone }: { myName?: string; onDone: (babyId: string) => Promise<void> }) => {
  const [code, setCode] = useState(pendingInvitation)
  const [joining, setJoining] = useState(code !== '')
  const [myName, setMyName] = useState(knownName)
  const [name, setName] = useState('')
  const [sex, setSex] = useState<'f' | 'm' | null>(null)
  const [birthDate, setBirthDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const id = joining ? await joinBaby(code, myName) : await createBaby({ name, myName, sex, birthDate: birthDate || null })
      forgetInvitation()
      await onDone(id)
    } catch (failure) {
      console.error('Error al crear o unirse:', failure)
      setError(familyError(failure))
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex gap-2">
        {[{ id: false, label: t('Nuevo bebé') }, { id: true, label: t('Tengo un código') }].map(option => (
          <button key={option.label} type="button" aria-pressed={joining === option.id} onClick={() => { setJoining(option.id); setError('') }}
            className={`choice flex-1 font-bold ${joining === option.id ? 'selected' : ''}`}>{option.label}</button>
        ))}
      </div>
      {joining ? (
        <TextField id="invitation" label={t('Código de invitación')} required autoCapitalize="characters" autoComplete="off" maxLength={20} placeholder="ABCD-EFGH-JKLM"
          value={code} onText={setCode} />
      ) : (
        <>
          <TextField id="new-baby-name" label={t('Nombre del bebé')} required maxLength={50} value={name} onText={setName} />
          <TextField id="new-baby-birth" label={t('Fecha de nacimiento (opcional)')} type="date" max={dayKey()} value={birthDate} onText={setBirthDate} />
          <fieldset>
            <legend className="text-sm font-medium text-brand-muted mb-2">{t('Para las curvas de crecimiento (opcional)')}</legend>
            <div className="flex gap-2">
              {SEXES.map(({ value, label }) => (
                <button key={value} type="button" aria-pressed={sex === value} onClick={() => setSex(sex === value ? null : value)}
                  className={`choice flex-1 font-bold ${sex === value ? 'selected' : ''}`}>{label}</button>
              ))}
            </div>
          </fieldset>
        </>
      )}
      <TextField id="my-name" label={t('Tu nombre, para saber quién apunta cada cosa')} required maxLength={30} autoComplete="given-name" value={myName} onText={setMyName} />
      <MessageText message={error ? { ok: false, text: error } : null} />
      <button type="submit" disabled={saving} className="btn-primary w-full">{saving ? t('Un momento...') : joining ? t('Unirme') : t('Empezar')}</button>
    </form>
  )
}

import { useState } from 'react'
import { Bell, KeyRound, LogOut } from 'lucide-react'
import { android } from '../lib/android'
import { changePassword, MIN_PASSWORD_LENGTH } from '../lib/auth'
import { clearChanges, getChanges } from '../lib/offline'
import { unsubscribePush, type Push } from '../lib/push'
import { isIPhone } from '../lib/iphoneClock'
import { supabase } from '../lib/supabase'
import { AndroidAlarm, IPhoneClock } from './AlarmSettings'
import { DeleteAccount } from './DeleteAccount'
import { t } from '../lib/i18n'

const PUSH_TEXT: Record<Push['status'], string> = {
  loading: t('Comprobando...'),
  unsupported: t('En iPhone, añade Bibis a la pantalla de inicio y ábrela desde su icono.'),
  denied: t('Bloqueados: permite las notificaciones de Bibis en los ajustes del dispositivo.'),
  off: t('Desactivados en este dispositivo.'),
  on: t('Activados en este dispositivo, también con Bibis cerrada.'),
}

export const AccountSettings = ({ name, email, push }: { name: string; email: string; push: Push }) => {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const handlePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    if (next !== repeat) {
      setMessage({ ok: false, text: t('Las contraseñas nuevas no coinciden.') })
      return
    }
    setSaving(true)
    setMessage(null)
    const error = await changePassword(email, current, next)
    setSaving(false)
    if (error) {
      setMessage({ ok: false, text: error })
      return
    }
    setCurrent('')
    setNext('')
    setRepeat('')
    setMessage({ ok: true, text: t('Contraseña cambiada.') })
  }

  const handleSignOut = async () => {
    if (getChanges().length > 0 && !window.confirm(t('Hay cambios sin enviar en este móvil y se perderán. ¿Cerrar sesión?'))) return
    // Al salir, este dispositivo deja de recibir los avisos de este usuario.
    await unsubscribePush().catch(() => {})
    await supabase.auth.signOut({ scope: 'local' })
    clearChanges()
  }

  const fields = [
    { id: 'current-password', label: t('Contraseña actual'), value: current, set: setCurrent, auto: 'current-password', min: undefined },
    { id: 'new-password', label: t('Contraseña nueva'), value: next, set: setNext, auto: 'new-password', min: MIN_PASSWORD_LENGTH },
    { id: 'repeat-password', label: t('Repite la contraseña nueva'), value: repeat, set: setRepeat, auto: 'new-password', min: MIN_PASSWORD_LENGTH },
  ]

  return (
    <div className="space-y-5">
      <AndroidAlarm />
      {!android && <section className="card space-y-4">
        <h2 className="text-xl font-bold text-brand-text flex items-center gap-2"><Bell size={20} /> {t('Avisos')}</h2>
        <p className="text-sm text-brand-muted" role="status">{push.message || PUSH_TEXT[push.status]}</p>
        {push.status === 'off' && (
          <button className="btn-primary w-full" onClick={() => void push.enable()}>{t('Activar avisos')}</button>
        )}
        {push.status === 'on' && (
          <div className="flex gap-2">
            <button className="btn-primary flex-1" onClick={() => void push.test()}>{t('Probar')}</button>
            <button className="btn-secondary flex-1" onClick={() => void push.disable()}>{t('Desactivar')}</button>
          </div>
        )}
      </section>}
      {isIPhone && <IPhoneClock />}

      <form className="card space-y-4" onSubmit={handlePassword}>
        <h2 className="text-xl font-bold text-brand-text flex items-center gap-2"><KeyRound size={20} /> {t('Contraseña de {0}', name)}</h2>
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        {fields.map(field => (
          <div key={field.id}>
            <label htmlFor={field.id} className="text-sm font-medium text-brand-muted">{field.label}</label>
            <input
              id={field.id}
              type="password"
              required
              minLength={field.min}
              maxLength={60}
              autoComplete={field.auto}
              value={field.value}
              onChange={e => field.set(e.target.value)}
              className="field w-full mt-2"
            />
          </div>
        ))}
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={`text-sm font-medium ${message.ok ? 'text-green-700' : 'text-red-700'}`}>
            {message.text}
          </p>
        )}
        <button type="submit" disabled={saving} className="btn-primary w-full">
          {saving ? t('Cambiando...') : t('Cambiar contraseña')}
        </button>
      </form>

      <button className="btn-secondary w-full flex items-center justify-center gap-2" onClick={() => void handleSignOut()}>
        <LogOut size={18} /> {t('Cerrar sesión de {0}', name)}
      </button>
      <DeleteAccount />
    </div>
  )
}

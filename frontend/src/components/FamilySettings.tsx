import { useState } from 'react'
import { Share2, Sparkles, Users } from 'lucide-react'
import { useBaby } from '../lib/baby'
import { manage } from '../lib/billing'
import { createInvitation, deleteBaby, familyError, leaveBaby, removeMember, renameMe } from '../lib/family'
import { invitationLink } from '../lib/invitation'
import { formatDay, dayKey } from '../utils/dateHelpers'
import { MessageText, TextField, type Message } from './Fields'
import { t } from '../lib/i18n'

export const FamilySettings = () => {
  const { baby, user, babyName, reloadFamily } = useBaby()
  const [myName, setMyName] = useState(user.name)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)
  const owner = baby.members.find(member => member.user_id === user.user_id)?.role === 'owner'

  const run = async (action: () => Promise<unknown>, done = '') => {
    if (busy) return
    setBusy(true)
    setMessage(null)
    try {
      await action()
      if (done) setMessage({ ok: true, text: done })
    } catch (error) {
      console.error('Error en la familia:', error)
      setMessage({ ok: false, text: familyError(error) })
    }
    setBusy(false)
  }

  const share = () => {
    const text = t('Únete a Bibis para apuntar las cosas de {0}. Código: {1}', babyName, code)
    const url = invitationLink(code)
    if (typeof navigator.share === 'function') return navigator.share({ text, url }).catch(() => {})
    return navigator.clipboard.writeText(`${text}\n${url}`).then(() => setMessage({ ok: true, text: t('Copiado. Pégalo en un mensaje.') }))
  }

  const alone = baby.members.length === 1

  return (
    <section className="card space-y-4">
      <h2 className="text-xl font-bold text-brand-text flex items-center gap-2"><Users size={20} /> {t('Familia de {0}', babyName)}</h2>
      <ul className="space-y-2">
        {baby.members.map(member => (
          <li key={member.user_id} className="row">
            <span className="flex-1 min-w-0 font-bold truncate">{member.name}</span>
            <span className="text-sm text-brand-muted">{member.user_id === user.user_id ? t('Tú') : member.role === 'owner' ? t('Administra') : ''}</span>
            {owner && member.user_id !== user.user_id && (
              <button className="btn-small btn-quiet" disabled={busy} aria-label={t('Quitar a {0}', member.name)} onClick={() => {
                if (window.confirm(t('{0} dejará de ver y apuntar las cosas de {1}. ¿Continuar?', member.name, babyName))) {
                  void run(async () => { await removeMember(baby.id, member.user_id); await reloadFamily() })
                }
              }}>{t('Quitar')}</button>
            )}
          </li>
        ))}
      </ul>

      {code ? (
        <div className="p-4 rounded-xl bg-brand-soft text-brand-soft-text text-center space-y-3">
          <p className="text-2xl font-bold tracking-wider select-all">{code}</p>
          <p className="text-sm">{t('Vale para una persona durante 7 días. Quien lo use verá todos los datos de {0}.', babyName)}</p>
          <button className="btn-primary w-full flex items-center justify-center gap-2" onClick={() => void share()}><Share2 size={18} /> {t('Enviar invitación')}</button>
        </div>
      ) : owner
        ? <button className="btn-primary w-full" disabled={busy} onClick={() => void run(async () => setCode(await createInvitation(baby.id)))}>{t('Invitar a alguien')}</button>
        : <p className="text-sm text-brand-muted">{t('Para invitar a alguien, pídeselo a quien administra.')}</p>}

      <form className="flex items-end gap-2" onSubmit={e => {
        e.preventDefault()
        void run(async () => { await renameMe(baby.id, user.user_id, myName.trim()); await reloadFamily() }, t('Nombre cambiado.'))
      }}>
        <div className="flex-1 min-w-0"><TextField id="member-name" label={t('Tu nombre')} required maxLength={30} value={myName} onText={setMyName} /></div>
        <button className="btn-small mb-1" disabled={busy || myName.trim() === user.name || !myName.trim()}>{t('Cambiar')}</button>
      </form>
      <MessageText message={message} />

      <details>
        <summary className="text-sm font-medium text-brand-muted cursor-pointer py-3">{owner ? t('Salir o borrar') : t('Salir')}</summary>
        <div className="space-y-2 mt-2">
          {!alone && (
            <button className="btn-secondary w-full" disabled={busy} onClick={() => {
              if (window.confirm(t('Dejarás de ver los datos de {0}. El resto de la familia los conserva. ¿Salir?', babyName))) {
                void run(async () => { await leaveBaby(baby, user.user_id); await reloadFamily() })
              }
            }}>{t('Salir de esta familia')}</button>
          )}
          {owner && (
            <button className="w-full min-h-11 text-red-700 font-medium" disabled={busy} onClick={() => {
              if (window.confirm(t('Se borrará todo lo apuntado de {0}, con sus fotos, para toda la familia. No se puede deshacer. ¿Borrar?', babyName))) {
                void run(async () => { await deleteBaby(baby.id); await reloadFamily() })
              }
            }}>{t('Borrar a {0} y todos sus datos', babyName)}</button>
          )}
        </div>
      </details>
    </section>
  )
}

export const PlanSettings = () => {
  const { plus, family, openPlus } = useBaby()
  const [error, setError] = useState<string | null>(null)
  const { subscription } = family
  const until = subscription && formatDay(dayKey(subscription.paid_until))
  return (
    <section className="card space-y-4">
      <h2 className="text-xl font-bold text-brand-text flex items-center gap-2"><Sparkles size={20} /> {t('Tu plan')}</h2>
      <p>{plus ? t('Tenéis Bibis Plus.') : t('Tenéis el plan gratis: tomas, pañales, sueño, baños, vitamina D, citas y avisos.')}</p>
      {subscription ? (
        <>
          <p className="text-sm text-brand-muted">
            {subscription.status === 'canceled' ? t('Cancelado: lo tienes hasta el {0}.', until) : t('Se renueva el {0}.', until)}
          </p>
          <button className="btn-secondary w-full" onClick={() => void manage(subscription.provider).then(setError)}>{t('Gestionar la suscripción')}</button>
        </>
      ) : plus
        ? <p className="text-sm text-brand-muted">{t('Lo paga otra persona de la familia.')}</p>
        : <button className="btn-primary w-full" onClick={() => openPlus()}>{t('Ver Bibis Plus')}</button>}
      <MessageText message={error ? { ok: false, text: error } : null} />
    </section>
  )
}

import { useState } from 'react'
import { signIn } from '../lib/auth'
import { useBaby } from '../lib/baby'
import { deleteAccount, familyError } from '../lib/family'
import { clearChanges } from '../lib/offline'
import { unsubscribePush } from '../lib/push'
import { supabase } from '../lib/supabase'
import { MessageText, TextField } from './Fields'
import { Sheet } from './Sheet'
import { t } from '../lib/i18n'

export const DeleteAccount = () => {
  const { family, user } = useBaby()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const alone = family.babies.filter(baby => baby.members.length === 1).map(baby => baby.name)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (deleting) return
    setDeleting(true)
    const wrong = await signIn(user.email, password)
    if (wrong) {
      setError(wrong)
      setDeleting(false)
      return
    }
    try {
      await unsubscribePush().catch(() => {})
      await deleteAccount(family)
      clearChanges()
      await supabase.auth.signOut({ scope: 'local' })
    } catch (failure) {
      console.error('Error al borrar la cuenta:', failure)
      setError(familyError(failure))
      setDeleting(false)
    }
  }

  return (
    <>
      <button className="w-full min-h-11 text-red-700 font-medium" onClick={() => setOpen(true)}>{t('Borrar mi cuenta')}</button>
      {open && (
        <Sheet title={t('Borrar mi cuenta')} onClose={() => setOpen(false)}>
          <form className="space-y-5" onSubmit={handleSubmit}>
            <p>{t('Se borrará tu cuenta para siempre. Antes puedes guardar una copia desde Ajustes.')}</p>
            {alone.length > 0 && <p className="font-bold">{t('También se borrará todo lo apuntado de {0}, porque no hay nadie más en su familia.', alone.join(', '))}</p>}
            {alone.length < family.babies.length && <p>{t('Lo que compartes con otras personas lo conservan ellas, sin tu nombre.')}</p>}
            {family.subscription && <p className="font-bold">{t('Cancela antes la suscripción en Tu plan: borrar la cuenta no la cancela y se seguiría cobrando.')}</p>}
            <TextField id="delete-password" label={t('Escribe tu contraseña para confirmar')} type="password" autoComplete="current-password" required value={password} onText={setPassword} />
            <MessageText message={error ? { ok: false, text: error } : null} />
            <button type="submit" disabled={deleting} className="btn-primary w-full">{deleting ? t('Borrando...') : t('Borrar para siempre')}</button>
          </form>
        </Sheet>
      )}
    </>
  )
}

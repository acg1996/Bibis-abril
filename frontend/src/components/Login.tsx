import { useState } from 'react'
import { askNewPassword, confirmEmail, MIN_PASSWORD_LENGTH, needsConfirmation, resendCode, setNewPassword, signIn, signUp } from '../lib/auth'
import { MessageText, TextField, type Message } from './Fields'
import { LanguagePicker } from './LanguagePicker'
import { t } from '../lib/i18n'

const LAST_EMAIL = 'bibis-last-email'

type Step = 'enter' | 'create' | 'confirm' | 'forgot' | 'reset'

const STEPS: Record<Step, { title: string; button: string }> = {
  enter: { title: t('Entra con tu correo'), button: t('Entrar') },
  create: { title: t('Crea tu cuenta'), button: t('Crear cuenta') },
  confirm: { title: t('Confirma tu correo'), button: t('Confirmar') },
  forgot: { title: t('Recupera tu contraseña'), button: t('Enviar el código') },
  reset: { title: t('Pon una contraseña nueva'), button: t('Guardar y entrar') },
}

const legal = (page: string) => `${import.meta.env.BASE_URL}legal/${page}.html`

export const Login = () => {
  const [step, setStep] = useState<Step>('enter')
  const [email, setEmail] = useState(() => localStorage.getItem(LAST_EMAIL) ?? '')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)

  const go = (next: Step, text = '') => {
    setStep(next)
    setCode('')
    setMessage(text ? { ok: true, text } : null)
  }

  const address = email.trim()
  const actions: Record<Step, () => Promise<string | null>> = {
    enter: () => signIn(address, password),
    create: () => signUp(address, password),
    confirm: () => confirmEmail(address, code.trim()),
    forgot: () => askNewPassword(address),
    reset: () => setNewPassword(address, code.trim(), password),
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setLoading(true)
    setMessage(null)
    const error = await actions[step]()
    setLoading(false)
    if (step === 'enter' && needsConfirmation(error)) {
      void resendCode(address)
      go('confirm', t('Te hemos enviado un código nuevo para confirmar el correo.'))
      return
    }
    if (error) {
      setMessage({ ok: false, text: error })
      if (step === 'enter') setPassword('')
      return
    }
    localStorage.setItem(LAST_EMAIL, address)
    // No se dice si el correo ya tenía cuenta: sería dar pistas a un extraño.
    if (step === 'create') go('confirm', t('Te hemos enviado un código. Si no llega, mira en el correo no deseado o prueba a entrar: quizá ya tenías cuenta.'))
    if (step === 'forgot') {
      setPassword('')
      go('reset', t('Si ese correo tiene cuenta, te llegará un código.'))
    }
  }

  const isNew = step === 'create' || step === 'reset'
  const link = (next: Step, text: string) => <button type="button" className="min-h-11 text-brand-accent font-medium" onClick={() => go(next)}>{text}</button>

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-6 p-4">
      <form onSubmit={handleSubmit} className="card w-full max-w-sm space-y-6">
        <div className="text-center">
          <h1 className="text-4xl font-bold text-brand-text">Bibis</h1>
          <p className="text-brand-muted mt-2">{STEPS[step].title}</p>
        </div>
        <MessageText message={message?.ok ? message : null} />
        <TextField id="email" label={t('Correo')} type="email" autoComplete="username" required value={email} onText={setEmail}
          readOnly={step === 'confirm' || step === 'reset'} />
        {(step === 'confirm' || step === 'reset') && (
          <TextField id="code" label={t('Código del correo')} inputMode="numeric" autoComplete="one-time-code" required maxLength={10} value={code} onText={setCode} />
        )}
        {(step === 'enter' || isNew) && (
          <TextField id="password" label={isNew ? t('Contraseña (mínimo {0} caracteres)', MIN_PASSWORD_LENGTH) : t('Contraseña')} type="password"
            autoComplete={isNew ? 'new-password' : 'current-password'} required minLength={isNew ? MIN_PASSWORD_LENGTH : undefined} maxLength={60}
            value={password} onText={setPassword} />
        )}
        {step === 'create' && (
          <div className="space-y-3 text-sm">
            <label className="flex items-start gap-3">
              <input type="checkbox" id="accept" required className="size-5 shrink-0 accent-brand-accent" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
              <span>{t('Soy mayor de edad, acepto las condiciones y doy permiso para guardar los datos de salud que apunte de mi bebé.')}</span>
            </label>
            <p className="flex gap-4">
              <a className="underline" href={legal('condiciones')} target="_blank" rel="noopener">{t('Condiciones')}</a>
              <a className="underline" href={legal('privacidad')} target="_blank" rel="noopener">{t('Privacidad')}</a>
            </p>
          </div>
        )}
        <MessageText message={message?.ok ? null : message} />
        <button type="submit" disabled={loading} className="btn-primary w-full">{loading ? t('Un momento...') : STEPS[step].button}</button>
        <div className="flex flex-col items-center text-sm">
          {step === 'enter' && link('create', t('Crear una cuenta gratis'))}
          {step === 'enter' && link('forgot', t('He olvidado la contraseña'))}
          {step === 'confirm' && (
            <button type="button" className="min-h-11 text-brand-accent font-medium" onClick={() => void resendCode(address).then(error =>
              setMessage(error ? { ok: false, text: error } : { ok: true, text: t('Código enviado otra vez.') }))}>{t('Enviar otro código')}</button>
          )}
          {step !== 'enter' && link('enter', t('Volver a entrar'))}
        </div>
      </form>
      <LanguagePicker />
    </main>
  )
}

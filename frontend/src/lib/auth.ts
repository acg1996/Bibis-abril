import type { AuthError } from '@supabase/supabase-js'
import { language, t } from './i18n'
import { supabase } from './supabase'

export const MIN_PASSWORD_LENGTH = 8
export const TERMS_VERSION = '2026-12-borrador'

type Result = Promise<string | null>

const message = (error: AuthError | null) => {
  if (!error) return null
  switch (error.code) {
    case 'invalid_credentials': return t('El correo o la contraseña no son correctos.')
    case 'email_not_confirmed': return t('Falta confirmar el correo con el código que te enviamos.')
    case 'otp_expired': return t('El código no es correcto o ha caducado.')
    case 'weak_password': return t('Esa contraseña es muy fácil de adivinar. Elige otra.')
    case 'same_password': return t('La contraseña nueva es igual que la actual.')
    case 'email_address_invalid': return t('Ese correo no es válido.')
  }
  if (error.status === 429) return t('Demasiados intentos. Espera unos minutos.')
  console.error('Error de la cuenta:', error)
  return t('No se pudo conectar. Inténtalo de nuevo.')
}

// Se confirma con un código y no con un enlace: el enlace se abriría en el navegador, fuera de la app instalada.

export const needsConfirmation = (error: string | null) => error === t('Falta confirmar el correo con el código que te enviamos.')

/** Todas devuelven un mensaje de error, o null si ha ido bien. */
export const signIn = async (email: string, password: string): Result =>
  message((await supabase.auth.signInWithPassword({ email, password })).error)

/** Guarda cuándo y qué versión se aceptó: hay que poder demostrarlo. */
export const signUp = async (email: string, password: string): Result => message((await supabase.auth.signUp({
  email, password, options: { data: { terms: TERMS_VERSION, terms_at: new Date().toISOString(), language } },
})).error)

export const confirmEmail = async (email: string, token: string): Result =>
  message((await supabase.auth.verifyOtp({ email, token, type: 'signup' })).error)

export const resendCode = async (email: string): Result => message((await supabase.auth.resend({ type: 'signup', email })).error)

export const askNewPassword = async (email: string): Result => message((await supabase.auth.resetPasswordForEmail(email)).error)

export const setNewPassword = async (email: string, token: string, password: string): Result => {
  const { error } = await supabase.auth.verifyOtp({ email, token, type: 'recovery' })
  return message(error ?? (await supabase.auth.updateUser({ password })).error)
}

export async function changePassword(email: string, current: string, next: string): Result {
  const { error: wrong } = await supabase.auth.signInWithPassword({ email, password: current })
  if (wrong) return wrong.code === 'invalid_credentials' ? t('La contraseña actual no es correcta.') : message(wrong)
  const { error } = await supabase.auth.updateUser({ password: next })
  if (error) return message(error)
  // Cierra la sesión en los demás dispositivos que usaban la contraseña anterior.
  await supabase.auth.signOut({ scope: 'others' })
  return null
}

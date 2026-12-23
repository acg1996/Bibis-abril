import type { AuthError } from '@supabase/supabase-js'
import { supabase } from './supabase'

export const MIN_PASSWORD_LENGTH = 4

// Supabase exige al menos 6 caracteres; el prefijo permite usar claves de 4. No añade seguridad.
const toSupabasePassword = (password: string) => `bibis-${password}`

const WRONG_LOGIN = 'El correo o la contraseña no son correctos.'

const authMessage = (error: AuthError) => {
  if (error.code === 'invalid_credentials') return WRONG_LOGIN
  if (error.status === 429) return 'Demasiados intentos. Espera unos minutos.'
  return 'No se pudo conectar. Inténtalo de nuevo.'
}

/** Devuelve un mensaje de error, o null si ha ido bien. */
export async function signIn(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email, password: toSupabasePassword(password) })
  return error ? authMessage(error) : null
}

export async function changePassword(email: string, current: string, next: string): Promise<string | null> {
  const wrong = await signIn(email, current)
  if (wrong) return wrong === WRONG_LOGIN ? 'La contraseña actual no es correcta.' : wrong
  const { error } = await supabase.auth.updateUser({ password: toSupabasePassword(next) })
  if (error) {
    return error.code === 'same_password'
      ? 'La contraseña nueva es igual que la actual.'
      : 'No se pudo cambiar la contraseña. Inténtalo de nuevo.'
  }
  // Cierra la sesión en los demás dispositivos que usaban la contraseña anterior.
  await supabase.auth.signOut({ scope: 'others' })
  return null
}

import { createClient, type User } from '@supabase/supabase-js'

// La sesión se guarda en el dispositivo para no pedir la contraseña cada vez.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  { auth: { detectSessionInUrl: false } },
)

/**
 * Usuario de la sesión guardada en el móvil, sin esperar a la red.
 * Sin conexión no se puede renovar la sesión, pero la app debe abrirse igual.
 */
export const storedUser = (): User | null => {
  const { storageKey } = supabase.auth as unknown as { storageKey: string }
  try {
    return (JSON.parse(localStorage.getItem(storageKey) ?? 'null') as { user?: User } | null)?.user ?? null
  } catch {
    return null
  }
}

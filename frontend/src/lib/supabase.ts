import { createClient } from '@supabase/supabase-js'

// La app no tiene inicio de sesión: no hace falta guardar ni renovar sesiones.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
)

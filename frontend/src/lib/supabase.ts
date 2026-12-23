import { createClient } from '@supabase/supabase-js'

// La sesión se guarda en el dispositivo para no pedir la contraseña cada vez.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  { auth: { detectSessionInUrl: false } },
)

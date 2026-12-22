import { createClient, SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey)

// Helper para manejar errores de Supabase con logging
export function handleError(error: any): void {
  console.error('Supabase error:', {
    message: error.message,
    code: error.code,
    details: error.details
  })
}

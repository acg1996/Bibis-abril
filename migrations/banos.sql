-- Permite apuntar los baños.
-- Ejecutar en Supabase > SQL Editor antes de publicar esta versión. Se puede repetir y no cambia ningún dato.
BEGIN;

ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_kind_check;
ALTER TABLE public.events ADD CONSTRAINT events_kind_check
  CHECK (kind IN ('diaper', 'sleep', 'bath', 'medicine', 'temperature', 'symptom', 'growth', 'milestone'));

COMMIT;

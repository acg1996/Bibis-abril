-- Cuándo se apuntó cada registro y cuándo se hizo la última copia de seguridad.
-- Ejecutar en Supabase > SQL Editor antes de publicar esta versión. Se puede repetir y no cambia ningún dato.
BEGIN;

-- Primero la columna y después el valor por defecto: lo ya apuntado queda vacío, porque no se sabe cuándo se guardó.
ALTER TABLE public.feedings ADD COLUMN IF NOT EXISTS saved_at timestamptz;
ALTER TABLE public.feedings ALTER COLUMN saved_at SET DEFAULT now();
ALTER TABLE public.vitamin_d ADD COLUMN IF NOT EXISTS saved_at timestamptz;
ALTER TABLE public.vitamin_d ALTER COLUMN saved_at SET DEFAULT now();
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS saved_at timestamptz;
ALTER TABLE public.events ALTER COLUMN saved_at SET DEFAULT now();

ALTER TABLE public.settings ADD COLUMN IF NOT EXISTS last_backup_at timestamptz;

COMMIT;
NOTIFY pgrst, 'reload schema';

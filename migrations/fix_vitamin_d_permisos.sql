-- Da a la app (clave pública, rol anon) acceso a vitamin_d.
-- Corrige: 42501 "permission denied for table vitamin_d".
-- Ejecutar completo en Supabase > SQL Editor. Se puede repetir sin problema.
BEGIN;

-- La app solo lee y añade registros; no se concede modificar ni borrar.
GRANT SELECT, INSERT ON public.vitamin_d TO anon;

ALTER TABLE public.vitamin_d ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vitamin_d_select_all ON public.vitamin_d;
CREATE POLICY vitamin_d_select_all ON public.vitamin_d
  FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS vitamin_d_insert ON public.vitamin_d;
CREATE POLICY vitamin_d_insert ON public.vitamin_d
  FOR INSERT TO anon WITH CHECK (true);

COMMIT;

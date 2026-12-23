-- PASO 3: cierra el acceso sin contraseña a los datos de Abril.
-- Ejecutar SOLO al publicar la versión con inicio de sesión: la web antigua deja de funcionar.
BEGIN;

-- Quita todas las reglas anteriores, conserva solo las de los padres (login_1_preparar.sql).
DO $$
DECLARE p record;
BEGIN
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE 'padres\_%'
      AND tablename IN ('feedings', 'settings', 'vitamin_d')) < 7 THEN
    RAISE EXCEPTION 'Ejecuta antes login_1_preparar.sql';
  END IF;
  FOR p IN SELECT tablename, policyname FROM pg_policies
           WHERE schemaname = 'public' AND tablename IN ('feedings', 'settings', 'vitamin_d')
             AND policyname NOT LIKE 'padres\_%'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
  END LOOP;
END $$;

REVOKE ALL ON public.feedings, public.settings, public.vitamin_d FROM PUBLIC, anon;

ALTER TABLE public.feedings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vitamin_d ENABLE ROW LEVEL SECURITY;

COMMIT;

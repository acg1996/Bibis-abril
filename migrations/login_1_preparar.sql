-- PASO 1: usuarios, alarmas y avisos. Ejecutar completo en Supabase > SQL Editor.
-- Antes hay que crear los dos usuarios en Authentication > Users (ver PUBLICAR_LOGIN_Y_AVISOS.md).
-- La web publicada sigue funcionando igual después de este paso. Se puede repetir.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

BEGIN;

-- ---------- Padres autorizados ----------
CREATE TABLE IF NOT EXISTS public.parents (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL UNIQUE
);

-- Se reconocen por el principio del correo, para no publicar los correos en GitHub.
-- Si hay más de un candidato no se elige ninguno: podría ser la cuenta de un extraño.
DO $$
BEGIN
  IF (SELECT count(*) FROM auth.users WHERE email ILIKE 'albert%') <> 1
     OR (SELECT count(*) FROM auth.users WHERE email ILIKE 'naomi%') <> 1 THEN
    RAISE EXCEPTION 'En Authentication > Users debe haber exactamente un correo que empiece por albert y uno por naomi. Corrígelo y repite.';
  END IF;
END $$;

INSERT INTO public.parents (user_id, name)
SELECT u.id, v.name
FROM (VALUES ('albert%', 'Albert'), ('naomi%', 'Naomi')) AS v(pattern, name)
JOIN auth.users u ON u.email ILIKE v.pattern
ON CONFLICT (name) DO UPDATE SET user_id = EXCLUDED.user_id;

-- Tener cuenta no basta: solo entran los usuarios de la tabla parents.
CREATE OR REPLACE FUNCTION public.is_parent() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.parents p WHERE p.user_id = auth.uid()) $$;
REVOKE ALL ON FUNCTION public.is_parent() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_parent() TO authenticated;

-- ---------- Alarmas para la próxima toma ----------
-- Van unidas a la última toma: al registrar otra, la alarma anterior deja de contar.
CREATE TABLE IF NOT EXISTS public.alarms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feeding_id uuid NOT NULL REFERENCES public.feedings(id) ON DELETE CASCADE,
  for_user uuid NOT NULL REFERENCES public.parents(user_id) ON DELETE CASCADE,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.parents(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz,
  UNIQUE (feeding_id, for_user)
);

-- ---------- Dispositivos con avisos activados ----------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  endpoint text PRIMARY KEY CHECK (endpoint LIKE 'https://%'),
  user_id uuid NOT NULL REFERENCES public.parents(user_id) ON DELETE CASCADE,
  p256dh text NOT NULL,
  auth_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- Permisos para los padres ----------
ALTER TABLE public.parents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alarms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.parents, public.alarms, public.push_subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.parents TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.alarms TO authenticated;
GRANT UPDATE (acknowledged_at) ON public.alarms TO authenticated;
GRANT SELECT, DELETE ON public.push_subscriptions TO authenticated;
GRANT SELECT, INSERT ON public.feedings, public.vitamin_d TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.settings TO authenticated;

DROP POLICY IF EXISTS padres_select ON public.parents;
CREATE POLICY padres_select ON public.parents FOR SELECT TO authenticated USING ((SELECT public.is_parent()));

DROP POLICY IF EXISTS padres_select ON public.alarms;
CREATE POLICY padres_select ON public.alarms FOR SELECT TO authenticated USING ((SELECT public.is_parent()));
DROP POLICY IF EXISTS padres_insert ON public.alarms;
CREATE POLICY padres_insert ON public.alarms FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_parent()) AND created_by = (SELECT auth.uid()));
DROP POLICY IF EXISTS padres_delete ON public.alarms;
CREATE POLICY padres_delete ON public.alarms FOR DELETE TO authenticated USING ((SELECT public.is_parent()));
DROP POLICY IF EXISTS padres_parar ON public.alarms;
CREATE POLICY padres_parar ON public.alarms FOR UPDATE TO authenticated
  USING (for_user = (SELECT auth.uid())) WITH CHECK (for_user = (SELECT auth.uid()));

DROP POLICY IF EXISTS propio_select ON public.push_subscriptions;
CREATE POLICY propio_select ON public.push_subscriptions FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS propio_delete ON public.push_subscriptions;
CREATE POLICY propio_delete ON public.push_subscriptions FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS padres_select ON public.feedings;
CREATE POLICY padres_select ON public.feedings FOR SELECT TO authenticated USING ((SELECT public.is_parent()));
DROP POLICY IF EXISTS padres_insert ON public.feedings;
CREATE POLICY padres_insert ON public.feedings FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_parent()));

DROP POLICY IF EXISTS padres_select ON public.vitamin_d;
CREATE POLICY padres_select ON public.vitamin_d FOR SELECT TO authenticated USING ((SELECT public.is_parent()));
DROP POLICY IF EXISTS padres_insert ON public.vitamin_d;
CREATE POLICY padres_insert ON public.vitamin_d FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_parent()));

DROP POLICY IF EXISTS padres_select ON public.settings;
CREATE POLICY padres_select ON public.settings FOR SELECT TO authenticated USING ((SELECT public.is_parent()));
DROP POLICY IF EXISTS padres_insert ON public.settings;
CREATE POLICY padres_insert ON public.settings FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_parent()));
DROP POLICY IF EXISTS padres_update ON public.settings;
CREATE POLICY padres_update ON public.settings FOR UPDATE TO authenticated
  USING ((SELECT public.is_parent())) WITH CHECK ((SELECT public.is_parent()));

-- ---------- Configuración privada de los avisos ----------
-- Las claves se generan solas aquí y en la función; nadie tiene que copiarlas.
CREATE SCHEMA IF NOT EXISTS bibis_private;
REVOKE ALL ON SCHEMA bibis_private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS bibis_private.push_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  cron_secret text NOT NULL DEFAULT gen_random_uuid()::text || gen_random_uuid()::text,
  vapid_public text,
  vapid_private text
);
INSERT INTO bibis_private.push_config DEFAULT VALUES ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS bibis_private.push_deliveries (
  feeding_id uuid NOT NULL REFERENCES public.feedings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.parents(user_id) ON DELETE CASCADE,
  attempts int NOT NULL,
  last_sent_at timestamptz NOT NULL,
  PRIMARY KEY (feeding_id, user_id)
);

-- Llama a la función "avisos" con el secreto que la protege.
CREATE OR REPLACE FUNCTION bibis_private.call_avisos(payload jsonb) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT net.http_post(
    url := 'https://hqjntxhjygjhchexihqw.supabase.co/functions/v1/avisos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-avisos-secret', c.cron_secret),
    body := payload,
    timeout_milliseconds := 20000
  ) FROM bibis_private.push_config c;
$$;

-- Cada minuto: solo llama si hay una toma pendiente (hasta 30 min después) o faltan las claves.
CREATE OR REPLACE FUNCTION bibis_private.check_due() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  due timestamptz;
BEGIN
  SELECT f.created_at + make_interval(mins => COALESCE(NULLIF(f.interval_minutes, 0), 120)::int) INTO due
  FROM public.feedings f ORDER BY f.created_at DESC LIMIT 1;
  IF EXISTS (SELECT 1 FROM bibis_private.push_config c WHERE c.vapid_public IS NULL)
     OR (now() BETWEEN due AND due + interval '30 minutes'
         AND EXISTS (SELECT 1 FROM public.push_subscriptions)) THEN
    PERFORM bibis_private.call_avisos('{}'::jsonb);
  END IF;
END $$;

-- Devuelve a quién avisar ahora y lo anota, para no repetir.
-- Aviso normal: una vez. Con alarma: cada minuto, hasta 5 veces o hasta que se pare.
CREATE OR REPLACE FUNCTION public.claim_due_notifications()
RETURNS TABLE (endpoint text, p256dh text, auth_key text, is_alarm boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  feeding uuid;
  due timestamptz;
BEGIN
  SELECT f.id, f.created_at + make_interval(mins => COALESCE(NULLIF(f.interval_minutes, 0), 120)::int)
  INTO feeding, due FROM public.feedings f ORDER BY f.created_at DESC LIMIT 1;
  IF feeding IS NULL OR now() NOT BETWEEN due AND due + interval '30 minutes' THEN RETURN; END IF;

  RETURN QUERY
  WITH claimed AS (
    INSERT INTO bibis_private.push_deliveries AS d (feeding_id, user_id, attempts, last_sent_at)
    SELECT feeding, p.user_id, 1, now() FROM public.parents p
    WHERE EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = p.user_id)
    ON CONFLICT (feeding_id, user_id) DO UPDATE SET attempts = d.attempts + 1, last_sent_at = now()
    WHERE d.attempts < 5 AND d.last_sent_at < now() - interval '50 seconds'
      AND EXISTS (SELECT 1 FROM public.alarms a
                  WHERE a.feeding_id = d.feeding_id AND a.for_user = d.user_id AND a.acknowledged_at IS NULL)
    RETURNING d.user_id
  )
  SELECT s.endpoint, s.p256dh, s.auth_key,
         EXISTS (SELECT 1 FROM public.alarms a
                 WHERE a.feeding_id = feeding AND a.for_user = c.user_id AND a.acknowledged_at IS NULL)
  FROM claimed c JOIN public.push_subscriptions s ON s.user_id = c.user_id;
END $$;

CREATE OR REPLACE FUNCTION public.get_push_config()
RETURNS TABLE (cron_secret text, vapid_public text, vapid_private text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT c.cron_secret, c.vapid_public, c.vapid_private FROM bibis_private.push_config c $$;

CREATE OR REPLACE FUNCTION public.init_vapid_keys(new_public text, new_private text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  UPDATE bibis_private.push_config SET vapid_public = new_public, vapid_private = new_private
  WHERE vapid_public IS NULL;
$$;

-- Estas tres solo las puede usar la función del servidor, nunca la web.
REVOKE ALL ON FUNCTION public.claim_due_notifications(), public.get_push_config(),
  public.init_vapid_keys(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_notifications(), public.get_push_config(),
  public.init_vapid_keys(text, text) TO service_role;
GRANT SELECT, DELETE ON public.push_subscriptions TO service_role;

-- ---------- Funciones que usa la web ----------
CREATE OR REPLACE FUNCTION public.get_push_public_key() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT c.vapid_public FROM bibis_private.push_config c WHERE public.is_parent() $$;

-- Si el móvil cambia de usuario, los avisos pasan al usuario nuevo.
CREATE OR REPLACE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_parent() THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.push_subscriptions AS s (endpoint, user_id, p256dh, auth_key)
  VALUES (p_endpoint, auth.uid(), p_p256dh, p_auth)
  ON CONFLICT (endpoint) DO UPDATE
    SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth_key = EXCLUDED.auth_key;
END $$;

CREATE OR REPLACE FUNCTION public.send_test_push() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_parent() THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  PERFORM bibis_private.call_avisos(jsonb_build_object('test_user', auth.uid()));
END $$;

REVOKE ALL ON FUNCTION public.get_push_public_key(), public.save_push_subscription(text, text, text),
  public.send_test_push() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_push_public_key(), public.save_push_subscription(text, text, text),
  public.send_test_push() TO authenticated;
REVOKE ALL ON FUNCTION bibis_private.call_avisos(jsonb), bibis_private.check_due() FROM PUBLIC, anon, authenticated;

COMMIT;

-- ---------- Reloj: comprueba cada minuto y limpia su registro cada noche ----------
SELECT cron.schedule('bibis-avisos', '* * * * *', 'SELECT bibis_private.check_due()');
SELECT cron.schedule('bibis-limpieza', '17 3 * * *',
  $$DELETE FROM cron.job_run_details WHERE end_time < now() - interval '3 days'$$);

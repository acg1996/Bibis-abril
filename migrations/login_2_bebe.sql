-- PASO 2: salud, calendario, medicinas, pañales, sueño, crecimiento, hitos y compra.
-- Ejecutar completo en Supabase > SQL Editor después de login_1_preparar.sql. Se puede repetir.
-- La web publicada sigue funcionando igual. Las tablas nuevas nacen cerradas: solo Albert y Naomi.
BEGIN;

SELECT public.is_parent(); -- falla aquí si falta el paso 1

-- ---------- Tomas: pecho, quién la apuntó, corregir y borrar ----------
DO $$
DECLARE c record;
BEGIN
  IF (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public'
      AND table_name = 'feedings' AND column_name = 'milk_type') = 'USER-DEFINED' THEN
    ALTER TABLE public.feedings ALTER COLUMN milk_type TYPE text USING milk_type::text;
  END IF;
  -- Sustituye los límites antiguos de tipo y cantidad, que no admiten el pecho.
  FOR c IN SELECT DISTINCT con.conname FROM pg_constraint con
           JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = ANY (con.conkey)
           WHERE con.conrelid = 'public.feedings'::regclass AND con.contype = 'c'
             AND a.attname IN ('milk_type', 'amount_ml')
  LOOP
    EXECUTE format('ALTER TABLE public.feedings DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE public.feedings
  ADD CONSTRAINT feedings_milk_type_check CHECK (milk_type IN ('Materna', 'Formula', 'Mezcla', 'Pecho')) NOT VALID,
  ADD CONSTRAINT feedings_amount_check CHECK (amount_ml BETWEEN 0 AND 1000) NOT VALID;

ALTER TABLE public.feedings
  ADD COLUMN IF NOT EXISTS side text CHECK (side IN ('Izquierdo', 'Derecho', 'Ambos')),
  ADD COLUMN IF NOT EXISTS ended_at timestamptz,
  ADD COLUMN IF NOT EXISTS logged_by uuid DEFAULT auth.uid() REFERENCES public.parents(user_id) ON DELETE SET NULL;
ALTER TABLE public.vitamin_d
  ADD COLUMN IF NOT EXISTS logged_by uuid DEFAULT auth.uid() REFERENCES public.parents(user_id) ON DELETE SET NULL;

-- Solo puede haber una toma de pecho en curso.
CREATE UNIQUE INDEX IF NOT EXISTS feedings_pecho_en_curso ON public.feedings ((true))
  WHERE milk_type = 'Pecho' AND ended_at IS NULL;

GRANT UPDATE, DELETE ON public.feedings, public.vitamin_d TO authenticated;
DROP POLICY IF EXISTS padres_update ON public.feedings;
CREATE POLICY padres_update ON public.feedings FOR UPDATE TO authenticated
  USING ((SELECT public.is_parent())) WITH CHECK ((SELECT public.is_parent()));
DROP POLICY IF EXISTS padres_delete ON public.feedings;
CREATE POLICY padres_delete ON public.feedings FOR DELETE TO authenticated USING ((SELECT public.is_parent()));
DROP POLICY IF EXISTS padres_update ON public.vitamin_d;
CREATE POLICY padres_update ON public.vitamin_d FOR UPDATE TO authenticated
  USING ((SELECT public.is_parent())) WITH CHECK ((SELECT public.is_parent()));
DROP POLICY IF EXISTS padres_delete ON public.vitamin_d;
CREATE POLICY padres_delete ON public.vitamin_d FOR DELETE TO authenticated USING ((SELECT public.is_parent()));

-- ---------- Tablas nuevas ----------
CREATE TABLE IF NOT EXISTS public.illnesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  started_on date NOT NULL,
  ended_on date CHECK (ended_on >= started_on),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.medications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  dose text,
  interval_hours numeric CHECK (interval_hours > 0 AND interval_hours <= 168),
  remind boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  ends_on date,
  illness_id uuid REFERENCES public.illnesses(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Todo lo que se apunta en el día a día, además de las tomas y la vitamina D.
CREATE TABLE IF NOT EXISTS public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('diaper', 'sleep', 'medicine', 'temperature', 'symptom', 'growth', 'milestone')),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz CHECK (ended_at >= started_at),
  detail text,
  temperature numeric(3, 1) CHECK (temperature BETWEEN 30 AND 45),
  weight_kg numeric(5, 3) CHECK (weight_kg > 0),
  height_cm numeric(4, 1) CHECK (height_cm > 0),
  head_cm numeric(4, 1) CHECK (head_cm > 0),
  photo_path text,
  medication_id uuid REFERENCES public.medications(id) ON DELETE RESTRICT,
  illness_id uuid REFERENCES public.illnesses(id) ON DELETE SET NULL,
  notes text,
  logged_by uuid DEFAULT auth.uid() REFERENCES public.parents(user_id) ON DELETE SET NULL,
  CHECK (kind <> 'medicine' OR medication_id IS NOT NULL),
  CHECK (kind <> 'temperature' OR temperature IS NOT NULL),
  CHECK (kind <> 'growth' OR COALESCE(weight_kg, height_cm, head_cm) IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS events_started_at_idx ON public.events (started_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS events_sueno_en_curso ON public.events (kind)
  WHERE kind = 'sleep' AND ended_at IS NULL;

CREATE TABLE IF NOT EXISTS public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  starts_at timestamptz NOT NULL,
  place text,
  parent_id uuid REFERENCES public.parents(user_id) ON DELETE SET NULL,
  illness_id uuid REFERENCES public.illnesses(id) ON DELETE SET NULL,
  questions text,
  outcome text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vaccines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  due_on date,
  given_on date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shopping_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.baby_profile (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  birth_date date,
  blood_type text,
  allergies text,
  conditions text,
  contacts text
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['illnesses', 'medications', 'events', 'appointments', 'vaccines', 'shopping_items', 'baby_profile']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS padres_todo ON public.%I', t);
    EXECUTE format('CREATE POLICY padres_todo ON public.%I FOR ALL TO authenticated '
      'USING ((SELECT public.is_parent())) WITH CHECK ((SELECT public.is_parent()))', t);
  END LOOP;
END $$;

-- Cuando se cura, sus medicinas dejan de aparecer en Inicio.
CREATE OR REPLACE FUNCTION public.close_illness_medications() RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  UPDATE public.medications SET active = false WHERE illness_id = NEW.id AND active;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.close_illness_medications() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS close_illness ON public.illnesses;
CREATE TRIGGER close_illness AFTER UPDATE OF ended_on ON public.illnesses
  FOR EACH ROW WHEN (OLD.ended_on IS NULL AND NEW.ended_on IS NOT NULL)
  EXECUTE FUNCTION public.close_illness_medications();

-- ---------- Fotos de los hitos (privadas) ----------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('hitos', 'hitos', false, 5242880, ARRAY['image/jpeg'])
ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS bibis_hitos ON storage.objects;
CREATE POLICY bibis_hitos ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'hitos' AND (SELECT public.is_parent()))
  WITH CHECK (bucket_id = 'hitos' AND (SELECT public.is_parent()));

-- ---------- Avisos de citas, medicinas y vacunas ----------
CREATE TABLE IF NOT EXISTS bibis_private.reminder_log (
  reminder_key text NOT NULL,
  user_id uuid NOT NULL REFERENCES public.parents(user_id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reminder_key, user_id)
);

-- Avisos cuya hora ha llegado en los últimos 30 minutos.
CREATE OR REPLACE FUNCTION bibis_private.due_reminders()
RETURNS TABLE (reminder_key text, title text, body text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT 'cita:' || a.id || ':' || extract(epoch FROM a.starts_at) || ':' || o.label,
         o.prefix || a.title,
         concat_ws(' · ', to_char(a.starts_at AT TIME ZONE 'Europe/Madrid', 'DD/MM HH24:MI'),
                   NULLIF(a.place, ''), 'La lleva ' || p.name)
  FROM public.appointments a
  LEFT JOIN public.parents p ON p.user_id = a.parent_id
  CROSS JOIN (VALUES ('24h', interval '24 hours', 'Mañana: '), ('2h', interval '2 hours', 'En 2 horas: ')) AS o(label, before, prefix)
  WHERE now() BETWEEN a.starts_at - o.before AND a.starts_at - o.before + interval '30 minutes'
  UNION ALL
  SELECT 'medicina:' || m.id || ':' || d.id, 'Medicina: ' || m.name,
         concat_ws(' · ', NULLIF(m.dose, ''),
                   'Última dosis a las ' || to_char(d.started_at AT TIME ZONE 'Europe/Madrid', 'HH24:MI'))
  FROM public.medications m
  CROSS JOIN LATERAL (SELECT e.id, e.started_at FROM public.events e
                      WHERE e.medication_id = m.id ORDER BY e.started_at DESC LIMIT 1) d
  WHERE m.active AND m.remind
    AND (m.ends_on IS NULL OR m.ends_on >= (now() AT TIME ZONE 'Europe/Madrid')::date)
    AND now() BETWEEN d.started_at + m.interval_hours * interval '1 hour'
                  AND d.started_at + m.interval_hours * interval '1 hour' + interval '30 minutes'
  UNION ALL
  SELECT 'vacuna:' || v.id || ':' || v.due_on || ':' || o.days,
         CASE o.days WHEN 0 THEN 'Hoy toca vacuna: ' ELSE 'Vacuna en 7 días: ' END || v.name,
         to_char(v.due_on, 'DD/MM/YYYY')
  FROM public.vaccines v CROSS JOIN (VALUES (7), (0)) AS o(days)
  WHERE v.given_on IS NULL
    AND now() BETWEEN (((v.due_on - o.days) + time '09:00') AT TIME ZONE 'Europe/Madrid')
                  AND (((v.due_on - o.days) + time '09:30') AT TIME ZONE 'Europe/Madrid')
$$;

CREATE OR REPLACE FUNCTION bibis_private.check_due() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  due timestamptz;
BEGIN
  SELECT f.created_at + make_interval(mins => COALESCE(NULLIF(f.interval_minutes, 0), 120)::int) INTO due
  FROM public.feedings f ORDER BY f.created_at DESC LIMIT 1;
  IF EXISTS (SELECT 1 FROM bibis_private.push_config c WHERE c.vapid_public IS NULL)
     OR (EXISTS (SELECT 1 FROM public.push_subscriptions)
         AND (now() BETWEEN due AND due + interval '30 minutes'
              OR EXISTS (SELECT 1 FROM bibis_private.due_reminders()))) THEN
    PERFORM bibis_private.call_avisos('{}'::jsonb);
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.claim_due_notifications();
CREATE FUNCTION public.claim_due_notifications()
RETURNS TABLE (endpoint text, p256dh text, auth_key text, is_alarm boolean, title text, body text, tag text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  feeding uuid;
  due timestamptz;
BEGIN
  -- Próxima toma: aviso normal una vez; con alarma, cada minuto hasta 5 veces o hasta pararla.
  SELECT f.id, f.created_at + make_interval(mins => COALESCE(NULLIF(f.interval_minutes, 0), 120)::int)
  INTO feeding, due FROM public.feedings f ORDER BY f.created_at DESC LIMIT 1;
  IF feeding IS NOT NULL AND now() BETWEEN due AND due + interval '30 minutes' THEN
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
    ), marked AS (
      SELECT c.user_id, EXISTS (SELECT 1 FROM public.alarms a WHERE a.feeding_id = feeding
                                AND a.for_user = c.user_id AND a.acknowledged_at IS NULL) AS alarm
      FROM claimed c
    )
    SELECT s.endpoint, s.p256dh, s.auth_key, m.alarm,
           CASE WHEN m.alarm THEN '⏰ ¡Alarma! Toca la toma' ELSE '¡Hora del bibi!' END,
           CASE WHEN m.alarm THEN 'Abre Bibis para pararla.' ELSE 'Ya toca la próxima toma.' END,
           'bibis-next-feeding'
    FROM marked m JOIN public.push_subscriptions s ON s.user_id = m.user_id;
  END IF;

  -- Citas, medicinas y vacunas: una vez a cada padre.
  RETURN QUERY
  WITH due_now AS MATERIALIZED (SELECT * FROM bibis_private.due_reminders()),
  logged AS (
    INSERT INTO bibis_private.reminder_log (reminder_key, user_id)
    SELECT r.reminder_key, p.user_id FROM due_now r CROSS JOIN public.parents p
    WHERE EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = p.user_id)
    ON CONFLICT DO NOTHING
    RETURNING reminder_key, user_id
  )
  SELECT s.endpoint, s.p256dh, s.auth_key, false, r.title, r.body, r.reminder_key
  FROM logged l
  JOIN due_now r ON r.reminder_key = l.reminder_key
  JOIN public.push_subscriptions s ON s.user_id = l.user_id;
END $$;

REVOKE ALL ON FUNCTION public.claim_due_notifications() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_notifications() TO service_role;
REVOKE ALL ON FUNCTION bibis_private.due_reminders(), bibis_private.check_due() FROM PUBLIC, anon, authenticated;

COMMIT;

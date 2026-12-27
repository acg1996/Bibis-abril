-- PROPUESTA de base de datos para la versión comercial. NO se ha ejecutado en ningún Supabase.
-- Va en un proyecto NUEVO y vacío: no es una migración de la base de datos de Abril y no debe ejecutarse en ella.
-- Hoy solo la usan la demo (npm run demo) y las pruebas, en memoria.
DO $$
BEGIN
  IF to_regclass('public.feedings') IS NOT NULL OR to_regclass('public.settings') IS NOT NULL THEN
    RAISE EXCEPTION 'Aquí ya hay datos de Bibis. Este archivo es solo para un proyecto nuevo y vacío.';
  END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
BEGIN;
CREATE SCHEMA bibis_private;
REVOKE ALL ON SCHEMA bibis_private FROM PUBLIC, anon, authenticated;

-- ---------- Bebés, familias y suscripciones ----------
CREATE TABLE public.babies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 50),
  sex text CHECK (sex IN ('f', 'm')),
  birth_date date,
  interval_minutes int NOT NULL DEFAULT 180 CHECK (interval_minutes BETWEEN 15 AND 1440),
  blood_type text, allergies text, conditions text, contacts text,
  timezone text NOT NULL DEFAULT 'Europe/Madrid',
  last_backup_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Un bebé tiene n padres y un padre puede tener n bebés.
CREATE TABLE public.baby_members (
  baby_id uuid NOT NULL REFERENCES public.babies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 30),
  role text NOT NULL DEFAULT 'parent' CHECK (role IN ('owner', 'parent')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (baby_id, user_id)
);
CREATE INDEX ON public.baby_members (user_id);
CREATE UNIQUE INDEX un_responsable ON public.baby_members (baby_id) WHERE role = 'owner';

-- Las escribe solo el servidor, cuando Google o Stripe confirman el pago.
CREATE TABLE public.subscriptions (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google', 'stripe')),
  status text NOT NULL CHECK (status IN ('active', 'canceled', 'expired')), -- canceled = no se renueva, pero vale hasta su fecha
  paid_until timestamptz NOT NULL,
  external_id text NOT NULL UNIQUE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);

CREATE TABLE bibis_private.invitations (
  code_hash bytea PRIMARY KEY, -- el código no se guarda, solo su huella
  baby_id uuid NOT NULL REFERENCES public.babies(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days'
);

CREATE FUNCTION bibis_private.pays(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = p_user AND s.status <> 'expired' AND s.paid_until > now()) $$;

CREATE FUNCTION public.my_babies() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT m.baby_id FROM public.baby_members m WHERE m.user_id = auth.uid() $$;

-- Basta con que pague uno: Bibis Plus vale para toda la familia de ese bebé.
CREATE FUNCTION public.my_plus_babies() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.baby_id FROM public.baby_members m
  WHERE m.user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.baby_members o WHERE o.baby_id = m.baby_id AND bibis_private.pays(o.user_id))
$$;

-- ---------- Registros ----------
-- Las claves dobles (id, baby_id) impiden mezclar datos de dos bebés.
CREATE TABLE public.illnesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL REFERENCES public.babies(id) ON DELETE CASCADE,
  title text NOT NULL,
  started_on date NOT NULL,
  ended_on date CHECK (ended_on >= started_on),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, baby_id)
);
CREATE TABLE public.medications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL REFERENCES public.babies(id) ON DELETE CASCADE,
  name text NOT NULL,
  dose text,
  interval_hours numeric CHECK (interval_hours > 0 AND interval_hours <= 168),
  remind boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  ends_on date,
  illness_id uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, baby_id),
  FOREIGN KEY (illness_id, baby_id) REFERENCES public.illnesses(id, baby_id) ON DELETE SET NULL (illness_id)
);
CREATE TABLE public.feedings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL REFERENCES public.babies(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  amount_ml int NOT NULL CHECK (amount_ml BETWEEN 0 AND 1000),
  milk_type text NOT NULL DEFAULT 'Materna' CHECK (milk_type IN ('Materna', 'Formula', 'Mezcla', 'Pecho')),
  notes text,
  interval_minutes int,
  side text CHECK (side IN ('Izquierdo', 'Derecho', 'Ambos')),
  ended_at timestamptz,
  logged_by uuid DEFAULT auth.uid(),
  saved_at timestamptz DEFAULT now(),
  UNIQUE (id, baby_id),
  FOREIGN KEY (baby_id, logged_by) REFERENCES public.baby_members(baby_id, user_id) ON DELETE SET NULL (logged_by)
);
CREATE INDEX ON public.feedings (baby_id, created_at DESC);
CREATE UNIQUE INDEX pecho_en_curso ON public.feedings (baby_id) WHERE milk_type = 'Pecho' AND ended_at IS NULL;
CREATE TABLE public.vitamin_d (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL REFERENCES public.babies(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  took boolean NOT NULL,
  logged_by uuid DEFAULT auth.uid(),
  saved_at timestamptz DEFAULT now(),
  FOREIGN KEY (baby_id, logged_by) REFERENCES public.baby_members(baby_id, user_id) ON DELETE SET NULL (logged_by)
);
CREATE INDEX ON public.vitamin_d (baby_id, created_at DESC);
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL REFERENCES public.babies(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('diaper', 'sleep', 'bath', 'medicine', 'temperature', 'symptom', 'growth', 'milestone')),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz CHECK (ended_at >= started_at),
  detail text,
  temperature numeric(3, 1) CHECK (temperature BETWEEN 30 AND 45),
  weight_kg numeric(5, 3) CHECK (weight_kg > 0),
  height_cm numeric(4, 1) CHECK (height_cm > 0),
  head_cm numeric(4, 1) CHECK (head_cm > 0),
  photo_path text CHECK (split_part(photo_path, '/', 1) = baby_id::text),
  medication_id uuid,
  illness_id uuid,
  notes text,
  logged_by uuid DEFAULT auth.uid(),
  saved_at timestamptz DEFAULT now(),
  CHECK (kind <> 'medicine' OR medication_id IS NOT NULL),
  CHECK (kind <> 'temperature' OR temperature IS NOT NULL),
  CHECK (kind <> 'growth' OR COALESCE(weight_kg, height_cm, head_cm) IS NOT NULL),
  FOREIGN KEY (medication_id, baby_id) REFERENCES public.medications(id, baby_id) ON DELETE NO ACTION DEFERRABLE,
  FOREIGN KEY (illness_id, baby_id) REFERENCES public.illnesses(id, baby_id) ON DELETE SET NULL (illness_id),
  FOREIGN KEY (baby_id, logged_by) REFERENCES public.baby_members(baby_id, user_id) ON DELETE SET NULL (logged_by)
);
CREATE INDEX ON public.events (baby_id, started_at DESC);
CREATE INDEX ON public.events (medication_id) WHERE medication_id IS NOT NULL;
CREATE UNIQUE INDEX sueno_en_curso ON public.events (baby_id) WHERE kind = 'sleep' AND ended_at IS NULL;
CREATE TABLE public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL REFERENCES public.babies(id) ON DELETE CASCADE,
  title text NOT NULL,
  starts_at timestamptz NOT NULL,
  place text,
  parent_id uuid,
  illness_id uuid,
  questions text, outcome text, notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (baby_id, parent_id) REFERENCES public.baby_members(baby_id, user_id) ON DELETE SET NULL (parent_id),
  FOREIGN KEY (illness_id, baby_id) REFERENCES public.illnesses(id, baby_id) ON DELETE SET NULL (illness_id)
);
CREATE INDEX ON public.appointments (baby_id);
CREATE INDEX ON public.appointments (starts_at);
CREATE TABLE public.vaccines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL REFERENCES public.babies(id) ON DELETE CASCADE,
  name text NOT NULL,
  due_on date, given_on date, notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.vaccines (baby_id);
CREATE INDEX ON public.vaccines (due_on) WHERE given_on IS NULL;
CREATE TABLE public.shopping_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL REFERENCES public.babies(id) ON DELETE CASCADE,
  name text NOT NULL,
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.shopping_items (baby_id);
-- Van unidas a la última toma: al registrar otra, la alarma anterior deja de contar.
CREATE TABLE public.alarms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id uuid NOT NULL,
  feeding_id uuid NOT NULL,
  for_user uuid NOT NULL,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz,
  UNIQUE (feeding_id, for_user),
  FOREIGN KEY (feeding_id, baby_id) REFERENCES public.feedings(id, baby_id) ON DELETE CASCADE,
  FOREIGN KEY (baby_id, for_user) REFERENCES public.baby_members(baby_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (baby_id, created_by) REFERENCES public.baby_members(baby_id, user_id) ON DELETE CASCADE
);
CREATE TABLE public.push_subscriptions (
  endpoint text PRIMARY KEY CHECK (endpoint LIKE 'https://%'),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  p256dh text NOT NULL,
  auth_key text NOT NULL,
  language text NOT NULL DEFAULT 'es' CHECK (language IN ('es', 'ca', 'en')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.push_subscriptions (user_id);

-- Un registro no cambia de bebé ni de tipo: así no se salta lo que es de Bibis Plus.
CREATE FUNCTION bibis_private.keep_owner() RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.baby_id <> OLD.baby_id OR to_jsonb(NEW) ->> 'kind' IS DISTINCT FROM to_jsonb(OLD) ->> 'kind' THEN
    RAISE EXCEPTION 'No se puede cambiar' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

-- ---------- Quién puede qué ----------
-- Leer, corregir y borrar siempre se puede, también al terminar Bibis Plus. Solo se limita añadir.
DO $$
DECLARE
  t text;
  plus text;
BEGIN
  FOREACH t IN ARRAY ARRAY['illnesses', 'medications', 'feedings', 'vitamin_d', 'events', 'appointments', 'vaccines', 'shopping_items', 'alarms']
  LOOP
    plus := CASE
      WHEN t IN ('feedings', 'vitamin_d', 'appointments') THEN 'true'
      WHEN t = 'events' THEN 'kind IN (''diaper'', ''sleep'', ''bath'') OR baby_id IN (SELECT public.my_plus_babies())'
      WHEN t = 'alarms' THEN 'created_by = (SELECT auth.uid()) AND baby_id IN (SELECT public.my_plus_babies())'
      ELSE 'baby_id IN (SELECT public.my_plus_babies())' END;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, DELETE ON public.%I TO authenticated', t);
    EXECUTE format(CASE t WHEN 'alarms' THEN 'GRANT UPDATE (acknowledged_at) ON public.%I TO authenticated' ELSE 'GRANT UPDATE ON public.%I TO authenticated' END, t);
    EXECUTE format('CREATE POLICY leer ON public.%I FOR SELECT TO authenticated USING (baby_id IN (SELECT public.my_babies()))', t);
    EXECUTE format('CREATE POLICY borrar ON public.%I FOR DELETE TO authenticated USING (baby_id IN (SELECT public.my_babies()))', t);
    EXECUTE format('CREATE POLICY anadir ON public.%I FOR INSERT TO authenticated WITH CHECK (baby_id IN (SELECT public.my_babies()) AND (%s))', t, plus);
    EXECUTE format('CREATE POLICY corregir ON public.%I FOR UPDATE TO authenticated USING (baby_id IN (SELECT public.my_babies())%s)', t,
      CASE t WHEN 'alarms' THEN ' AND for_user = (SELECT auth.uid())' ELSE '' END);
    EXECUTE format('CREATE TRIGGER keep_owner BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION bibis_private.keep_owner()', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['babies', 'baby_members', 'subscriptions', 'push_subscriptions']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  END LOOP;
END $$;
GRANT UPDATE (name, sex, birth_date, interval_minutes, blood_type, allergies, conditions, contacts, timezone, last_backup_at), DELETE ON public.babies TO authenticated;
GRANT UPDATE (name) ON public.baby_members TO authenticated;
GRANT DELETE ON public.push_subscriptions TO authenticated;
CREATE POLICY leer ON public.babies FOR SELECT TO authenticated USING (id IN (SELECT public.my_babies()));
CREATE POLICY corregir ON public.babies FOR UPDATE TO authenticated USING (id IN (SELECT public.my_babies()));
CREATE POLICY borrar ON public.babies FOR DELETE TO authenticated USING (id IN (SELECT public.my_babies())
  AND EXISTS (SELECT 1 FROM public.baby_members m WHERE m.baby_id = babies.id AND m.user_id = (SELECT auth.uid()) AND m.role = 'owner'));
CREATE POLICY leer ON public.baby_members FOR SELECT TO authenticated USING (baby_id IN (SELECT public.my_babies()));
CREATE POLICY mi_nombre ON public.baby_members FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY leer ON public.subscriptions FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY leer ON public.push_subscriptions FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY borrar ON public.push_subscriptions FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

-- Cuando se cura, sus medicinas dejan de aparecer en Inicio.
CREATE FUNCTION bibis_private.close_illness() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.medications SET active = false WHERE illness_id = NEW.id AND active;
  RETURN NEW;
END $$;
CREATE TRIGGER close_illness AFTER UPDATE OF ended_on ON public.illnesses
  FOR EACH ROW WHEN (OLD.ended_on IS NULL AND NEW.ended_on IS NOT NULL) EXECUTE FUNCTION bibis_private.close_illness();

-- ---------- Fotos de los hitos (privadas), en una carpeta por bebé ----------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('hitos', 'hitos', false, 5242880, ARRAY['image/jpeg']);
CREATE POLICY bibis_leer ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'hitos' AND split_part(name, '/', 1) IN (SELECT b::text FROM public.my_babies() b));
CREATE POLICY bibis_borrar ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'hitos' AND split_part(name, '/', 1) IN (SELECT b::text FROM public.my_babies() b));
CREATE POLICY bibis_subir ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'hitos' AND split_part(name, '/', 1) IN (SELECT b::text FROM public.my_plus_babies() b));

-- ---------- Lo que llama la app ----------
-- Mis bebés, con quién los comparto y si tienen Bibis Plus.
CREATE FUNCTION public.my_family() RETURNS json
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT json_build_object(
    'babies', COALESCE((SELECT json_agg(json_build_object(
        'id', b.id, 'name', b.name, 'plus', b.id IN (SELECT public.my_plus_babies()),
        'members', (SELECT json_agg(json_build_object('user_id', o.user_id, 'name', o.name, 'role', o.role) ORDER BY o.joined_at)
                    FROM public.baby_members o WHERE o.baby_id = b.id)) ORDER BY m.joined_at)
      FROM public.baby_members m JOIN public.babies b ON b.id = m.baby_id WHERE m.user_id = auth.uid()), '[]'),
    'subscription', (SELECT json_build_object('provider', s.provider, 'status', s.status, 'paid_until', s.paid_until)
      FROM public.subscriptions s WHERE s.user_id = auth.uid() AND s.status <> 'expired' AND s.paid_until > now()
      ORDER BY s.paid_until DESC LIMIT 1))
$$;

CREATE FUNCTION public.create_baby(p_name text, p_my_name text, p_sex text, p_birth_date date, p_timezone text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  baby uuid;
  mine int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sin acceso' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(auth.uid()::text)); -- dos toques seguidos no crean dos
  SELECT count(*) INTO mine FROM public.baby_members m WHERE m.user_id = auth.uid() AND m.role = 'owner';
  IF mine >= 1 AND NOT bibis_private.pays(auth.uid()) THEN RAISE EXCEPTION 'Hace falta Bibis Plus' USING ERRCODE = 'BB001'; END IF;
  IF mine >= 6 THEN RAISE EXCEPTION 'Demasiados bebés' USING ERRCODE = 'BB002'; END IF;
  INSERT INTO public.babies (name, sex, birth_date, timezone)
  VALUES (trim(p_name), p_sex, p_birth_date, COALESCE((SELECT z.name FROM pg_catalog.pg_timezone_names z WHERE z.name = p_timezone), 'Europe/Madrid'))
  RETURNING id INTO baby;
  INSERT INTO public.baby_members (baby_id, user_id, name, role) VALUES (baby, auth.uid(), trim(p_my_name), 'owner');
  RETURN baby;
END $$;

-- Código de un solo uso que caduca en 7 días.
CREATE FUNCTION public.create_invitation(p_baby uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  letters text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 32, sin las que se confunden
  bytes bytea := uuid_send(gen_random_uuid());
  code text := '';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.baby_members m WHERE m.baby_id = p_baby AND m.user_id = auth.uid() AND m.role = 'owner') THEN
    RAISE EXCEPTION 'Sin acceso' USING ERRCODE = '42501';
  END IF;
  -- Los bytes 6 y 8 de un uuid no son del todo aleatorios: no se usan.
  FOR i IN 0..5 LOOP code := code || substr(letters, get_byte(bytes, i) % 32 + 1, 1); END LOOP;
  FOR i IN 9..14 LOOP code := code || substr(letters, get_byte(bytes, i) % 32 + 1, 1); END LOOP;
  DELETE FROM bibis_private.invitations i WHERE i.baby_id = p_baby OR i.expires_at < now();
  INSERT INTO bibis_private.invitations (code_hash, baby_id) VALUES (sha256(code::bytea), p_baby);
  RETURN substr(code, 1, 4) || '-' || substr(code, 5, 4) || '-' || substr(code, 9, 4);
END $$;

CREATE FUNCTION public.join_baby(p_code text, p_my_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE baby uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sin acceso' USING ERRCODE = '42501'; END IF;
  DELETE FROM bibis_private.invitations i
  WHERE i.code_hash = sha256(regexp_replace(upper(p_code), '[^A-Z0-9]', '', 'g')::bytea) AND i.expires_at > now()
  RETURNING i.baby_id INTO baby;
  IF baby IS NULL THEN RAISE EXCEPTION 'Código no válido' USING ERRCODE = 'BB003'; END IF;
  IF (SELECT count(*) FROM public.baby_members m WHERE m.baby_id = baby) >= 10 THEN
    RAISE EXCEPTION 'Demasiadas personas' USING ERRCODE = 'BB002';
  END IF;
  INSERT INTO public.baby_members (baby_id, user_id, name) VALUES (baby, auth.uid(), trim(p_my_name)) ON CONFLICT DO NOTHING;
  RETURN baby;
END $$;

-- Quita a alguien, o a uno mismo. Si se va quien lleva el bebé, pasa a la persona más antigua; si no queda nadie, se borra.
CREATE FUNCTION bibis_private.take_out(p_baby uuid, p_user uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.baby_members m WHERE m.baby_id = p_baby AND m.user_id = p_user;
  IF NOT EXISTS (SELECT 1 FROM public.baby_members m WHERE m.baby_id = p_baby) THEN
    DELETE FROM public.babies b WHERE b.id = p_baby;
  ELSIF NOT EXISTS (SELECT 1 FROM public.baby_members m WHERE m.baby_id = p_baby AND m.role = 'owner') THEN
    UPDATE public.baby_members m SET role = 'owner' WHERE m.baby_id = p_baby
      AND m.user_id = (SELECT o.user_id FROM public.baby_members o WHERE o.baby_id = p_baby ORDER BY o.joined_at LIMIT 1);
  END IF;
END $$;
CREATE FUNCTION public.remove_member(p_baby uuid, p_user uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_user IS DISTINCT FROM auth.uid() AND NOT EXISTS (
    SELECT 1 FROM public.baby_members m WHERE m.baby_id = p_baby AND m.user_id = auth.uid() AND m.role = 'owner') THEN
    RAISE EXCEPTION 'Sin acceso' USING ERRCODE = '42501';
  END IF;
  PERFORM bibis_private.take_out(p_baby, p_user);
END $$;

-- Google Play obliga a poder borrar la cuenta desde la app. La app borra antes las fotos.
CREATE FUNCTION public.delete_account() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sin acceso' USING ERRCODE = '42501'; END IF;
  PERFORM bibis_private.take_out(b, auth.uid()) FROM public.my_babies() b;
  DELETE FROM auth.users u WHERE u.id = auth.uid();
END $$;

-- ---------- Próxima toma de cada bebé ----------
-- Se guarda aparte para no recorrer todas las tomas de todas las familias cada minuto.
CREATE TABLE bibis_private.next_feedings (
  baby_id uuid PRIMARY KEY REFERENCES public.babies(id) ON DELETE CASCADE,
  feeding_id uuid NOT NULL,
  due timestamptz NOT NULL
);
CREATE INDEX ON bibis_private.next_feedings (due);
CREATE FUNCTION bibis_private.update_next() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE baby uuid := COALESCE(NEW.baby_id, OLD.baby_id);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.babies b WHERE b.id = baby) THEN RETURN NULL; END IF; -- se está borrando el bebé
  DELETE FROM bibis_private.next_feedings n WHERE n.baby_id = baby;
  INSERT INTO bibis_private.next_feedings (baby_id, feeding_id, due)
  SELECT baby, f.id, f.created_at + make_interval(mins => COALESCE(NULLIF(f.interval_minutes, 0), 120))
  FROM public.feedings f WHERE f.baby_id = baby ORDER BY f.created_at DESC LIMIT 1
  ON CONFLICT (baby_id) DO UPDATE SET feeding_id = EXCLUDED.feeding_id, due = EXCLUDED.due;
  RETURN NULL;
END $$;
CREATE TRIGGER update_next AFTER INSERT OR UPDATE OR DELETE ON public.feedings FOR EACH ROW EXECUTE FUNCTION bibis_private.update_next();

-- ---------- App de Android: alarma con la app cerrada ----------
CREATE TABLE bibis_private.alarm_devices (
  key_hash bytea PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION public.link_alarm_device() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE device_key text := gen_random_uuid()::text || gen_random_uuid()::text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sin acceso' USING ERRCODE = '42501'; END IF;
  DELETE FROM bibis_private.alarm_devices d WHERE d.last_seen < now() - interval '90 days';
  INSERT INTO bibis_private.alarm_devices (key_hash, user_id) VALUES (sha256(device_key::bytea), auth.uid());
  RETURN device_key;
END $$;
-- Con varios bebés, la toma más cercana que aún tenga que avisar.
CREATE FUNCTION public.next_device_alarm(p_key text) RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  person uuid;
  answer json;
BEGIN
  SELECT d.user_id INTO person FROM bibis_private.alarm_devices d WHERE d.key_hash = sha256(p_key::bytea);
  IF person IS NULL THEN RETURN json_build_object('known', false); END IF;
  UPDATE bibis_private.alarm_devices d SET last_seen = now()
  WHERE d.key_hash = sha256(p_key::bytea) AND d.last_seen < now() - interval '1 day';
  SELECT json_build_object('known', true, 'feeding', x.feeding_id, 'due', floor(extract(epoch FROM x.due) * 1000), 'ring', x.ring,
                           'baby', CASE WHEN x.babies > 1 THEN x.name END)
  INTO answer FROM (
    SELECT n.feeding_id, n.due, b.name, count(*) OVER () AS babies,
           EXISTS (SELECT 1 FROM public.alarms a WHERE a.feeding_id = n.feeding_id AND a.for_user = person AND a.acknowledged_at IS NULL) AS ring
    FROM public.baby_members m JOIN bibis_private.next_feedings n ON n.baby_id = m.baby_id JOIN public.babies b ON b.id = m.baby_id
    WHERE m.user_id = person
  ) x
  ORDER BY (x.due > now() OR (x.ring AND x.due > now() - interval '10 minutes')) DESC,
           CASE WHEN x.due > now() - interval '10 minutes' THEN x.due END ASC NULLS LAST, x.due DESC
  LIMIT 1;
  RETURN COALESCE(answer, json_build_object('known', true));
END $$;
CREATE FUNCTION public.stop_device_alarm(p_key text, p_feeding uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  UPDATE public.alarms a SET acknowledged_at = now() FROM bibis_private.alarm_devices d
  WHERE d.key_hash = sha256(p_key::bytea) AND a.for_user = d.user_id AND a.feeding_id = p_feeding AND a.acknowledged_at IS NULL
$$;
CREATE FUNCTION public.unlink_alarm_device(p_key text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ DELETE FROM bibis_private.alarm_devices d WHERE d.key_hash = sha256(p_key::bytea) $$;

-- ---------- Avisos ----------
CREATE TABLE bibis_private.push_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  cron_secret text NOT NULL DEFAULT gen_random_uuid()::text || gen_random_uuid()::text,
  avisos_url text, -- https://<proyecto>.supabase.co/functions/v1/avisos
  vapid_public text, vapid_private text
);
INSERT INTO bibis_private.push_config DEFAULT VALUES;
CREATE TABLE bibis_private.push_deliveries (
  feeding_id uuid NOT NULL REFERENCES public.feedings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempts int NOT NULL,
  last_sent_at timestamptz NOT NULL,
  PRIMARY KEY (feeding_id, user_id)
);
CREATE TABLE bibis_private.reminder_log (
  reminder_key text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reminder_key, user_id)
);
CREATE TABLE bibis_private.texts (key text, language text, text text NOT NULL, PRIMARY KEY (key, language));
INSERT INTO bibis_private.texts VALUES
  ('due', 'es', '¡Hora del bibi! %s'), ('due', 'ca', 'Hora del bibi! %s'), ('due', 'en', 'Feeding time! %s'),
  ('due_body', 'es', 'Ya toca la próxima toma.'), ('due_body', 'ca', 'Ja toca la pròxima presa.'), ('due_body', 'en', 'The next feeding is due.'),
  ('alarm', 'es', '⏰ ¡Alarma! Toca la toma. %s'), ('alarm', 'ca', '⏰ Alarma! Toca la presa. %s'), ('alarm', 'en', '⏰ Alarm! Time to feed. %s'),
  ('alarm_body', 'es', 'Abre Bibis para pararla.'), ('alarm_body', 'ca', 'Obre Bibis per aturar-la.'), ('alarm_body', 'en', 'Open Bibis to stop it.'),
  ('24h', 'es', 'Mañana: %s'), ('24h', 'ca', 'Demà: %s'), ('24h', 'en', 'Tomorrow: %s'),
  ('2h', 'es', 'En 2 horas: %s'), ('2h', 'ca', 'D''aquí a 2 hores: %s'), ('2h', 'en', 'In 2 hours: %s'),
  ('medicine', 'es', 'Medicina: %s'), ('medicine', 'ca', 'Medicina: %s'), ('medicine', 'en', 'Medicine: %s'),
  ('medicine_body', 'es', 'Última dosis a las %s'), ('medicine_body', 'ca', 'Última dosi a les %s'), ('medicine_body', 'en', 'Last dose at %s'),
  ('vaccine0', 'es', 'Hoy toca vacuna: %s'), ('vaccine0', 'ca', 'Avui toca vacuna: %s'), ('vaccine0', 'en', 'Vaccine due today: %s'),
  ('vaccine7', 'es', 'Vacuna en 7 días: %s'), ('vaccine7', 'ca', 'Vacuna d''aquí a 7 dies: %s'), ('vaccine7', 'en', 'Vaccine in 7 days: %s');
CREATE FUNCTION bibis_private.say(p_key text, p_language text, p_value text DEFAULT '') RETURNS text
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT trim(format(t.text, p_value)) FROM bibis_private.texts t WHERE t.key = p_key AND t.language = p_language $$;

CREATE FUNCTION bibis_private.call_avisos(payload jsonb) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT net.http_post(url := c.avisos_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-avisos-secret', c.cron_secret),
    body := payload, timeout_milliseconds := 20000)
  FROM bibis_private.push_config c WHERE c.avisos_url IS NOT NULL
$$;

-- Avisos de citas, medicinas y vacunas cuya hora ha llegado en los últimos 30 minutos.
CREATE FUNCTION bibis_private.due_reminders()
RETURNS TABLE (reminder_key text, baby_id uuid, title_key text, title_value text, body_key text, body text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT 'cita:' || a.id || ':' || extract(epoch FROM a.starts_at) || ':' || o.label, a.baby_id, o.label, a.title, NULL,
         concat_ws(' · ', b.name, to_char(a.starts_at AT TIME ZONE b.timezone, 'DD/MM HH24:MI'), NULLIF(a.place, ''), p.name)
  FROM (VALUES ('24h', interval '24 hours'), ('2h', interval '2 hours')) AS o(label, before)
  JOIN public.appointments a ON a.starts_at BETWEEN now() + o.before - interval '30 minutes' AND now() + o.before
  JOIN public.babies b ON b.id = a.baby_id
  LEFT JOIN public.baby_members p ON p.baby_id = a.baby_id AND p.user_id = a.parent_id
  UNION ALL
  SELECT 'medicina:' || m.id || ':' || d.id, m.baby_id, 'medicine', concat_ws(' ', m.name, NULLIF(m.dose, '')) || ' · ' || b.name, 'medicine_body',
         to_char(d.started_at AT TIME ZONE b.timezone, 'HH24:MI')
  FROM public.medications m
  JOIN public.babies b ON b.id = m.baby_id
  CROSS JOIN LATERAL (SELECT e.id, e.started_at FROM public.events e WHERE e.medication_id = m.id ORDER BY e.started_at DESC LIMIT 1) d
  WHERE m.active AND m.remind AND (m.ends_on IS NULL OR m.ends_on >= (now() AT TIME ZONE b.timezone)::date)
    AND now() BETWEEN d.started_at + m.interval_hours * interval '1 hour' AND d.started_at + m.interval_hours * interval '1 hour' + interval '30 minutes'
  UNION ALL
  SELECT 'vacuna:' || v.id || ':' || v.due_on || ':' || o.days, v.baby_id, 'vaccine' || o.days, v.name, NULL, b.name || ' · ' || to_char(v.due_on, 'DD/MM/YYYY')
  FROM (VALUES (7), (0)) AS o(days)
  JOIN public.vaccines v ON v.given_on IS NULL AND v.due_on BETWEEN current_date + o.days - 1 AND current_date + o.days + 1
  JOIN public.babies b ON b.id = v.baby_id
  WHERE now() BETWEEN (((v.due_on - o.days) + time '09:00') AT TIME ZONE b.timezone) AND (((v.due_on - o.days) + time '09:30') AT TIME ZONE b.timezone)
$$;

CREATE FUNCTION bibis_private.check_due() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM bibis_private.push_config c WHERE c.vapid_public IS NULL)
     OR EXISTS (SELECT 1 FROM bibis_private.next_feedings n WHERE n.due BETWEEN now() - interval '30 minutes' AND now())
     OR EXISTS (SELECT 1 FROM bibis_private.due_reminders()) THEN
    PERFORM bibis_private.call_avisos('{}'::jsonb);
  END IF;
END $$;

-- Devuelve a quién avisar ahora, en su idioma, y lo anota para no repetir.
CREATE FUNCTION public.claim_due_notifications()
RETURNS TABLE (endpoint text, p256dh text, auth_key text, is_alarm boolean, title text, body text, tag text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
#variable_conflict use_column
BEGIN
  -- Próxima toma: aviso normal una vez; con alarma, cada minuto hasta 5 veces o hasta pararla.
  RETURN QUERY
  WITH claimed AS (
    INSERT INTO bibis_private.push_deliveries AS d (feeding_id, user_id, attempts, last_sent_at)
    SELECT n.feeding_id, m.user_id, 1, now()
    FROM bibis_private.next_feedings n JOIN public.baby_members m ON m.baby_id = n.baby_id
    WHERE n.due BETWEEN now() - interval '30 minutes' AND now()
      AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = m.user_id)
    ON CONFLICT (feeding_id, user_id) DO UPDATE SET attempts = d.attempts + 1, last_sent_at = now()
    WHERE d.attempts < 5 AND d.last_sent_at < now() - interval '50 seconds'
      AND EXISTS (SELECT 1 FROM public.alarms a WHERE a.feeding_id = d.feeding_id AND a.for_user = d.user_id AND a.acknowledged_at IS NULL)
    RETURNING d.user_id, d.feeding_id
  ), marked AS (
    SELECT c.user_id, b.id, b.name, EXISTS (SELECT 1 FROM public.alarms a WHERE a.feeding_id = c.feeding_id
                              AND a.for_user = c.user_id AND a.acknowledged_at IS NULL) AS alarm
    FROM claimed c JOIN public.feedings f ON f.id = c.feeding_id JOIN public.babies b ON b.id = f.baby_id
  )
  SELECT s.endpoint, s.p256dh, s.auth_key, m.alarm,
         bibis_private.say(CASE WHEN m.alarm THEN 'alarm' ELSE 'due' END, s.language, m.name),
         bibis_private.say(CASE WHEN m.alarm THEN 'alarm_body' ELSE 'due_body' END, s.language),
         'bibis-next-feeding:' || m.id
  FROM marked m JOIN public.push_subscriptions s ON s.user_id = m.user_id;

  -- Citas, medicinas y vacunas: una vez a cada padre.
  RETURN QUERY
  WITH due_now AS MATERIALIZED (SELECT * FROM bibis_private.due_reminders()),
  logged AS (
    INSERT INTO bibis_private.reminder_log (reminder_key, user_id)
    SELECT r.reminder_key, m.user_id FROM due_now r JOIN public.baby_members m ON m.baby_id = r.baby_id
    WHERE EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = m.user_id)
    ON CONFLICT DO NOTHING
    RETURNING reminder_key, user_id
  )
  SELECT s.endpoint, s.p256dh, s.auth_key, false, bibis_private.say(r.title_key, s.language, r.title_value),
         CASE WHEN r.body_key IS NULL THEN r.body ELSE bibis_private.say(r.body_key, s.language, r.body) END, r.reminder_key
  FROM logged l JOIN due_now r ON r.reminder_key = l.reminder_key JOIN public.push_subscriptions s ON s.user_id = l.user_id;
END $$;

CREATE FUNCTION public.get_push_config() RETURNS TABLE (cron_secret text, vapid_public text, vapid_private text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT c.cron_secret, c.vapid_public, c.vapid_private FROM bibis_private.push_config c $$;
CREATE FUNCTION public.init_vapid_keys(new_public text, new_private text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ UPDATE bibis_private.push_config SET vapid_public = new_public, vapid_private = new_private WHERE vapid_public IS NULL $$;
CREATE FUNCTION public.get_push_public_key() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT c.vapid_public FROM bibis_private.push_config c WHERE auth.uid() IS NOT NULL $$;
CREATE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_language text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sin acceso' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.push_subscriptions AS s (endpoint, user_id, p256dh, auth_key, language)
  VALUES (p_endpoint, auth.uid(), p_p256dh, p_auth, p_language)
  ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth_key = EXCLUDED.auth_key, language = EXCLUDED.language;
END $$;
CREATE FUNCTION public.send_test_push() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sin acceso' USING ERRCODE = '42501'; END IF;
  PERFORM bibis_private.call_avisos(jsonb_build_object('test_user', auth.uid()));
END $$;

-- ---------- Permisos de las funciones ----------
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS name, n.nspname AS place, p.proname AS short
           FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'bibis_private' OR (n.nspname = 'public' AND p.proname IN (
             'my_babies', 'my_plus_babies', 'my_family', 'create_baby', 'create_invitation', 'join_baby', 'remove_member', 'delete_account',
             'link_alarm_device', 'next_device_alarm', 'stop_device_alarm', 'unlink_alarm_device', 'claim_due_notifications', 'get_push_config',
             'init_vapid_keys', 'get_push_public_key', 'save_push_subscription', 'send_test_push'))
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.name);
    IF f.short IN ('claim_due_notifications', 'get_push_config', 'init_vapid_keys') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.name);
    ELSIF f.place = 'public' THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.name);
    END IF;
    -- Con la app de Android cerrada no hay sesión: autoriza la clave del dispositivo.
    IF f.short IN ('next_device_alarm', 'stop_device_alarm', 'unlink_alarm_device') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon', f.name);
    END IF;
  END LOOP;
END $$;
GRANT SELECT, DELETE ON public.push_subscriptions TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.subscriptions TO service_role;
COMMIT;

SELECT cron.schedule('bibis-avisos', '* * * * *', 'SELECT bibis_private.check_due()');
SELECT cron.schedule('bibis-limpieza', '17 3 * * *', $$
  DELETE FROM cron.job_run_details WHERE end_time < now() - interval '3 days';
  DELETE FROM bibis_private.push_deliveries WHERE last_sent_at < now() - interval '7 days';
  DELETE FROM bibis_private.reminder_log WHERE sent_at < now() - interval '30 days';
  DELETE FROM bibis_private.invitations WHERE expires_at < now()$$);

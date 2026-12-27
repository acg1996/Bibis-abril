-- La app de Android consulta la próxima alarma aunque esté cerrada.
-- Cada dispositivo recibe una clave propia que solo sirve para eso: no da acceso a los datos de Abril.
-- Ejecutar en Supabase > SQL Editor. Se puede repetir y no cambia ningún registro.
BEGIN;

CREATE TABLE IF NOT EXISTS bibis_private.alarm_devices (
  key_hash bytea PRIMARY KEY, -- la clave no se guarda, solo su huella
  user_id uuid NOT NULL REFERENCES public.parents(user_id) ON DELETE CASCADE,
  last_seen timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.link_alarm_device() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE device_key text := gen_random_uuid()::text || gen_random_uuid()::text;
BEGIN
  IF NOT public.is_parent() THEN
    RAISE EXCEPTION 'Sin acceso' USING ERRCODE = '42501';
  END IF;
  DELETE FROM bibis_private.alarm_devices d WHERE d.last_seen < now() - interval '90 days';
  INSERT INTO bibis_private.alarm_devices (key_hash, user_id) VALUES (sha256(device_key::bytea), auth.uid());
  RETURN device_key;
END $$;

-- La próxima toma y si tiene alarma para el dueño del dispositivo.
CREATE OR REPLACE FUNCTION public.next_device_alarm(p_key text) RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  owner uuid;
  answer json;
BEGIN
  SELECT d.user_id INTO owner FROM bibis_private.alarm_devices d WHERE d.key_hash = sha256(p_key::bytea);
  IF owner IS NULL THEN
    RETURN json_build_object('known', false);
  END IF;
  -- Una vez al día basta para saber qué dispositivos siguen en uso.
  UPDATE bibis_private.alarm_devices d SET last_seen = now()
  WHERE d.key_hash = sha256(p_key::bytea) AND d.last_seen < now() - interval '1 day';
  SELECT json_build_object(
    'known', true,
    'feeding', f.id,
    'due', floor(extract(epoch FROM f.created_at + make_interval(mins => COALESCE(NULLIF(f.interval_minutes, 0), 120)::int)) * 1000),
    'ring', EXISTS (SELECT 1 FROM public.alarms a WHERE a.feeding_id = f.id AND a.for_user = owner AND a.acknowledged_at IS NULL))
  INTO answer FROM public.feedings f ORDER BY f.created_at DESC LIMIT 1;
  RETURN COALESCE(answer, json_build_object('known', true));
END $$;

-- Al parar la alarma en la tableta deja de avisar también en los demás dispositivos de esa persona.
CREATE OR REPLACE FUNCTION public.stop_device_alarm(p_key text, p_feeding uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  UPDATE public.alarms a SET acknowledged_at = now()
  FROM bibis_private.alarm_devices d
  WHERE d.key_hash = sha256(p_key::bytea) AND a.for_user = d.user_id AND a.feeding_id = p_feeding AND a.acknowledged_at IS NULL
$$;

CREATE OR REPLACE FUNCTION public.unlink_alarm_device(p_key text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ DELETE FROM bibis_private.alarm_devices d WHERE d.key_hash = sha256(p_key::bytea) $$;

REVOKE ALL ON FUNCTION public.link_alarm_device(), public.next_device_alarm(text),
  public.stop_device_alarm(text, uuid), public.unlink_alarm_device(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_alarm_device() TO authenticated;
-- Con la app cerrada no hay sesión: la clave del dispositivo es la que autoriza.
GRANT EXECUTE ON FUNCTION public.next_device_alarm(text), public.stop_device_alarm(text, uuid), public.unlink_alarm_device(text) TO anon, authenticated;

COMMIT;

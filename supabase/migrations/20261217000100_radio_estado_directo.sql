-- =====================================================================
-- M10 · Estado de la radio y del video calculado en la base (consulta directa)
--
-- Por qué: hasta ahora cada visitante consultaba /api/en-vivo (una Function de Cloudflare).
-- El plan gratuito de Cloudflare permite 100.000 ejecuciones de Functions por día para TODO el
-- sitio (portada, noticias, coberturas, fotos…). Con muchos oyentes consultando cada 15–30 s se
-- podía agotar el cupo y dejar sin servicio al resto de la web. Ahora el navegador lee este
-- estado directamente de Supabase (sin límite de consultas en el plan gratuito) y /api/en-vivo
-- queda solo como respaldo.
--
-- Qué hace:
--   1. public.en_vivo_publico(): la misma respuesta que /api/en-vivo, armada en la base
--      ({en_vivo, radio, ahora}). Sin claves ni estadísticas.
--   2. «Al aire» se decide en la base:
--        · con dirección de estado (Icecast / Caster): el sondeo de la base confirma que el
--          servidor recibe audio en el montaje (cada 10 s, respuesta de menos de 40 s);
--        · si el servidor de estado no contesta (o no hay dirección): Broadcast Studio lo
--          confirma con su aviso periódico («FFmpeg ok…», menos de 150 s). Broadcast Studio
--          solo habilita la radio después de comprobar él mismo que el servidor recibe el audio.
--      Nunca «al aire» con la radio deshabilitada o sin reproductor.
--   3. Sondeo cada 10 s (antes cada minuto) y limpieza diaria del historial de pg_cron.
--
-- Requiere M8 (20261212000100_radio.sql). No requiere M9. No toca datos existentes.
-- =====================================================================

begin;

do $g$
begin
  if to_regclass('private.migraciones') is null
     or not exists (select 1 from private.migraciones where nombre = '20261212000100_radio') then
    raise exception 'Falta aplicar antes la migración 20261212000100_radio';
  end if;
  if exists (select 1 from private.migraciones where nombre = '20261217000100_radio_estado_directo') then
    raise exception 'La migración 20261217000100_radio_estado_directo ya estaba aplicada';
  end if;
end $g$;

-- ---------------------------------------------------------------------
-- 1. ¿Está al aire? (una sola regla para la web, /api/en-vivo y /radio/)
-- ---------------------------------------------------------------------
create or replace function private.radio_al_aire()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.radio; q private.radio_sondeo;
  v_fresco boolean; v_bs boolean; v_aire boolean; v_inicio timestamptz;
begin
  select * into r from public.radio where id = 1;
  select * into q from private.radio_sondeo where id = 1;
  if r is null or not r.habilitada or r.audio_url is null then
    return jsonb_build_object('al_aire', false, 'servidor', 'sin-estado', 'oyentes', 0, 'inicio', null);
  end if;
  v_fresco := r.estado_url is not null and q.comprobado_en is not null and q.comprobado_en > now() - interval '40 seconds';
  v_bs := r.encoder_latido is not null and r.encoder_latido > now() - interval '150 seconds'
          and coalesce(r.encoder_estado, '') like 'FFmpeg ok%';
  v_aire := case when v_fresco then coalesce(q.activa, false) else v_bs end;
  if v_aire then
    select s.inicio into v_inicio from public.radio_sesiones s where s.fin is null order by s.inicio desc limit 1;
  end if;
  return jsonb_build_object(
    'al_aire', v_aire,
    'servidor', case when r.estado_url is null then 'sin-estado' when v_fresco then 'ok' else 'error' end,
    'oyentes', case when v_fresco and v_aire then greatest(coalesce(q.oyentes, 0), 0) else 0 end,
    'inicio', v_inicio);
end;
$$;
revoke all on function private.radio_al_aire() from public, anon, authenticated;

-- Rutas de imágenes propias de la radio → dirección pública servida por la web (/img/radio/...)
create or replace function private.radio_medio(p text)
returns text language sql immutable set search_path = '' as $$
  select case when p ~ '^(escudos|patrocinadores)/[0-9a-f-]{36}\.(png|webp|jpg)$' then '/img/radio/' || p end;
$$;
revoke all on function private.radio_medio(text) from public, anon, authenticated;

-- Identificador de un video de YouTube (watch?v=, youtu.be/, /live/, /embed/, /shorts/, /v/)
create or replace function private.id_youtube(p text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(
    substring(p from '^https://youtu\.be/([A-Za-z0-9_-]{11})(?:[?&#/]|$)'),
    substring(p from '^https://(?:www\.|m\.|music\.)?youtube(?:-nocookie)?\.com/watch\?(?:[^#]*&)?v=([A-Za-z0-9_-]{11})(?:[&#]|$)'),
    substring(p from '^https://(?:www\.|m\.|music\.)?youtube(?:-nocookie)?\.com/(?:live|shorts|embed|v)/([A-Za-z0-9_-]{11})(?:[?&#/]|$)'));
$$;
revoke all on function private.id_youtube(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Lo que consulta el visitante (portada, reproductor y página /radio/)
-- ---------------------------------------------------------------------
create or replace function public.en_vivo_publico()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d jsonb; a jsonb; v_video jsonb; v_radio jsonb; v_marc jsonb; v_prev jsonb; v_patro jsonb;
begin
  -- Video: mismas reglas que la política de visitantes (en vivo y sin hora de fin vencida)
  select coalesce(jsonb_agg(jsonb_build_object('titulo', t.titulo, 'url', t.youtube_url, 'id', private.id_youtube(t.youtube_url))), '[]'::jsonb)
    into v_video
    from (select x.titulo, x.youtube_url from public.transmisiones x
           where x.en_vivo and (x.termina_en is null or x.termina_en > now())
             and x.youtube_url ~ '^https://(www\.|m\.)?(youtube\.com|youtu\.be)/'
           limit 3) t;

  d := public.radio_publica();
  if d is null or not coalesce((d->>'habilitada')::boolean, false) or d->>'audio_url' is null then
    v_radio := jsonb_build_object('habilitada', false, 'al_aire', false, 'motivo', 'desactivada');
  else
    a := private.radio_al_aire();
    v_marc := case when jsonb_typeof(d->'marcador') = 'array' then d->'marcador' end;
    v_prev := case when jsonb_typeof(d->'cambio'->'previo') = 'array' then d->'cambio'->'previo' end;
    select coalesce(jsonb_agg(jsonb_build_object(
             'nombre', left(btrim(p->>'nombre'), 80),
             'logo', private.radio_medio(p->>'logo'),
             'enlace', case when p->>'enlace' like 'https://%' then p->>'enlace' end,
             'exclusivo', coalesce((p->>'exclusivo')::boolean, false))), '[]'::jsonb)
      into v_patro
      from jsonb_array_elements(coalesce(d->'patrocinadores', '[]'::jsonb)) p
     where coalesce(btrim(p->>'nombre'), '') <> '';
    v_radio := jsonb_build_object(
      'habilitada', true,
      'al_aire', (a->>'al_aire')::boolean,
      'servidor', a->>'servidor',
      'audio_url', d->>'audio_url',
      'calidad_kbps', case when (d->>'calidad_kbps')::int in (64, 96, 128) then (d->>'calidad_kbps')::int else 96 end,
      'inicio', a->'inicio',
      'oyentes', (a->>'oyentes')::int,
      'titulo', nullif(left(btrim(coalesce(d->>'titulo', '')), 120), ''),
      'campeonato', nullif(left(btrim(coalesce(d->>'campeonato', '')), 120), ''),
      'categoria', nullif(left(btrim(coalesce(d->>'categoria', '')), 80), ''),
      'jornada', nullif(left(btrim(coalesce(d->>'jornada', '')), 60), ''),
      'local', nullif(left(btrim(coalesce(d->>'local', '')), 80), ''),
      'visitante', nullif(left(btrim(coalesce(d->>'visitante', '')), 80), ''),
      'escudo_local', private.radio_medio(d->>'escudo_local'),
      'escudo_visitante', private.radio_medio(d->>'escudo_visitante'),
      'marcador', v_marc,
      'cambio', case when d->'cambio'->>'en' is not null then jsonb_build_object('en', d->'cambio'->>'en', 'previo', v_prev) end,
      'retraso', case when (d->>'retraso')::int between 0 and 60 then (d->>'retraso')::int else 0 end,
      'periodo', nullif(left(btrim(coalesce(d->>'periodo', '')), 24), ''),
      'reloj', case when jsonb_typeof(d->'reloj'->'segundos') = 'number'
                    then jsonb_build_object('segundos', (d->'reloj'->>'segundos')::int, 'desde', d->'reloj'->'desde') end,
      -- «Ver con video» solo si hay un video realmente en vivo (el enlace propio de la radio o el de la transmisión)
      'video_url', case when jsonb_array_length(v_video) > 0
                        then coalesce(case when d->>'video_url' like 'https://%' then d->>'video_url' end, v_video->0->>'url') end,
      'patrocinadores', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select x from jsonb_array_elements(v_patro) x limit 6) s),
      'actualizado_en', d->'actualizado_en');
  end if;
  return jsonb_build_object('en_vivo', v_video, 'radio', v_radio, 'ahora', now());
end;
$$;
comment on function public.en_vivo_publico() is 'Video en vivo vigente y estado de la radio para visitantes (misma forma que /api/en-vivo). Sin claves ni estadísticas.';
revoke all on function public.en_vivo_publico() from public;
grant execute on function public.en_vivo_publico() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Sondeo del servidor de audio cada 10 s y limpieza del historial de pg_cron
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from cron.job where jobname = 'rdtv-radio-sondeo') then
    perform cron.unschedule('rdtv-radio-sondeo');
  end if;
  if exists (select 1 from cron.job where jobname = 'rdtv-limpiar-cron') then
    perform cron.unschedule('rdtv-limpiar-cron');
  end if;
end $$;
select cron.schedule('rdtv-radio-sondeo', '10 seconds', 'select private.radio_sondear()');
select cron.schedule('rdtv-limpiar-cron', '17 4 * * *',
  $c$delete from cron.job_run_details where end_time < now() - interval '2 days'$c$);

insert into private.migraciones (nombre) values ('20261217000100_radio_estado_directo');

commit;

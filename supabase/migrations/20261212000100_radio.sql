-- =====================================================================
-- RedDeportivaTV · Migración 8 (M8): RedDeportiva Radio – Audio en vivo
--
-- Qué agrega (no cambia ninguna tabla ni dato existente):
--   * public.radio: UNA fila con la configuración y el estado del partido
--     que se escucha (marcador, reloj, enlace al video, interruptor general).
--     Reutiliza campeonatos, categorías, jornadas y partidos por su id.
--   * public.escudos: escudo de un equipo (opcional por campeonato). Sirve
--     para la radio y para cualquier otra parte de la web en el futuro.
--   * public.radio_patrocinadores: patrocinadores de la radio (logo, enlace,
--     vigencia, exclusivo).
--   * public.radio_sesiones / public.radio_muestras: estadísticas básicas
--     (emisiones, pico y promedio de oyentes, minutos escuchados).
--   * private.radio_claves: claves para el futuro control desde RDTV
--     Broadcast Studio. Solo se guarda la huella SHA-256, nunca la clave.
--   * Bucket público «radio-medios»: escudos y logos (solo admins suben).
--   * Sondeo cada minuto (pg_cron + pg_net) del estado del servidor de audio
--     para las estadísticas. La web NO depende de esto para saber si hay
--     emisión: lo consulta en el momento (functions/api/en-vivo.js).
--
-- Privacidad y seguridad:
--   * Visitantes: ningún permiso sobre las tablas. Solo public.radio_publica()
--     devuelve lo necesario para el reproductor (sin estadísticas, sin claves).
--   * Escritura: solo administradores con sesión iniciada CON CONTRASEÑA
--     (private.es_admin(), M6), o una clave de Broadcast Studio vigente a
--     través de public.radio_control() (acciones acotadas y validadas).
--   * Los anuncios sonoros quedan DESACTIVADOS (anuncios_sonoros = false).
-- =====================================================================

begin;

do $$
begin
  if to_regclass('private.migraciones') is null
     or not exists (select 1 from private.migraciones where nombre = '20261206000100_agenda') then
    raise exception 'Falta aplicar antes la migración 20261206000100_agenda';
  end if;
  if exists (select 1 from private.migraciones where nombre = '20261212000100_radio') then
    raise exception 'La migración 20261212000100_radio ya estaba aplicada';
  end if;
  if to_regclass('public.radio') is not null or to_regclass('public.escudos') is not null then
    raise exception 'Ya existen tablas de la radio: revisar antes de aplicar';
  end if;
  if exists (select 1 from storage.buckets where id = 'radio-medios') then
    raise exception 'Ya existe el bucket radio-medios: revisar antes de aplicar';
  end if;
end $$;

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Direcciones válidas para el servidor de audio: HTTPS; http SOLO para pruebas en la PC de
-- desarrollo o en la red local de la casa (127.0.0.1, localhost, 10.x, 172.16–31.x, 192.168.x).
-- En la web publicada (HTTPS) el navegador bloquea el audio http: en producción va siempre https.
create function private.url_audio_valida(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p is null or (char_length(p) <= 300 and (
    p ~ '^https://[A-Za-z0-9.-]+(:[0-9]{2,5})?(/[A-Za-z0-9._~/%-]*)?$' or
    p ~ '^http://(127\.0\.0\.1|localhost|10\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}|172\.(1[6-9]|2[0-9]|3[01])\.[0-9]{1,3}\.[0-9]{1,3}|192\.168\.[0-9]{1,3}\.[0-9]{1,3})(:[0-9]{2,5})?(/[A-Za-z0-9._~/%-]*)?$'));
$$;

-- ---------------------------------------------------------------------
-- 1. Configuración y estado (una sola fila)
-- ---------------------------------------------------------------------
create table public.radio (
  id                 smallint primary key default 1 check (id = 1),
  habilitada         boolean not null default false,          -- interruptor general (desactivar temporalmente)
  audio_url          text check (private.url_audio_valida(audio_url)),   -- lo que reproduce el visitante
  estado_url         text check (private.url_audio_valida(estado_url)),  -- status-json.xsl de Icecast
  montaje            text not null default '/vivo' check (montaje ~ '^/[A-Za-z0-9._-]{1,60}$'),
  calidad_kbps       smallint not null default 96 check (calidad_kbps in (64, 96, 128)),
  fuente             text not null default 'vmix' check (fuente in ('vmix', 'otra')),
  fuente_detalle     text check (char_length(fuente_detalle) <= 160),
  partido_id         uuid references public.partidos (id) on delete set null,
  titulo             text check (char_length(titulo) between 1 and 120),        -- si no hay partido o para cambiar el nombre
  local              text check (char_length(local) between 1 and 80),          -- nombres propios (p. ej. desde Broadcast Studio)
  visitante          text check (char_length(visitante) between 1 and 80),
  video_url          text check (video_url is null or (char_length(video_url) <= 300 and video_url ~ '^https://')),
  marcador_local     smallint check (marcador_local between 0 and 99),
  marcador_visitante smallint check (marcador_visitante between 0 and 99),
  -- Sincronización con el audio: el marcador nuevo se muestra recién «retraso_marcador» segundos
  -- después del cambio (el audio de la radio llega con unos segundos de atraso). Mientras tanto
  -- se sigue mostrando el anterior. Lo mantiene el disparador private.radio_marcador_cambio().
  marcador_previo_local     smallint check (marcador_previo_local between 0 and 99),
  marcador_previo_visitante smallint check (marcador_previo_visitante between 0 and 99),
  marcador_cambio_en timestamptz,
  retraso_marcador   smallint not null default 10 check (retraso_marcador between 0 and 60),
  periodo            text check (char_length(periodo) between 1 and 24),
  reloj_segundos     integer not null default 0 check (reloj_segundos between 0 and 36000),
  reloj_desde        timestamptz,                             -- si tiene valor, el reloj corre desde ese instante
  reloj_visible      boolean not null default false,
  anuncios_sonoros   boolean not null default false,          -- preparado; desactivado
  encoder_latido     timestamptz,                             -- último aviso del codificador (Broadcast Studio)
  encoder_estado     text check (char_length(encoder_estado) <= 200),
  actualizado_por    text not null default 'panel' check (actualizado_por in ('panel', 'broadcast-studio', 'sistema')),
  actualizado_en     timestamptz not null default now(),
  constraint radio_marcador check ((marcador_local is null) = (marcador_visitante is null))
);
comment on table public.radio is 'Radio en vivo: configuración y estado del partido. Visitantes: solo vía public.radio_publica().';
insert into public.radio (id) values (1);

create trigger tocar_actualizado before update on public.radio
  for each row execute function private.tocar_actualizado();

-- Guarda el marcador que el oyente todavía está escuchando cuando el marcador cambia.
-- Si llega otro cambio antes de que venza el retraso, se conserva el que se ve en ese momento.
create function private.radio_marcador_cambio()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.partido_id is distinct from old.partido_id then
    new.marcador_previo_local := null; new.marcador_previo_visitante := null; new.marcador_cambio_en := null;
  elsif (new.marcador_local, new.marcador_visitante) is distinct from (old.marcador_local, old.marcador_visitante) then
    if old.marcador_cambio_en is null or old.marcador_cambio_en <= now() - make_interval(secs => old.retraso_marcador) then
      new.marcador_previo_local := old.marcador_local;
      new.marcador_previo_visitante := old.marcador_visitante;
    end if;
    new.marcador_cambio_en := now();
  end if;
  return new;
end;
$$;
create trigger radio_marcador_cambio before update on public.radio
  for each row execute function private.radio_marcador_cambio();

-- ---------------------------------------------------------------------
-- 2. Escudos (por equipo; opcionalmente distintos por campeonato)
-- ---------------------------------------------------------------------
create function private.clave_equipo(p text)
returns text language sql immutable set search_path = '' as $$
  select lower(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')));
$$;

create table public.escudos (
  id             uuid primary key default gen_random_uuid(),
  campeonato_id  uuid references public.campeonatos (id) on delete cascade,  -- vacío = vale para todos
  equipo         text not null check (char_length(btrim(equipo)) between 1 and 80),
  imagen         text not null check (imagen ~ '^escudos/[0-9a-f-]{36}\.(png|webp|jpg)$'),
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create unique index escudos_equipo_idx on public.escudos
  (coalesce(campeonato_id, '00000000-0000-0000-0000-000000000000'::uuid), private.clave_equipo(equipo));
create trigger tocar_actualizado before update on public.escudos
  for each row execute function private.tocar_actualizado();

-- Escudo de un equipo: primero el del campeonato, si no el general
create function private.escudo_de(p_equipo text, p_campeonato uuid)
returns text language sql stable security definer set search_path = '' as $$
  select e.imagen from public.escudos e
  where private.clave_equipo(e.equipo) = private.clave_equipo(p_equipo)
    and (e.campeonato_id = p_campeonato or e.campeonato_id is null)
  order by e.campeonato_id nulls last limit 1;
$$;

-- ---------------------------------------------------------------------
-- 3. Patrocinadores
-- ---------------------------------------------------------------------
create table public.radio_patrocinadores (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (char_length(btrim(nombre)) between 1 and 80),
  logo       text check (logo ~ '^patrocinadores/[0-9a-f-]{36}\.(png|webp|jpg)$'),
  enlace     text check (enlace is null or (char_length(enlace) <= 300 and enlace ~ '^https://')),
  activo     boolean not null default true,
  exclusivo  boolean not null default false,     -- «Presentado por»: se muestra solo él
  orden      integer not null default 0,
  desde      date,
  hasta      date,
  creado_en  timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint radio_patrocinadores_vigencia check (hasta is null or desde is null or hasta >= desde)
);
create trigger tocar_actualizado before update on public.radio_patrocinadores
  for each row execute function private.tocar_actualizado();

-- ---------------------------------------------------------------------
-- 4. Estadísticas (una muestra por minuto mientras hay emisión)
-- ---------------------------------------------------------------------
create table public.radio_sesiones (
  id               uuid primary key default gen_random_uuid(),
  inicio           timestamptz not null default now(),
  fin              timestamptz,
  partido_id       uuid references public.partidos (id) on delete set null,
  titulo           text check (char_length(titulo) <= 200),
  pico             integer not null default 0,
  muestras         integer not null default 0,
  suma_oyentes     bigint not null default 0,     -- promedio = suma_oyentes / muestras
  ultima_muestra   timestamptz
);
create index radio_sesiones_inicio_idx on public.radio_sesiones (inicio desc);
create unique index radio_sesiones_abierta_idx on public.radio_sesiones ((true)) where fin is null;  -- una sola abierta

create table public.radio_muestras (
  sesion_id  uuid not null references public.radio_sesiones (id) on delete cascade,
  instante   timestamptz not null,
  oyentes    integer not null check (oyentes >= 0),
  primary key (sesion_id, instante)
);

-- ---------------------------------------------------------------------
-- 5. Claves de Broadcast Studio (solo la huella)
-- ---------------------------------------------------------------------
create table private.radio_claves (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (char_length(btrim(nombre)) between 1 and 60),
  huella      text not null unique check (huella ~ '^[0-9a-f]{64}$'),
  prefijo     text not null,
  creada_en   timestamptz not null default now(),
  creada_por  uuid default auth.uid(),
  ultimo_uso  timestamptz,
  revocada_en timestamptz
);

create table private.radio_sondeo (
  id            smallint primary key default 1 check (id = 1),
  pedido        bigint,          -- id de net.http_get pendiente
  comprobado_en timestamptz,     -- última respuesta válida
  activa        boolean,
  oyentes       integer
);
insert into private.radio_sondeo (id) values (1);

-- ---------------------------------------------------------------------
-- 6. Permisos (RLS + GRANT explícitos)
-- ---------------------------------------------------------------------
alter table public.radio enable row level security;
alter table public.escudos enable row level security;
alter table public.radio_patrocinadores enable row level security;
alter table public.radio_sesiones enable row level security;
alter table public.radio_muestras enable row level security;

create policy "Admins leen la radio" on public.radio for select to authenticated using ((select private.es_admin()));
create policy "Admins cambian la radio" on public.radio for update to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));

create policy "Admins leen escudos" on public.escudos for select to authenticated using ((select private.es_admin()));
create policy "Admins crean escudos" on public.escudos for insert to authenticated with check ((select private.es_admin()));
create policy "Admins cambian escudos" on public.escudos for update to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));
create policy "Admins borran escudos" on public.escudos for delete to authenticated using ((select private.es_admin()));

create policy "Admins leen patrocinadores" on public.radio_patrocinadores for select to authenticated using ((select private.es_admin()));
create policy "Admins crean patrocinadores" on public.radio_patrocinadores for insert to authenticated with check ((select private.es_admin()));
create policy "Admins cambian patrocinadores" on public.radio_patrocinadores for update to authenticated
  using ((select private.es_admin())) with check ((select private.es_admin()));
create policy "Admins borran patrocinadores" on public.radio_patrocinadores for delete to authenticated using ((select private.es_admin()));

create policy "Admins leen sesiones" on public.radio_sesiones for select to authenticated using ((select private.es_admin()));
create policy "Admins leen muestras" on public.radio_muestras for select to authenticated using ((select private.es_admin()));

revoke all on public.radio, public.escudos, public.radio_patrocinadores, public.radio_sesiones, public.radio_muestras
  from public, anon, authenticated;
grant select, update on public.radio to authenticated;                                  -- RLS: solo admins
grant select, insert, update, delete on public.escudos, public.radio_patrocinadores to authenticated;
grant select on public.radio_sesiones, public.radio_muestras to authenticated;
revoke all on private.radio_claves, private.radio_sondeo from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Lo que ve el visitante: public.radio_publica()
-- ---------------------------------------------------------------------
create function public.radio_publica()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r public.radio;
  p public.partidos;
  v_camp text; v_cat text; v_jor text; v_camp_id uuid;
  v_local text; v_visit text; v_video text; v_patro jsonb;
begin
  select * into r from public.radio where id = 1;
  if r is null or not r.habilitada or r.audio_url is null then
    return jsonb_build_object('habilitada', false);
  end if;
  if r.partido_id is not null then
    select * into p from public.partidos where id = r.partido_id;
    select c.nombre, c.id into v_camp, v_camp_id from public.campeonatos c where c.id = p.campeonato_id;
    select k.nombre into v_cat from public.categorias k where k.id = p.categoria_id;
    select j.nombre into v_jor from public.jornadas j where j.id = p.jornada_id;
  end if;
  v_local := coalesce(r.local, p.equipo_local);
  v_visit := coalesce(r.visitante, p.equipo_visitante);
  -- Video: solo el enlace propio de la radio. Si el video está realmente en vivo lo decide
  -- /api/en-vivo con la transmisión vigente (radio y video son independientes).
  v_video := r.video_url;
  select coalesce(jsonb_agg(jsonb_build_object('nombre', s.nombre, 'logo', s.logo, 'enlace', s.enlace, 'exclusivo', s.exclusivo)
           order by s.exclusivo desc, s.orden, s.nombre), '[]'::jsonb)
    into v_patro
    from public.radio_patrocinadores s
   where s.activo
     and (s.desde is null or s.desde <= (now() at time zone 'America/Asuncion')::date)
     and (s.hasta is null or s.hasta >= (now() at time zone 'America/Asuncion')::date);
  -- Si hay un exclusivo vigente, solo se muestra ese
  if v_patro @> '[{"exclusivo": true}]' then
    v_patro := (select jsonb_build_array(x) from jsonb_array_elements(v_patro) x where (x->>'exclusivo')::boolean limit 1);
  end if;
  return jsonb_build_object(
    'habilitada', true,
    'audio_url', r.audio_url,
    'estado_url', r.estado_url,
    'montaje', r.montaje,
    'calidad_kbps', r.calidad_kbps,
    'titulo', coalesce(r.titulo, v_camp),
    'campeonato', v_camp,
    'categoria', v_cat,
    'jornada', v_jor,
    'local', v_local,
    'visitante', v_visit,
    'escudo_local', case when v_local is not null then private.escudo_de(v_local, v_camp_id) end,
    'escudo_visitante', case when v_visit is not null then private.escudo_de(v_visit, v_camp_id) end,
    'marcador', case when r.marcador_local is not null then jsonb_build_array(r.marcador_local, r.marcador_visitante) end,
    -- Mientras corre el retraso: el marcador anterior (o null si antes no había) y cuándo cambió
    'cambio', case when r.marcador_cambio_en > now() - make_interval(secs => r.retraso_marcador)
                   then jsonb_build_object('en', r.marcador_cambio_en,
                          'previo', case when r.marcador_previo_local is not null
                                         then jsonb_build_array(r.marcador_previo_local, r.marcador_previo_visitante) end) end,
    'retraso', r.retraso_marcador,
    'periodo', r.periodo,
    'reloj', case when r.reloj_visible then jsonb_build_object('segundos', r.reloj_segundos, 'desde', r.reloj_desde) end,
    'video_url', v_video,
    'patrocinadores', v_patro,
    'actualizado_en', r.actualizado_en);
end;
$$;
comment on function public.radio_publica() is 'Radio para visitantes: solo lo necesario para el reproductor. Sin estadísticas ni claves.';
revoke all on function public.radio_publica() from public;
grant execute on function public.radio_publica() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 8. Estadísticas: registro de muestras (lo usa el sondeo)
-- ---------------------------------------------------------------------
-- Interpreta el JSON de Icecast (status-json.xsl): «source» puede ser un objeto o una lista.
create function private.radio_leer_estado(p_estado jsonb, p_montaje text)
returns table (activa boolean, oyentes integer)
language sql immutable set search_path = '' as $$
  with fuentes as (
    select x as f from jsonb_array_elements(
      case jsonb_typeof(p_estado->'icestats'->'source')
        when 'array' then p_estado->'icestats'->'source'
        when 'object' then jsonb_build_array(p_estado->'icestats'->'source')
        else '[]'::jsonb end) x)
  select count(*) > 0, coalesce(max((f->>'listeners')::int), 0)
  from fuentes where f->>'listenurl' like '%' || p_montaje;
$$;

create function private.radio_registrar(p_activa boolean, p_oyentes integer, p_instante timestamptz default now())
returns void language plpgsql security definer set search_path = '' as $$
declare s public.radio_sesiones; r public.radio;
begin
  select * into r from public.radio where id = 1;
  select * into s from public.radio_sesiones where fin is null;
  update private.radio_sondeo set comprobado_en = p_instante, activa = p_activa, oyentes = p_oyentes where id = 1;
  if p_activa then
    if s.id is null then
      insert into public.radio_sesiones (inicio, partido_id, titulo)
      values (p_instante, r.partido_id, coalesce(r.titulo, (select pa.equipo_local || ' vs ' || pa.equipo_visitante
                                                            from public.partidos pa where pa.id = r.partido_id)))
      returning * into s;
    end if;
    insert into public.radio_muestras (sesion_id, instante, oyentes)
    values (s.id, date_trunc('minute', p_instante), greatest(p_oyentes, 0))
    on conflict (sesion_id, instante) do update set oyentes = greatest(public.radio_muestras.oyentes, excluded.oyentes);
    update public.radio_sesiones set
      pico = greatest(pico, p_oyentes),
      muestras = (select count(*) from public.radio_muestras m where m.sesion_id = s.id),
      suma_oyentes = (select coalesce(sum(m.oyentes), 0) from public.radio_muestras m where m.sesion_id = s.id),
      ultima_muestra = p_instante
    where id = s.id;
  elsif s.id is not null then
    update public.radio_sesiones set fin = coalesce(ultima_muestra, p_instante) where id = s.id;
  end if;
end;
$$;

-- Cada minuto: procesa la respuesta anterior y pide el estado de nuevo.
create function private.radio_sondear()
returns void language plpgsql security definer set search_path = '' as $$
declare r public.radio; q private.radio_sondeo; resp record; v_activa boolean; v_oyentes integer;
begin
  select * into r from public.radio where id = 1;
  select * into q from private.radio_sondeo where id = 1;
  if q.pedido is not null then
    select status_code, content, timed_out into resp from net._http_response where id = q.pedido;
    if found and resp.status_code = 200 and not coalesce(resp.timed_out, false) then
      begin
        select e.activa, e.oyentes into v_activa, v_oyentes from private.radio_leer_estado(resp.content::jsonb, r.montaje) e;
        perform private.radio_registrar(v_activa, v_oyentes);
      exception when others then null;   -- respuesta inválida: se ignora esta vuelta
      end;
    end if;
    update private.radio_sondeo set pedido = null where id = 1;
  end if;
  -- Sin respuestas válidas por 5 minutos (servidor caído): se cierra la emisión abierta
  update public.radio_sesiones set fin = coalesce(ultima_muestra, inicio)
   where fin is null and coalesce(ultima_muestra, inicio) < now() - interval '5 minutes';
  if r.habilitada and r.estado_url is not null and r.estado_url like 'https://%' then
    update private.radio_sondeo set pedido = net.http_get(url := r.estado_url, timeout_milliseconds := 5000) where id = 1;
  elsif not r.habilitada then
    update public.radio_sesiones set fin = coalesce(ultima_muestra, inicio) where fin is null;
  end if;
end;
$$;
revoke all on function private.radio_leer_estado(jsonb, text), private.radio_registrar(boolean, integer, timestamptz),
  private.radio_sondear() from public, anon, authenticated;

select cron.schedule('rdtv-radio-sondeo', '* * * * *', 'select private.radio_sondear()');

-- Estadísticas para el panel (y para presentar a patrocinadores)
create function public.radio_estadisticas(p_dias integer default 90)
returns table (id uuid, inicio timestamptz, fin timestamptz, titulo text, minutos integer, pico integer,
               promedio numeric, minutos_escuchados bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  return query
    select s.id, s.inicio, s.fin, s.titulo,
           greatest(1, ceil(extract(epoch from (coalesce(s.fin, s.ultima_muestra, now()) - s.inicio)) / 60))::int,
           s.pico, case when s.muestras > 0 then round(s.suma_oyentes::numeric / s.muestras, 1) else 0 end,
           s.suma_oyentes
    from public.radio_sesiones s
    where s.inicio > now() - make_interval(days => least(greatest(p_dias, 1), 730))
    order by s.inicio desc;
end;
$$;
revoke all on function public.radio_estadisticas(integer) from public;
grant execute on function public.radio_estadisticas(integer) to authenticated;

-- ---------------------------------------------------------------------
-- 9. Claves y control para RDTV Broadcast Studio (API futura)
-- ---------------------------------------------------------------------
create function public.radio_crear_clave(p_nombre text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v text;
begin
  if not private.es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  if (select count(*) from private.radio_claves where revocada_en is null) >= 5 then
    raise exception 'Hay 5 claves vigentes: revocá alguna antes de crear otra' using errcode = '23514';
  end if;
  v := 'rdtvr_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into private.radio_claves (nombre, huella, prefijo)
  values (btrim(p_nombre), encode(sha256(convert_to(v, 'UTF8')), 'hex'), left(v, 12));
  return v;   -- se muestra UNA sola vez; no se guarda
end;
$$;

create function public.radio_claves()
returns table (id uuid, nombre text, prefijo text, creada_en timestamptz, ultimo_uso timestamptz, revocada_en timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  return query select c.id, c.nombre, c.prefijo, c.creada_en, c.ultimo_uso, c.revocada_en
               from private.radio_claves c order by c.creada_en desc;
end;
$$;

create function public.radio_revocar_clave(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  update private.radio_claves set revocada_en = now() where id = p_id and revocada_en is null;
end;
$$;

-- Control con clave (lo llama functions/api/radio/control.js; también podría llamarlo
-- Broadcast Studio directamente). Acciones acotadas; nunca toca otras tablas.
create function public.radio_control(p_clave text, p_accion text, p_datos jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c private.radio_claves; r public.radio; q private.radio_sondeo;
  v_seg integer; v_txt text; v_l integer; v_v integer;
begin
  if p_clave is null or p_clave !~ '^rdtvr_[0-9a-f]{64}$' then
    raise exception 'Clave inválida' using errcode = '28000';
  end if;
  select * into c from private.radio_claves
   where huella = encode(sha256(convert_to(p_clave, 'UTF8')), 'hex') and revocada_en is null;
  if c.id is null then raise exception 'Clave inválida' using errcode = '28000'; end if;
  update private.radio_claves set ultimo_uso = now() where id = c.id and (ultimo_uso is null or ultimo_uso < now() - interval '1 minute');
  p_datos := coalesce(p_datos, '{}'::jsonb);
  select * into r from public.radio where id = 1 for update;

  case p_accion
  when 'estado' then null;
  when 'partido' then
    if p_datos ? 'partido_id' then
      if p_datos->>'partido_id' is not null and not exists (select 1 from public.partidos where id = (p_datos->>'partido_id')::uuid) then
        raise exception 'Ese partido no existe' using errcode = '23503';
      end if;
      update public.radio set partido_id = (p_datos->>'partido_id')::uuid where id = 1;
    end if;
    if p_datos ? 'local' then update public.radio set local = nullif(btrim(p_datos->>'local'), '') where id = 1; end if;
    if p_datos ? 'visitante' then update public.radio set visitante = nullif(btrim(p_datos->>'visitante'), '') where id = 1; end if;
    if p_datos ? 'titulo' then update public.radio set titulo = nullif(btrim(p_datos->>'titulo'), '') where id = 1; end if;
  when 'marcador' then
    if p_datos->'local' = 'null'::jsonb or p_datos->'visitante' = 'null'::jsonb then
      update public.radio set marcador_local = null, marcador_visitante = null where id = 1;
    else
      v_l := (p_datos->>'local')::int; v_v := (p_datos->>'visitante')::int;
      update public.radio set marcador_local = v_l, marcador_visitante = v_v where id = 1;
    end if;
  when 'reloj' then
    v_txt := p_datos->>'accion';
    if v_txt = 'iniciar' then
      update public.radio set reloj_desde = coalesce(reloj_desde, now()), reloj_visible = true where id = 1;
    elsif v_txt = 'pausar' then
      update public.radio set reloj_segundos = least(36000, reloj_segundos + coalesce(floor(extract(epoch from now() - reloj_desde))::int, 0)),
                              reloj_desde = null where id = 1;
    elsif v_txt = 'fijar' then
      v_seg := (p_datos->>'segundos')::int;
      update public.radio set reloj_segundos = v_seg, reloj_desde = case when reloj_desde is not null then now() end, reloj_visible = true where id = 1;
    elsif v_txt = 'ocultar' then
      update public.radio set reloj_visible = false, reloj_desde = null where id = 1;
    else raise exception 'Acción de reloj desconocida' using errcode = '22023';
    end if;
    if p_datos ? 'periodo' then update public.radio set periodo = nullif(btrim(p_datos->>'periodo'), '') where id = 1; end if;
  when 'periodo' then
    update public.radio set periodo = nullif(btrim(p_datos->>'periodo'), '') where id = 1;
  when 'habilitar' then
    update public.radio set habilitada = coalesce((p_datos->>'habilitada')::boolean, true) where id = 1;
  when 'calidad' then
    update public.radio set calidad_kbps = (p_datos->>'kbps')::smallint where id = 1;
  when 'latido' then
    update public.radio set encoder_latido = now(), encoder_estado = left(coalesce(p_datos->>'estado', 'ok'), 200) where id = 1;
  else
    raise exception 'Acción desconocida' using errcode = '22023';
  end case;

  if p_accion <> 'estado' then
    update public.radio set actualizado_por = 'broadcast-studio' where id = 1;
  end if;
  select * into r from public.radio where id = 1;
  select * into q from private.radio_sondeo where id = 1;
  return jsonb_build_object(
    'habilitada', r.habilitada, 'calidad_kbps', r.calidad_kbps, 'partido_id', r.partido_id,
    'local', r.local, 'visitante', r.visitante, 'titulo', r.titulo,
    'marcador', case when r.marcador_local is not null then jsonb_build_array(r.marcador_local, r.marcador_visitante) end,
    'retraso_marcador', r.retraso_marcador,
    'periodo', r.periodo, 'reloj', jsonb_build_object('segundos', r.reloj_segundos, 'desde', r.reloj_desde, 'visible', r.reloj_visible),
    'servidor', jsonb_build_object('comprobado_en', q.comprobado_en, 'recibe_audio', q.activa, 'oyentes', q.oyentes),
    'actualizado_en', r.actualizado_en);
end;
$$;

revoke all on function public.radio_crear_clave(text), public.radio_claves(), public.radio_revocar_clave(uuid),
  public.radio_control(text, text, jsonb) from public;
grant execute on function public.radio_crear_clave(text), public.radio_claves(), public.radio_revocar_clave(uuid) to authenticated;
grant execute on function public.radio_control(text, text, jsonb) to anon, authenticated;

-- Funciones internas: los visitantes no las ejecutan. Las que usan las reglas
-- (CHECK e índice) al guardar desde el panel quedan solo para usuarios con sesión.
revoke all on function private.escudo_de(text, uuid), private.clave_equipo(text),
  private.url_audio_valida(text), private.radio_marcador_cambio() from public, anon;
grant execute on function private.clave_equipo(text), private.url_audio_valida(text) to authenticated;

-- ---------------------------------------------------------------------
-- 10. Imágenes: bucket público «radio-medios» (escudos y logos)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('radio-medios', 'radio-medios', true, 1048576, array['image/png', 'image/webp', 'image/jpeg']);

create policy "Admins listan radio-medios" on storage.objects for select to authenticated
  using (bucket_id = 'radio-medios' and (select private.es_admin()));
create policy "Admins suben radio-medios" on storage.objects for insert to authenticated
  with check (bucket_id = 'radio-medios' and (select private.es_admin())
              and name ~ '^(escudos|patrocinadores)/[0-9a-f-]{36}\.(png|webp|jpg)$');
create policy "Admins cambian radio-medios" on storage.objects for update to authenticated
  using (bucket_id = 'radio-medios' and (select private.es_admin()))
  with check (bucket_id = 'radio-medios' and (select private.es_admin())
              and name ~ '^(escudos|patrocinadores)/[0-9a-f-]{36}\.(png|webp|jpg)$');
create policy "Admins borran radio-medios" on storage.objects for delete to authenticated
  using (bucket_id = 'radio-medios' and (select private.es_admin()));

-- ---------------------------------------------------------------------
-- 11. Comprobación final
-- ---------------------------------------------------------------------
do $$
begin
  if has_table_privilege('anon', 'public.radio', 'SELECT') or has_table_privilege('anon', 'public.radio_sesiones', 'SELECT') then
    raise exception 'Comprobación: los visitantes no deben leer la radio ni sus estadísticas';
  end if;
  if not has_function_privilege('anon', 'public.radio_publica()', 'EXECUTE') then
    raise exception 'Comprobación: los visitantes necesitan public.radio_publica()';
  end if;
  if has_function_privilege('anon', 'public.radio_crear_clave(text)', 'EXECUTE') then
    raise exception 'Comprobación: los visitantes no pueden crear claves';
  end if;
end $$;

insert into private.migraciones (nombre) values ('20261212000100_radio');

commit;

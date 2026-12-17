-- =====================================================================
-- M9 · RedDeportiva Radio: una sola computadora controla la emisión
-- (docs de Broadcast Studio: PROPUESTA_PROTECCION_EMISORA.md, aprobada para PRUEBAS el 16/12/2026)
--
--  * private.radio_config   : entorno de ESTA base ('pruebas' | 'produccion'). Por defecto 'produccion'
--                             (lo seguro): en la base de pruebas se cambia aparte, después de migrar.
--  * private.radio_emisor   : qué computadora controla la emisión (id propio de cada instalación de
--                             Broadcast Studio, nombre visible, último latido). Vence a los 90 s sin noticias.
--  * private.radio_traspasos: registro de cada cambio de computadora (toma, vencimiento, liberación).
--  * radio_control()        : nuevo parámetro p_emisor {id, nombre, tomar}. Reglas:
--      - sin dueño vigente → la computadora toma el control al primer cambio (no la «desplazada»);
--      - la misma computadora lo retoma siempre (recuperación tras un cierre inesperado);
--      - otra computadora con dueño vigente → error RD409 «ocupada» (salvo tomar = true, confirmado);
--      - una computadora desplazada (otra le tomó el control, o se lo quedó cuando venció) NO lo
--        recupera sola: necesita tomar = true, aunque el control esté libre;
--      - liberar / habilitar=false del dueño → libera (cierre ordenado: limpia las desplazadas);
--      - sin p_emisor (Broadcast Studio anterior a 1.12.1): funciona como antes mientras nadie tenga el
--        control; si otra computadora lo tiene, sus cambios se rechazan (RD409).
--    El bloqueo FOR UPDATE de la fila serializa los pedidos: dos computadoras no pueden adquirirlo a la vez.
--  * Claves por entorno: 'rdtvr_' en producción (como hasta ahora) y 'rdtvp_' en pruebas. Cada base rechaza
--    las del otro entorno con un mensaje claro.
--  * Panel: public.radio_emisor() (ver quién emite) y public.radio_liberar_control() (solo administradores).
-- No toca public.radio_publica() ni lo que ve el visitante.
-- =====================================================================

create table private.radio_config (
  id      smallint primary key default 1 check (id = 1),
  entorno text not null default 'produccion' check (entorno in ('pruebas', 'produccion'))
);
insert into private.radio_config (id) values (1);

create table private.radio_emisor (
  id          smallint primary key default 1 check (id = 1),
  emisor_id   uuid,
  nombre      text check (nombre is null or char_length(nombre) <= 60),
  clave_id    uuid references private.radio_claves (id) on delete set null,
  desde       timestamptz,
  latido      timestamptz,
  desplazados uuid[] not null default '{}'
);
insert into private.radio_emisor (id) values (1);

create table private.radio_traspasos (
  id        bigint generated always as identity primary key,
  en        timestamptz not null default now(),
  motivo    text not null check (motivo in ('inicio', 'vencido', 'toma', 'liberado', 'admin')),
  de_id     uuid,
  de_nombre text,
  a_id      uuid,
  a_nombre  text,
  clave_id  uuid
);
create index radio_traspasos_en on private.radio_traspasos (en desc);

revoke all on private.radio_config, private.radio_emisor, private.radio_traspasos from public, anon, authenticated;

-- Prefijo de las claves de ESTA base.
create function private.radio_prefijo()
returns text language sql stable security definer set search_path = '' as $$
  select case entorno when 'pruebas' then 'rdtvp_' else 'rdtvr_' end from private.radio_config where id = 1;
$$;
revoke all on function private.radio_prefijo() from public, anon, authenticated;

-- Claves nuevas con el prefijo del entorno.
create or replace function public.radio_crear_clave(p_nombre text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v text;
begin
  if not private.es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  if (select count(*) from private.radio_claves where revocada_en is null) >= 5 then
    raise exception 'Hay 5 claves vigentes: revocá alguna antes de crear otra' using errcode = '23514';
  end if;
  v := private.radio_prefijo() || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into private.radio_claves (nombre, huella, prefijo)
  values (btrim(p_nombre), encode(sha256(convert_to(v, 'UTF8')), 'hex'), left(v, 12));
  return v;   -- se muestra UNA sola vez; no se guarda
end;
$$;

-- Resumen del emisor (sin el id: solo nombre y tiempos) para las respuestas.
create function private.radio_emisor_json(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'nombre', e.nombre, 'desde', e.desde, 'latido', e.latido,
    'vigente', e.emisor_id is not null and e.latido > now() - interval '90 seconds',
    'propio', p_id is not null and e.emisor_id is not distinct from p_id,
    'desplazada', p_id is not null and p_id = any (e.desplazados),
    'vence_en', case when e.emisor_id is not null and e.latido > now() - interval '90 seconds'
                     then ceil(extract(epoch from (e.latido + interval '90 seconds' - now())))::int end)
  from private.radio_emisor e where e.id = 1;
$$;
revoke all on function private.radio_emisor_json(uuid) from public, anon, authenticated;

drop function public.radio_control(text, text, jsonb);

create function public.radio_control(p_clave text, p_accion text, p_datos jsonb default '{}'::jsonb, p_emisor jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c private.radio_claves; r public.radio; q private.radio_sondeo; e private.radio_emisor;
  v_seg integer; v_txt text; v_l integer; v_v integer;
  v_ent text; v_id uuid; v_nombre text; v_tomar boolean := false; v_vigente boolean; v_motivo text;
begin
  select entorno into v_ent from private.radio_config where id = 1;
  if p_clave is null or p_clave !~ '^rdtv[rp]_[0-9a-f]{64}$' then
    raise exception 'Clave inválida' using errcode = '28000';
  end if;
  if left(p_clave, 6) <> private.radio_prefijo() then
    raise exception '%', case v_ent when 'pruebas' then 'Esta clave es de Producción y esta es la web de Pruebas'
                                    else 'Esta clave es de Pruebas y esta es la web de Producción' end
      using errcode = '28000', hint = 'entorno';
  end if;
  select * into c from private.radio_claves
   where huella = encode(sha256(convert_to(p_clave, 'UTF8')), 'hex') and revocada_en is null;
  if c.id is null then raise exception 'Clave inválida' using errcode = '28000'; end if;
  update private.radio_claves set ultimo_uso = now() where id = c.id and (ultimo_uso is null or ultimo_uso < now() - interval '1 minute');
  p_datos := coalesce(p_datos, '{}'::jsonb);

  -- Emisor (Broadcast Studio 1.12.1+)
  if p_emisor is not null and p_emisor <> 'null'::jsonb then
    if jsonb_typeof(p_emisor) <> 'object'
       or coalesce(p_emisor->>'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Identificador de la computadora inválido' using errcode = '22023';
    end if;
    v_id := (p_emisor->>'id')::uuid;
    v_nombre := left(nullif(btrim(coalesce(p_emisor->>'nombre', '')), ''), 60);
    v_tomar := coalesce(p_emisor->'tomar' = 'true'::jsonb, false);
  end if;

  -- Orden de bloqueo fijo (emisor y después radio): los pedidos simultáneos se atienden de a uno.
  select * into e from private.radio_emisor where id = 1 for update;
  select * into r from public.radio where id = 1 for update;
  v_vigente := e.emisor_id is not null and e.latido > now() - interval '90 seconds';

  if p_accion = 'liberar' then
    if v_id is not null and e.emisor_id = v_id then
      insert into private.radio_traspasos (motivo, de_id, de_nombre, clave_id) values ('liberado', e.emisor_id, e.nombre, c.id);
      update private.radio_emisor set emisor_id = null, nombre = null, clave_id = null, desde = null, latido = null, desplazados = '{}' where id = 1;
    end if;
  elsif p_accion <> 'estado' then
    if v_id is null then
      -- Instalación anterior (sin identificador): como antes, salvo que otra computadora tenga el control.
      if v_vigente then
        raise exception 'Ocupada' using errcode = 'RD409',
          detail = jsonb_build_object('por', e.nombre, 'desde', e.desde, 'desplazada', false)::text;
      end if;
    elsif e.emisor_id = v_id then
      -- La misma computadora (también si su latido venció: recuperación tras un cierre inesperado).
      update private.radio_emisor set latido = now(), nombre = coalesce(v_nombre, nombre), clave_id = c.id where id = 1;
    elsif (not v_vigente and not (v_id = any (e.desplazados))) or v_tomar then
      v_motivo := case when v_vigente then 'toma' when e.emisor_id is null then 'inicio' else 'vencido' end;
      insert into private.radio_traspasos (motivo, de_id, de_nombre, a_id, a_nombre, clave_id)
      values (v_motivo, e.emisor_id, e.nombre, v_id, v_nombre, c.id);
      update private.radio_emisor
         set emisor_id = v_id, nombre = v_nombre, clave_id = c.id, desde = now(), latido = now(),
             desplazados = (select coalesce(array_agg(x), '{}') from (
                              select x from unnest(case when e.emisor_id is not null then array[e.emisor_id] else '{}'::uuid[] end || array_remove(e.desplazados, v_id)) as x  -- la más reciente primero
                              limit 10) s)
       where id = 1;
    else
      raise exception 'Ocupada' using errcode = 'RD409',
        detail = jsonb_build_object('por', e.nombre, 'desde', e.desde, 'vigente', v_vigente,
                                    'desplazada', v_id = any (e.desplazados))::text;
    end if;
  end if;

  case p_accion
  when 'estado' then null;
  when 'liberar' then null;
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
    -- Fin ordenado de la emisión desde la computadora que la controla: libera el control.
    if (p_datos->>'habilitada')::boolean is false and v_id is not null
       and (select emisor_id from private.radio_emisor where id = 1) = v_id then
      insert into private.radio_traspasos (motivo, de_id, de_nombre, clave_id)
      select 'liberado', emisor_id, nombre, c.id from private.radio_emisor where id = 1;
      update private.radio_emisor set emisor_id = null, nombre = null, clave_id = null, desde = null, latido = null, desplazados = '{}' where id = 1;
    end if;
  when 'calidad' then
    update public.radio set calidad_kbps = (p_datos->>'kbps')::smallint where id = 1;
  when 'latido' then
    update public.radio set encoder_latido = now(), encoder_estado = left(coalesce(p_datos->>'estado', 'ok'), 200) where id = 1;
  else
    raise exception 'Acción desconocida' using errcode = '22023';
  end case;

  if p_accion not in ('estado', 'liberar') then
    update public.radio set actualizado_por = 'broadcast-studio' where id = 1;
  end if;
  select * into r from public.radio where id = 1;
  select * into q from private.radio_sondeo where id = 1;
  return jsonb_build_object(
    'entorno', v_ent,
    'habilitada', r.habilitada, 'calidad_kbps', r.calidad_kbps, 'partido_id', r.partido_id,
    'local', r.local, 'visitante', r.visitante, 'titulo', r.titulo,
    'marcador', case when r.marcador_local is not null then jsonb_build_array(r.marcador_local, r.marcador_visitante) end,
    'retraso_marcador', r.retraso_marcador,
    'periodo', r.periodo, 'reloj', jsonb_build_object('segundos', r.reloj_segundos, 'desde', r.reloj_desde, 'visible', r.reloj_visible),
    'servidor', jsonb_build_object('comprobado_en', q.comprobado_en, 'recibe_audio', q.activa, 'oyentes', q.oyentes),
    'emisor', private.radio_emisor_json(v_id),
    'actualizado_en', r.actualizado_en);
end;
$$;
revoke all on function public.radio_control(text, text, jsonb, jsonb) from public;
grant execute on function public.radio_control(text, text, jsonb, jsonb) to anon, authenticated;

-- Panel de la web: quién emite (solo administradores).
create function public.radio_emisor()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  return (select private.radio_emisor_json(null)
            || jsonb_build_object(
                 'entorno', (select entorno from private.radio_config where id = 1),
                 'clave', (select k.nombre from private.radio_emisor e join private.radio_claves k on k.id = e.clave_id where e.id = 1),
                 'traspasos', coalesce((select jsonb_agg(t order by t.en desc) from (
                    select en, motivo, de_nombre, a_nombre from private.radio_traspasos order by en desc limit 10) t), '[]'::jsonb)));
end;
$$;

create function public.radio_liberar_control()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare e private.radio_emisor;
begin
  if not private.es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  select * into e from private.radio_emisor where id = 1 for update;
  if e.emisor_id is not null then
    insert into private.radio_traspasos (motivo, de_id, de_nombre) values ('admin', e.emisor_id, e.nombre);
  end if;
  update private.radio_emisor set emisor_id = null, nombre = null, clave_id = null, desde = null, latido = null, desplazados = '{}' where id = 1;
  return public.radio_emisor();
end;
$$;
revoke all on function public.radio_emisor(), public.radio_liberar_control() from public, anon;
grant execute on function public.radio_emisor(), public.radio_liberar_control() to authenticated;

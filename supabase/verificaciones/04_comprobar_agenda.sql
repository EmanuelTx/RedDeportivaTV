-- =====================================================================
-- RedDeportivaTV · Comprobación de la migración 7: agenda deportiva
-- ---------------------------------------------------------------------
--   A. permisos: visitante, usuario sin permisos, sesión de recuperación
--      y administrador con contraseña
--   B. validación del servidor (fechas, horarios, textos, duplicados)
--   C. agenda pública: qué se ve según la visibilidad (y qué nunca)
--   D. límites de la consulta pública
-- Al final DESHACE TODO (rollback). Todas las filas deben decir ok = true.
-- Usa fechas de 2099 para no mezclarse con datos reales.
-- =====================================================================

begin;

create temp table resultados (n serial, prueba text, esperado text, obtenido text, ok boolean);
create temp table ctx (admin_id uuid, nota text);
grant select on ctx to anon, authenticated;

create function pg_temp.probar(p_prueba text, p_esperado text, p_obtenido text)
returns void language sql as $$
  insert into resultados (prueba, esperado, obtenido, ok)
  values (p_prueba, p_esperado, coalesce(p_obtenido, '(nada)'),
          case when p_esperado = 'bloqueado' then coalesce(p_obtenido like 'bloqueado%', false)
               else coalesce(p_obtenido = p_esperado, false) end);
$$;

create function pg_temp.como(p_rol text, p_claims text, p_sql text)
returns text language plpgsql as $$
declare v text; n bigint;
begin
  perform set_config('request.jwt.claims', p_claims, true);
  execute format('set local role %I', p_rol);
  begin
    execute p_sql;
    get diagnostics n = row_count;
    v := case when n = 0 then 'bloqueado (0 filas)' else 'permitido (' || n || ' filas)' end;
  exception when others then
    v := 'bloqueado (' || sqlstate || ': ' || left(sqlerrm, 80) || ')';
  end;
  reset role;
  return v;
end;
$$;

create function pg_temp.leer(p_rol text, p_claims text, p_sql text)
returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', p_claims, true);
  execute format('set local role %I', p_rol);
  begin
    execute p_sql into v;
  exception when others then
    v := 'error (' || sqlstate || ': ' || left(sqlerrm, 80) || ')';
  end;
  reset role;
  return v;
end;
$$;

create function pg_temp.anon() returns text language sql as $$ select '{"role":"anon"}' $$;
create function pg_temp.usuario() returns text language sql as $$
  select '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","amr":[{"method":"password"}]}' $$;
create function pg_temp.admin() returns text language sql as $$
  select json_build_object('sub', (select admin_id from ctx limit 1), 'role', 'authenticated',
                           'amr', json_build_array(json_build_object('method', 'password')))::text $$;
create function pg_temp.admin_recuperacion() returns text language sql as $$
  select json_build_object('sub', (select admin_id from ctx limit 1), 'role', 'authenticated',
                           'amr', json_build_array(json_build_object('method', 'recovery')))::text $$;

-- Administrador: el primero real (no se modifica nada de su cuenta)
do $$
declare v uuid;
begin
  select user_id into v from public.administradores order by creado_en limit 1;
  insert into ctx values (v, case when v is null then 'sin administradores' else 'administrador real' end);
end $$;
select pg_temp.probar('Hay un administrador para probar', 'disponible',
  (select case when admin_id is null then nota else 'disponible' end from ctx));

-- Campeonato oculto para comprobar que no se filtra su nombre
insert into public.campeonatos (id, nombre, slug, visible) values
  ('00000000-0000-0000-0000-00000000ac01', 'Prueba agenda visible', 'prueba-agenda-visible', true),
  ('00000000-0000-0000-0000-00000000ac02', 'Prueba agenda OCULTO', 'prueba-agenda-oculto', false);

-- ============================ A. PERMISOS ============================
select pg_temp.probar('Visitante: no puede leer la tabla agenda', 'bloqueado',
  pg_temp.como('anon', pg_temp.anon(), $q$select * from public.agenda$q$));
select pg_temp.probar('Visitante: no puede agendar', 'bloqueado',
  pg_temp.como('anon', pg_temp.anon(), $q$insert into public.agenda (titulo, fecha) values ('x', '2099-01-05')$q$));
select pg_temp.probar('Usuario sin permisos: no puede agendar', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.usuario(), $q$insert into public.agenda (titulo, fecha) values ('x', '2099-01-05')$q$));
select pg_temp.probar('Admin con sesión de RECUPERACIÓN: no puede agendar', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin_recuperacion(), $q$insert into public.agenda (titulo, fecha) values ('x', '2099-01-05')$q$));
select pg_temp.probar('Admin con contraseña: agenda una actividad pública con notas y lugar privado', 'permitido (1 filas)',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.agenda
    (id, titulo, fecha, hora_inicio, hora_fin, servicio, campeonato_id, lugar, lugar_publico, notas, estado, visibilidad)
    values ('00000000-0000-0000-0000-0000000a6e01', 'Final Copa Prueba', '2099-01-05', '15:00', '18:00', 'transmision',
            '00000000-0000-0000-0000-00000000ac01', 'Casa del cliente SECRETO', false, 'Cobrar 500 mil SECRETO tel 0981', 'confirmada', 'publica')$q$));
select pg_temp.probar('Admin: el mismo id dos veces (doble toque) no duplica', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.agenda (id, titulo, fecha)
    values ('00000000-0000-0000-0000-0000000a6e01', 'Final Copa Prueba', '2099-01-05')$q$));
select pg_temp.probar('Admin: registra quién la cargó', 'sí',
  (select case when creado_por = (select admin_id from ctx) then 'sí' else 'no' end from public.agenda where id = '00000000-0000-0000-0000-0000000a6e01'));
select pg_temp.probar('Usuario sin permisos: no ve actividades', '0',
  pg_temp.leer('authenticated', pg_temp.usuario(), $q$select count(*)::text from public.agenda$q$));
select pg_temp.probar('Usuario sin permisos: no puede cancelar', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.usuario(), $q$update public.agenda set estado = 'cancelada' where id = '00000000-0000-0000-0000-0000000a6e01'$q$));
select pg_temp.probar('Usuario sin permisos: no puede borrar', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.usuario(), $q$delete from public.agenda where id = '00000000-0000-0000-0000-0000000a6e01'$q$));
select pg_temp.probar('Admin: no puede cambiar quién la cargó', 'igual',
  (select case when pg_temp.como('authenticated', pg_temp.admin(), $q$update public.agenda set creado_por = '11111111-1111-1111-1111-111111111111' where id = '00000000-0000-0000-0000-0000000a6e01'$q$) like 'permitido%'
                and (select creado_por from public.agenda where id = '00000000-0000-0000-0000-0000000a6e01') = (select admin_id from ctx)
              then 'igual' else 'cambió' end));

-- ============================ B. VALIDACIÓN ============================
select pg_temp.probar('Fin antes del inicio: rechazado', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.agenda (titulo, fecha, hora_inicio, hora_fin) values ('x', '2099-01-06', '18:00', '15:00')$q$));
select pg_temp.probar('Hora de fin sin inicio: rechazada', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.agenda (titulo, fecha, hora_fin) values ('x', '2099-01-06', '15:00')$q$));
select pg_temp.probar('Nombre vacío o solo espacios: rechazado', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.agenda (titulo, fecha) values ('   ', '2099-01-06')$q$));
select pg_temp.probar('Fecha imposible (año 1990): rechazada', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.agenda (titulo, fecha) values ('x', '1990-01-06')$q$));
select pg_temp.probar('Servicio inexistente: rechazado', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.agenda (titulo, fecha, servicio) values ('x', '2099-01-06', 'pagos')$q$));
select pg_temp.probar('Visibilidad inexistente: rechazada', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.agenda (titulo, fecha, visibilidad) values ('x', '2099-01-06', 'todos')$q$));
select pg_temp.probar('Todo el día con horas y lugar vacío: se acepta', 'permitido (1 filas)',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.agenda (id, titulo, fecha, todo_el_dia, hora_inicio, lugar)
      values ('00000000-0000-0000-0000-0000000a6e09', '  Bloqueado   por viaje ', '2099-01-07', true, '10:00', '   ')$q$));
select pg_temp.probar('Todo el día: las horas se descartan y los espacios se limpian', 'Bloqueado por viaje|||',
  (select titulo || '|' || coalesce(hora_inicio::text, '') || '|' || coalesce(hora_fin::text, '') || '|' || coalesce(lugar, '')
   from public.agenda where id = '00000000-0000-0000-0000-0000000a6e09'));

-- Más actividades del mismo día (varias el mismo día están permitidas)
select pg_temp.probar('Admin: varias actividades el mismo día (reserva, privada, no disponible, cancelada, lugar público, campeonato oculto)', 'permitido (6 filas)',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.agenda
    (titulo, fecha, hora_inicio, hora_fin, servicio, campeonato_id, lugar, lugar_publico, notas, estado, visibilidad, todo_el_dia) values
    ('Cumple de Juan RESERVA-NOMBRE', '2099-01-05', '09:00', '11:00', 'fotografia', null, 'Lugar R', true, 'nota R', 'pendiente', 'reserva', false),
    ('Médico PRIVADO-NOMBRE', '2099-01-05', '12:00', '13:00', 'otro', null, 'Hospital', true, 'nota P', 'confirmada', 'privada', false),
    ('Viaje NODISP-NOMBRE', '2099-01-08', null, null, 'no_disponible', null, null, false, 'nota N', 'confirmada', 'publica', true),
    ('Cancelado CANCEL-NOMBRE', '2099-01-05', '19:00', '20:00', 'fotografia', null, null, false, null, 'cancelada', 'publica', false),
    ('Liga abierta', '2099-01-09', '16:00', null, 'fotografia', null, 'Polideportivo', true, null, 'confirmada', 'publica', false),
    ('Copa oculta', '2099-01-10', null, null, 'cobertura', '00000000-0000-0000-0000-00000000ac02', null, false, null, 'pendiente', 'publica', false)$q$));

-- ============================ C. AGENDA PÚBLICA ============================
select pg_temp.probar('Visitante: la agenda pública responde', 'permitido',
  (select case when pg_temp.leer('anon', pg_temp.anon(), $q$select count(*)::text from public.agenda_publica('2099-01-01', '2099-01-31')$q$) ~ '^[0-9]+$' then 'permitido' else 'error' end));
select pg_temp.probar('Lo cancelado no aparece (7 activas de 8)', '7',
  pg_temp.leer('anon', pg_temp.anon(), $q$select count(*)::text from public.agenda_publica('2099-01-01', '2099-01-31')$q$));
select pg_temp.probar('Nunca salen notas internas, lugar privado ni nombres de reservas/privadas/no disponibles', '0',
  pg_temp.leer('anon', pg_temp.anon(), $q$select count(*)::text from public.agenda_publica('2099-01-01', '2099-01-31') r
    where r::text ~ '(SECRETO|nota [RPN]|RESERVA-NOMBRE|PRIVADO-NOMBRE|NODISP-NOMBRE|CANCEL-NOMBRE|Hospital|Lugar R|OCULTO)'$q$));
select pg_temp.probar('Pública: nombre, servicio, horario, campeonato y estado', 'Final Copa Prueba|transmision|15:00:00|18:00:00|Prueba agenda visible|confirmada|',
  pg_temp.leer('anon', pg_temp.anon(), $q$select titulo || '|' || servicio || '|' || hora_inicio || '|' || hora_fin || '|' || campeonato || '|' || estado || '|' || coalesce(lugar, '')
    from public.agenda_publica('2099-01-05', '2099-01-05') where tipo = 'publica'$q$));
select pg_temp.probar('Pública con «mostrar el lugar»: se ve el lugar', 'Polideportivo',
  pg_temp.leer('anon', pg_temp.anon(), $q$select lugar from public.agenda_publica('2099-01-09', '2099-01-09')$q$));
select pg_temp.probar('Reserva: solo «reservado», horario y estado', 'reserva|||09:00:00|11:00:00|pendiente',
  pg_temp.leer('anon', pg_temp.anon(), $q$select tipo || '|' || coalesce(titulo, '') || '|' || coalesce(servicio, '') || '|' || hora_inicio || '|' || hora_fin || '|' || estado
    from public.agenda_publica('2099-01-05', '2099-01-05') where tipo = 'reserva'$q$));
select pg_temp.probar('Privada: solo un horario ocupado (sin nombre, servicio, estado ni lugar)', 'ocupado|12:00:00|13:00:00|||||',
  pg_temp.leer('anon', pg_temp.anon(), $q$select tipo || '|' || hora_inicio || '|' || hora_fin || '|' || coalesce(titulo, '') || '|' || coalesce(servicio, '') || '|' || coalesce(estado, '') || '|' || coalesce(lugar, '') || '|' || coalesce(campeonato, '')
    from public.agenda_publica('2099-01-05', '2099-01-05') where tipo = 'ocupado'$q$));
select pg_temp.probar('Fecha no disponible: solo «no disponible», todo el día', 'no_disponible|true||',
  pg_temp.leer('anon', pg_temp.anon(), $q$select tipo || '|' || todo_el_dia || '|' || coalesce(titulo, '') || '|' || coalesce(estado, '')
    from public.agenda_publica('2099-01-08', '2099-01-08')$q$));
select pg_temp.probar('Campeonato oculto: la actividad se ve, el nombre del campeonato no', 'Copa oculta|',
  pg_temp.leer('anon', pg_temp.anon(), $q$select titulo || '|' || coalesce(campeonato, '') from public.agenda_publica('2099-01-10', '2099-01-10')$q$));
select pg_temp.probar('Servicios en paralelo: solo «cobertura completa» y «no disponible» ocupan a todo el equipo', '01-05 f,01-05 f,01-05 f,01-08 t,01-09 f,01-10 t',
  pg_temp.leer('anon', pg_temp.anon(), $q$select string_agg(to_char(fecha, 'MM-DD') || ' ' || left(ocupa_todo::text, 1), ',' order by fecha, ocupa_todo::text)
    from public.agenda_publica('2099-01-05', '2099-01-10') where fecha <> '2099-01-07'$q$));
select pg_temp.probar('Privada: «ocupa todo» no revela el servicio', 'ocupado|false|',
  pg_temp.leer('anon', pg_temp.anon(), $q$select tipo || '|' || ocupa_todo || '|' || coalesce(servicio, '')
    from public.agenda_publica('2099-01-05', '2099-01-05') where tipo = 'ocupado'$q$));
select pg_temp.probar('Admin: cancela la actividad del 9/1','permitido (1 filas)',
  pg_temp.como('authenticated', pg_temp.admin(), $q$update public.agenda set estado = 'cancelada' where fecha = '2099-01-09'$q$));
select pg_temp.probar('Al cancelar, la fecha deja de figurar reservada', '0',
  pg_temp.leer('anon', pg_temp.anon(), $q$select count(*)::text from public.agenda_publica('2099-01-09', '2099-01-09')$q$));

-- ============================ D. LÍMITES ============================
select pg_temp.probar('Más de dos meses por consulta: rechazado', 'error',
  (select left(pg_temp.leer('anon', pg_temp.anon(), $q$select count(*)::text from public.agenda_publica('2099-01-01', '2099-06-30')$q$), 5)));
select pg_temp.probar('Período al revés: rechazado', 'error',
  (select left(pg_temp.leer('anon', pg_temp.anon(), $q$select count(*)::text from public.agenda_publica('2099-02-01', '2099-01-01')$q$), 5)));
select pg_temp.probar('Visitante: no puede ejecutar la función interna de limpieza', 'error',
  (select left(pg_temp.leer('anon', pg_temp.anon(), $q$select private.normalizar_agenda()::text$q$), 5)));

-- =====================================================================
select n, ok, prueba, esperado, obtenido from (
  select 0 as n, coalesce(bool_and(ok), false) as ok,
         'RESUMEN: ' || count(*) filter (where ok) || ' de ' || count(*) || ' pruebas ok' as prueba,
         count(*)::text as esperado, (count(*) filter (where ok))::text as obtenido
  from resultados
  union all
  select n, ok, prueba, esperado, obtenido from resultados) x
order by (n = 0) desc, ok, n;

rollback;  -- deshace TODO

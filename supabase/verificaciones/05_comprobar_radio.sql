-- =====================================================================
-- RedDeportivaTV · Comprobación de la migración 8: RedDeportiva Radio
-- ---------------------------------------------------------------------
--   A. permisos: visitante, usuario sin permisos, sesión de recuperación,
--      administrador con contraseña (tablas, funciones, imágenes)
--   B. control con clave (Broadcast Studio): válida, inválida, revocada
--   C. lo que ve el visitante (radio_publica): sin datos internos,
--      patrocinadores, escudos y retraso del marcador
--   D. estadísticas y lectura del estado de Icecast
--   E. validación de direcciones y datos
-- Al final DESHACE TODO (rollback). Todas las filas deben decir ok = true.
-- =====================================================================

begin;

create temp table resultados (n serial, prueba text, esperado text, obtenido text, ok boolean);
create temp table ctx (admin_id uuid, nota text);
create temp table claves (nombre text, valor text);
grant select on ctx, claves to anon, authenticated;

create function pg_temp.probar(p_prueba text, p_esperado text, p_obtenido text)
returns void language sql as $$
  insert into resultados (prueba, esperado, obtenido, ok)
  values (p_prueba, p_esperado, coalesce(p_obtenido, '(nada)'),
          case when p_esperado = 'bloqueado' then coalesce(p_obtenido like 'bloqueado%', false)
               when p_esperado like 'error%' then coalesce(p_obtenido like p_esperado || '%', false)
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
-- Control como lo hace /api/radio/control (rol anon + clave)
create function pg_temp.control(p_clave text, p_accion text, p_datos text default '{}')
returns text language sql as $$
  select pg_temp.leer('anon', pg_temp.anon(),
    format('select public.radio_control(%L, %L, %L::jsonb)::text', p_clave, p_accion, p_datos)) $$;
create function pg_temp.publica() returns jsonb language sql as $$
  select pg_temp.leer('anon', pg_temp.anon(), 'select public.radio_publica()::text')::jsonb $$;

do $$
declare v uuid;
begin
  select user_id into v from public.administradores order by creado_en limit 1;
  insert into ctx values (v, case when v is null then 'sin administradores' else 'administrador real' end);
end $$;
select pg_temp.probar('Hay un administrador para probar', 'disponible',
  (select case when admin_id is null then nota else 'disponible' end from ctx));

-- Datos de prueba: campeonato, partido y estado inicial conocido de la radio
insert into public.campeonatos (id, nombre, slug, visible) values
  ('00000000-0000-0000-0000-0000000ad101', 'Prueba radio', 'prueba-radio', true);
insert into public.partidos (id, campeonato_id, equipo_local, equipo_visitante) values
  ('00000000-0000-0000-0000-0000000ad201', '00000000-0000-0000-0000-0000000ad101', 'Halcones FC', 'Toros del Este');
update public.radio set habilitada = false, audio_url = null, estado_url = null, partido_id = null,
  local = null, visitante = null, titulo = null, video_url = null, marcador_local = null, marcador_visitante = null,
  reloj_segundos = 0, reloj_desde = null, reloj_visible = false, periodo = null, retraso_marcador = 8 where id = 1;

-- ============================ A. PERMISOS ============================
select pg_temp.probar('Visitante: no lee la tabla radio', 'bloqueado',
  pg_temp.como('anon', pg_temp.anon(), $q$select * from public.radio$q$));
select pg_temp.probar('Visitante: no prende la radio', 'bloqueado',
  pg_temp.como('anon', pg_temp.anon(), $q$update public.radio set habilitada = true where id = 1$q$));
select pg_temp.probar('Visitante: no cambia el marcador', 'bloqueado',
  pg_temp.como('anon', pg_temp.anon(), $q$update public.radio set marcador_local = 5, marcador_visitante = 0 where id = 1$q$));
select pg_temp.probar('Visitante: no agrega patrocinadores', 'bloqueado',
  pg_temp.como('anon', pg_temp.anon(), $q$insert into public.radio_patrocinadores (nombre) values ('x')$q$));
select pg_temp.probar('Visitante: no agrega escudos', 'bloqueado',
  pg_temp.como('anon', pg_temp.anon(), $q$insert into public.escudos (equipo, imagen) values ('x', 'escudos/00000000-0000-0000-0000-000000000001.png')$q$));
select pg_temp.probar('Visitante: no lee estadísticas (tabla)', 'bloqueado',
  pg_temp.como('anon', pg_temp.anon(), $q$select * from public.radio_sesiones$q$));
select pg_temp.probar('Visitante: no lee estadísticas (función)', 'error (42501',
  pg_temp.leer('anon', pg_temp.anon(), $q$select count(*)::text from public.radio_estadisticas(90)$q$));
select pg_temp.probar('Visitante: no crea claves', 'error (42501',
  pg_temp.leer('anon', pg_temp.anon(), $q$select public.radio_crear_clave('x')$q$));
select pg_temp.probar('Visitante: no ve las claves', 'error (42501',
  pg_temp.leer('anon', pg_temp.anon(), $q$select count(*)::text from public.radio_claves()$q$));
select pg_temp.probar('Visitante: no lee private.radio_claves', 'error (42501',
  pg_temp.leer('anon', pg_temp.anon(), $q$select count(*)::text from private.radio_claves$q$));
select pg_temp.probar('Visitante: no ejecuta el registro de estadísticas', 'error (42501',
  pg_temp.leer('anon', pg_temp.anon(), $q$select private.radio_registrar(true, 99)::text$q$));
select pg_temp.probar('Visitante: no ejecuta funciones internas de la radio', 'ninguna',
  (select coalesce(string_agg(p.proname, ','), 'ninguna') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname in ('escudo_de', 'clave_equipo', 'url_audio_valida', 'radio_marcador_cambio',
          'radio_registrar', 'radio_sondear', 'radio_leer_estado') and has_function_privilege('anon', p.oid, 'execute')));
select pg_temp.probar('Visitante: no sube imágenes a radio-medios', 'bloqueado',
  pg_temp.como('anon', pg_temp.anon(), $q$insert into storage.objects (bucket_id, name) values ('radio-medios', 'escudos/00000000-0000-0000-0000-000000000001.png')$q$));

select pg_temp.probar('Usuario sin permisos: no cambia la radio', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.usuario(), $q$update public.radio set habilitada = true where id = 1$q$));
select pg_temp.probar('Usuario sin permisos: no ve la configuración', '0',
  pg_temp.leer('authenticated', pg_temp.usuario(), $q$select count(*)::text from public.radio$q$));
select pg_temp.probar('Usuario sin permisos: no agrega patrocinadores', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.usuario(), $q$insert into public.radio_patrocinadores (nombre) values ('x')$q$));
select pg_temp.probar('Usuario sin permisos: no crea claves', 'error (42501',
  pg_temp.leer('authenticated', pg_temp.usuario(), $q$select public.radio_crear_clave('x')$q$));
select pg_temp.probar('Usuario sin permisos: no sube imágenes', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.usuario(), $q$insert into storage.objects (bucket_id, name) values ('radio-medios', 'escudos/00000000-0000-0000-0000-000000000001.png')$q$));
select pg_temp.probar('Admin con sesión de RECUPERACIÓN: no cambia la radio', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin_recuperacion(), $q$update public.radio set habilitada = true where id = 1$q$));
select pg_temp.probar('Admin con sesión de RECUPERACIÓN: no crea claves', 'error (42501',
  pg_temp.leer('authenticated', pg_temp.admin_recuperacion(), $q$select public.radio_crear_clave('x')$q$));

select pg_temp.probar('Admin: configura y prende la radio', 'permitido (1 filas)',
  pg_temp.como('authenticated', pg_temp.admin(), $q$update public.radio set habilitada = true,
    audio_url = 'https://radio.ejemplo.com/vivo', estado_url = 'https://radio.ejemplo.com/status-json.xsl',
    partido_id = '00000000-0000-0000-0000-0000000ad201', marcador_local = 0, marcador_visitante = 0 where id = 1$q$));
select pg_temp.probar('Admin: no puede crear una segunda fila de radio', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.radio (id) values (2)$q$));
select pg_temp.probar('Admin: agrega patrocinadores', 'permitido (3 filas)',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.radio_patrocinadores (nombre, orden, hasta, enlace) values
    ('Patro común', 1, null, 'https://ejemplo.com'), ('Patro vencido', 2, '2020-01-01', null), ('Patro dos', 3, null, null)$q$));
select pg_temp.probar('Admin: escudo general y escudo del campeonato', 'permitido (2 filas)',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.escudos (equipo, imagen, campeonato_id) values
    ('Halcones FC', 'escudos/00000000-0000-0000-0000-0000000e5c01.png', null),
    ('halcones  fc', 'escudos/00000000-0000-0000-0000-0000000e5c02.webp', '00000000-0000-0000-0000-0000000ad101')$q$));
select pg_temp.probar('Admin: el mismo equipo dos veces en el mismo ámbito no se duplica', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.escudos (equipo, imagen) values ('HALCONES FC', 'escudos/00000000-0000-0000-0000-0000000e5c03.png')$q$));
select pg_temp.probar('Admin: sube un escudo con nombre válido', 'permitido (1 filas)',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into storage.objects (bucket_id, name) values ('radio-medios', 'escudos/00000000-0000-0000-0000-0000000e5c09.png')$q$));
select pg_temp.probar('Admin: no sube con un nombre arbitrario', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into storage.objects (bucket_id, name) values ('radio-medios', 'otra/cosa.svg')$q$));

-- ============================ B. CONTROL CON CLAVE ============================
insert into claves select 'buena', pg_temp.leer('authenticated', pg_temp.admin(), $q$select public.radio_crear_clave('Broadcast Studio prueba')$q$);
insert into claves select 'revocar', pg_temp.leer('authenticated', pg_temp.admin(), $q$select public.radio_crear_clave('Para revocar')$q$);
select pg_temp.probar('Admin: crea una clave con el formato rdtvr_', 'sí',
  (select case when valor ~ '^rdtvr_[0-9a-f]{64}$' then 'sí' else valor end from claves where nombre = 'buena'));
select pg_temp.probar('La base NO guarda la clave, solo su huella', '0',
  (select count(*)::text from private.radio_claves c, claves k where c.huella = k.valor or c.prefijo = k.valor));
select pg_temp.probar('La huella guardada es SHA-256 de la clave', '1',
  (select count(*)::text from private.radio_claves c, claves k
    where k.nombre = 'buena' and c.huella = encode(sha256(convert_to(k.valor, 'UTF8')), 'hex')));
select pg_temp.probar('Admin: lista sus claves (sin el valor)', 'sí',
  (select case when pg_temp.leer('authenticated', pg_temp.admin(), $q$select string_agg(prefijo, ',') from public.radio_claves() where revocada_en is null$q$) not like '%' || (select right(valor, 20) from claves where nombre = 'buena') || '%' then 'sí' else 'no' end));

select pg_temp.probar('Control sin clave: rechazado', 'error (28000',
  pg_temp.control(null, 'estado'));
select pg_temp.probar('Control con clave mal formada: rechazado', 'error (28000',
  pg_temp.control('abc', 'estado'));
select pg_temp.probar('Control con clave inventada (formato correcto): rechazado', 'error (28000',
  pg_temp.control('rdtvr_' || repeat('a', 64), 'marcador', '{"local":9,"visitante":9}'));
select pg_temp.probar('Control con clave válida: lee el estado', 'true',
  (pg_temp.control((select valor from claves where nombre = 'buena'), 'estado')::jsonb ->> 'habilitada'));
select pg_temp.probar('Control válido: cambia el marcador', '[2, 1]',
  (pg_temp.control((select valor from claves where nombre = 'buena'), 'marcador', '{"local":2,"visitante":1}')::jsonb ->> 'marcador'));
select pg_temp.probar('Control válido: queda registrado como Broadcast Studio', 'broadcast-studio',
  (select actualizado_por from public.radio where id = 1));
select pg_temp.probar('Control válido: reloj fijado en 20:00', '1200',
  (pg_temp.control((select valor from claves where nombre = 'buena'), 'reloj', '{"accion":"fijar","segundos":1200,"periodo":"2T"}')::jsonb -> 'reloj' ->> 'segundos'));
select pg_temp.control((select valor from claves where nombre = 'buena'), 'latido', '{"estado":"FFmpeg ok"}');
select pg_temp.probar('Control válido: latido del codificador', 'FFmpeg ok',
  (select encoder_estado from public.radio where id = 1));
select pg_temp.probar('Control válido: acción desconocida → error de datos', 'error (22023',
  pg_temp.control((select valor from claves where nombre = 'buena'), 'borrar_todo'));
select pg_temp.probar('Control válido: marcador fuera de rango → rechazado', 'error (23514',
  pg_temp.control((select valor from claves where nombre = 'buena'), 'marcador', '{"local":120,"visitante":0}'));
select pg_temp.probar('Control válido: partido inexistente → rechazado', 'error (23503',
  pg_temp.control((select valor from claves where nombre = 'buena'), 'partido', '{"partido_id":"00000000-0000-0000-0000-00000000dead"}'));
select pg_temp.probar('Control válido: calidad inválida → rechazada', 'error (23514',
  pg_temp.control((select valor from claves where nombre = 'buena'), 'calidad', '{"kbps":300}'));
select pg_temp.probar('Control: no puede cambiar la dirección del audio (no existe esa acción)', 'error (22023',
  pg_temp.control((select valor from claves where nombre = 'buena'), 'configurar', '{"audio_url":"https://malo.example/x"}'));
select pg_temp.probar('La dirección del audio sigue intacta', 'https://radio.ejemplo.com/vivo',
  (select audio_url from public.radio where id = 1));
select pg_temp.probar('Clave antes de revocar: funciona', 'true',
  (pg_temp.control((select valor from claves where nombre = 'revocar'), 'estado')::jsonb ->> 'habilitada'));
select pg_temp.probar('Admin: revoca una clave', 'ok',
  (select coalesce(nullif(pg_temp.leer('authenticated', pg_temp.admin(),
     format('select public.radio_revocar_clave(%L)::text', (select c.id from private.radio_claves c, claves k
       where k.nombre = 'revocar' and c.huella = encode(sha256(convert_to(k.valor, 'UTF8')), 'hex')))), ''), 'ok')));
select pg_temp.probar('Clave revocada: rechazada', 'error (28000',
  pg_temp.control((select valor from claves where nombre = 'revocar'), 'marcador', '{"local":7,"visitante":7}'));
select pg_temp.probar('La clave revocada no cambió nada', '2-1',
  (select marcador_local || '-' || marcador_visitante from public.radio where id = 1));
do $$ begin
  for i in 1..10 loop
    perform pg_temp.leer('authenticated', pg_temp.admin(), format('select public.radio_crear_clave(%L)', 'extra ' || i));
  end loop;
end $$;
select pg_temp.probar('Como máximo 5 claves vigentes', '5',
  (select count(*)::text from private.radio_claves where revocada_en is null));

-- ============================ C. LO QUE VE EL VISITANTE ============================
select pg_temp.probar('Visitante: ve la radio habilitada con su partido', 'Halcones FC vs Toros del Este',
  (select (j->>'local') || ' vs ' || (j->>'visitante') from pg_temp.publica() j));
select pg_temp.probar('Visitante: no recibe datos internos (claves, oyentes, latido, quién cambió)', 'ninguno',
  (select coalesce(string_agg(k, ','), 'ninguno') from jsonb_object_keys(pg_temp.publica()) k
    where k in ('encoder_latido', 'encoder_estado', 'actualizado_por', 'oyentes', 'huella', 'claves', 'anuncios_sonoros', 'fuente_detalle')));
select pg_temp.probar('Visitante: escudo del campeonato antes que el general', 'escudos/00000000-0000-0000-0000-0000000e5c02.webp',
  (pg_temp.publica() ->> 'escudo_local'));
select pg_temp.probar('Visitante: patrocinadores vigentes (sin el vencido)', 'Patro común,Patro dos',
  (select string_agg(x->>'nombre', ',' order by x->>'nombre') from jsonb_array_elements(pg_temp.publica() -> 'patrocinadores') x));
update public.radio_patrocinadores set exclusivo = true where nombre = 'Patro dos';
select pg_temp.probar('Visitante: con un exclusivo, solo se ve ese', 'Patro dos',
  (select string_agg(x->>'nombre', ',') from jsonb_array_elements(pg_temp.publica() -> 'patrocinadores') x));
select pg_temp.probar('Video: la radio no inventa un enlace de video', '(nada)',
  coalesce(pg_temp.publica() ->> 'video_url', '(nada)'));

-- Retraso del marcador (el audio llega unos segundos tarde)
update public.radio set marcador_cambio_en = now() - interval '1 hour' where id = 1;   -- el 2-1 ya «se escuchó»
update public.radio set marcador_local = 3 where id = 1;                              -- gol: 3-1
select pg_temp.probar('Gol nuevo: durante el retraso se ve el marcador anterior', '[2, 1]',
  (pg_temp.publica() -> 'cambio' ->> 'previo'));
select pg_temp.probar('Gol nuevo: el marcador nuevo también viaja (para mostrarlo al vencer)', '[3, 1]',
  (pg_temp.publica() ->> 'marcador'));
select pg_temp.probar('Retraso informado al visitante', '8', (pg_temp.publica() ->> 'retraso'));
update public.radio set marcador_visitante = 2 where id = 1;                          -- otro gol enseguida: 3-2
select pg_temp.probar('Dos goles seguidos: sigue viéndose el que el oyente escucha', '[2, 1]',
  (pg_temp.publica() -> 'cambio' ->> 'previo'));
update public.radio set marcador_cambio_en = now() - interval '9 seconds' where id = 1;
select pg_temp.probar('Pasado el retraso: no hay cambio pendiente', '(nada)',
  coalesce(pg_temp.publica() ->> 'cambio', '(nada)'));
update public.radio set partido_id = null where id = 1;
update public.radio set partido_id = '00000000-0000-0000-0000-0000000ad201' where id = 1;
select pg_temp.probar('Cambiar de partido borra el cambio pendiente', '(nada)',
  coalesce((select marcador_cambio_en::text from public.radio where id = 1), '(nada)'));

update public.radio set habilitada = false where id = 1;
select pg_temp.probar('Radio apagada: el visitante solo sabe que está apagada', '{"habilitada": false}',
  pg_temp.publica()::text);

-- ============================ D. ESTADÍSTICAS ============================
select pg_temp.probar('Estado de Icecast con una fuente', 'true,12',
  (select activa || ',' || oyentes from private.radio_leer_estado(
    '{"icestats":{"source":{"listenurl":"http://x:8000/vivo","listeners":12}}}', '/vivo')));
select pg_temp.probar('Estado de Icecast con varias fuentes', 'true,4',
  (select activa || ',' || oyentes from private.radio_leer_estado(
    '{"icestats":{"source":[{"listenurl":"http://x/otra","listeners":50},{"listenurl":"http://x/vivo","listeners":4}]}}', '/vivo')));
select pg_temp.probar('Estado de Icecast sin fuente', 'false,0',
  (select activa || ',' || oyentes from private.radio_leer_estado('{"icestats":{"admin":"x"}}', '/vivo')));
delete from public.radio_sesiones;
select private.radio_registrar(true, 5, '2099-01-01 20:00:10+00');
select private.radio_registrar(true, 9, '2099-01-01 20:01:10+00');
select private.radio_registrar(true, 7, '2099-01-01 20:02:10+00');
select private.radio_registrar(false, 0, '2099-01-01 20:03:10+00');
select pg_temp.probar('Una emisión = una sesión con pico y promedio', '1 sesión, pico 9, 3 muestras, suma 21',
  (select count(*) || ' sesión, pico ' || max(pico) || ', ' || max(muestras) || ' muestras, suma ' || max(suma_oyentes)
     from public.radio_sesiones where fin is not null));
select pg_temp.probar('Admin: ve las estadísticas', '1',
  pg_temp.leer('authenticated', pg_temp.admin(), $q$select count(*)::text from public.radio_estadisticas(730) where inicio > '2099-01-01'$q$));
select pg_temp.probar('Usuario sin permisos: no ve las estadísticas', 'error (42501',
  pg_temp.leer('authenticated', pg_temp.usuario(), $q$select count(*)::text from public.radio_estadisticas(90)$q$));
select pg_temp.probar('El sondeo está programado (cada minuto; cada 10 s desde M10)', '1',
  (select count(*)::text from cron.job where jobname = 'rdtv-radio-sondeo' and schedule in ('* * * * *', '10 seconds')));

-- ============================ E. VALIDACIÓN ============================
select pg_temp.probar('Audio por http público: rechazado', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$update public.radio set audio_url = 'http://radio.ejemplo.com/vivo' where id = 1$q$));
select pg_temp.probar('Audio con javascript:: rechazado', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$update public.radio set audio_url = 'javascript:alert(1)' where id = 1$q$));
select pg_temp.probar('Audio por http en la red de la casa (pruebas): aceptado', 'permitido (1 filas)',
  pg_temp.como('authenticated', pg_temp.admin(), $q$update public.radio set audio_url = 'http://192.168.1.40:8000/vivo' where id = 1$q$));
select pg_temp.probar('Calidad que no es 64/96/128: rechazada', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$update public.radio set calidad_kbps = 320 where id = 1$q$));
select pg_temp.probar('Marcador a medias (solo local): rechazado', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$update public.radio set marcador_local = 1, marcador_visitante = null where id = 1$q$));
select pg_temp.probar('Retraso de más de 60 s: rechazado', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$update public.radio set retraso_marcador = 90 where id = 1$q$));
select pg_temp.probar('Video que no es https: rechazado', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$update public.radio set video_url = 'http://youtube.com/x' where id = 1$q$));
select pg_temp.probar('Patrocinador con enlace no https: rechazado', 'bloqueado',
  pg_temp.como('authenticated', pg_temp.admin(), $q$insert into public.radio_patrocinadores (nombre, enlace) values ('x', 'javascript:alert(1)')$q$));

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

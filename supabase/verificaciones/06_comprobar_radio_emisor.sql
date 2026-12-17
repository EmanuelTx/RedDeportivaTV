-- Verificación de M9 (una sola computadora controla la emisión). Correr SOLO en PRUEBAS:
--   node pruebas/entorno/ejecutar-sql.mjs --archivo supabase/verificaciones/06_comprobar_radio_emisor.sql
-- Todo dentro de una transacción que se DESHACE al final: no deja claves, traspasos ni cambios.
begin;
create temporary table resultado (n serial, ok boolean, prueba text) on commit drop;

do $$
declare
  kp text := 'rdtvp_' || repeat('a', 64);   -- clave de PRUEBAS (solo existe dentro de esta transacción)
  kr text := 'rdtvr_' || repeat('b', 64);   -- clave con prefijo de PRODUCCIÓN
  pcA jsonb := '{"id":"11111111-1111-4111-8111-111111111111","nombre":"Notebook RDTV"}';
  pcB jsonb := '{"id":"22222222-2222-4222-8222-222222222222","nombre":"PC estudio"}';
  pcBt jsonb := '{"id":"22222222-2222-4222-8222-222222222222","nombre":"PC estudio","tomar":true}';
  pcAt jsonb := '{"id":"11111111-1111-4111-8111-111111111111","nombre":"Notebook RDTV","tomar":true}';
  j jsonb; v_estado text; v_det text; v_msg text;
  procedure_ok boolean;
begin
  insert into private.radio_claves (nombre, huella, prefijo) values
    ('verificacion-p', encode(sha256(convert_to(kp, 'UTF8')), 'hex'), left(kp, 12)),
    ('verificacion-r', encode(sha256(convert_to(kr, 'UTF8')), 'hex'), left(kr, 12));
  update private.radio_emisor set emisor_id = null, nombre = null, desde = null, latido = null, desplazados = '{}' where id = 1;

  insert into resultado (ok, prueba) values ((select entorno from private.radio_config) = 'pruebas', 'la base se identifica como PRUEBAS');
  insert into resultado (ok, prueba) values (private.radio_prefijo() = 'rdtvp_', 'claves nuevas con prefijo rdtvp_');

  -- 1. Clave de producción en la base de pruebas
  begin
    perform public.radio_control(kr, 'estado', '{}', pcA);
    insert into resultado (ok, prueba) values (false, 'clave de producción rechazada en pruebas');
  exception when sqlstate '28000' then
    get stacked diagnostics v_msg = message_text;
    insert into resultado (ok, prueba) values (v_msg like 'Esta clave es de Producción%', 'clave de producción rechazada en pruebas con mensaje claro: ' || v_msg);
  end;

  -- 2. A toma el control al primer cambio
  j := public.radio_control(kp, 'partido', '{"local":"Verif A","visitante":"Verif B"}', pcA);
  insert into resultado (ok, prueba) values ((j->'emisor'->>'propio')::boolean and j->>'entorno' = 'pruebas' and j->'emisor'->>'nombre' = 'Notebook RDTV', 'A toma el control libre (respuesta: entorno y emisor propio)');
  insert into resultado (ok, prueba) values ((select motivo from private.radio_traspasos order by id desc limit 1) = 'inicio', 'traspaso registrado: inicio');

  -- 3. B no puede mientras A está vigente
  begin
    perform public.radio_control(kp, 'marcador', '{"local":1,"visitante":0}', pcB);
    insert into resultado (ok, prueba) values (false, 'B rechazada mientras A emite');
  exception when sqlstate 'RD409' then
    get stacked diagnostics v_det = pg_exception_detail;
    insert into resultado (ok, prueba) values ((v_det::jsonb->>'por') = 'Notebook RDTV', 'B rechazada mientras A emite (dice quién: ' || (v_det::jsonb->>'por') || ')');
  end;
  j := public.radio_control(kp, 'estado', '{}', pcB);
  insert into resultado (ok, prueba) values ((j->'emisor'->>'vigente')::boolean and not (j->'emisor'->>'propio')::boolean, 'B puede consultar el estado y ve que otra computadora emite');

  -- 4. Instalación anterior (sin identificador) bloqueada mientras A emite
  begin
    perform public.radio_control(kp, 'latido', '{"estado":"viejo"}', null);
    insert into resultado (ok, prueba) values (false, 'BS anterior rechazado mientras otra computadora controla');
  exception when sqlstate 'RD409' then
    insert into resultado (ok, prueba) values (true, 'BS anterior rechazado mientras otra computadora controla');
  end;

  -- 5. Recuperación: A con el latido vencido (cierre inesperado) lo retoma sola
  update private.radio_emisor set latido = now() - interval '5 minutes' where id = 1;
  j := public.radio_control(kp, 'latido', '{"estado":"volví"}', pcA);
  insert into resultado (ok, prueba) values ((j->'emisor'->>'propio')::boolean and (j->'emisor'->>'vigente')::boolean, 'la misma computadora retoma el control tras un cierre inesperado');

  -- 6. B toma el control con confirmación
  j := public.radio_control(kp, 'latido', '{"estado":"tomo"}', pcBt);
  insert into resultado (ok, prueba) values ((j->'emisor'->>'propio')::boolean and j->'emisor'->>'nombre' = 'PC estudio', 'B toma el control con «Tomar el control»');
  insert into resultado (ok, prueba) values ((select motivo from private.radio_traspasos order by id desc limit 1) = 'toma', 'traspaso registrado: toma');

  -- 7. A (desplazada) no lo recupera sola, ni siquiera cuando el de B vence
  begin
    perform public.radio_control(kp, 'marcador', '{"local":2,"visitante":0}', pcA);
    insert into resultado (ok, prueba) values (false, 'A desplazada rechazada');
  exception when sqlstate 'RD409' then
    get stacked diagnostics v_det = pg_exception_detail;
    insert into resultado (ok, prueba) values ((v_det::jsonb->>'desplazada')::boolean, 'A desplazada rechazada (sabe que la desplazaron)');
  end;
  update private.radio_emisor set latido = now() - interval '91 seconds' where id = 1;
  j := public.radio_control(kp, 'estado', '{}', pcA);
  insert into resultado (ok, prueba) values (not (j->'emisor'->>'vigente')::boolean, 'a los 90 s sin noticias el control de B vence');
  begin
    perform public.radio_control(kp, 'latido', '{}', pcA);
    insert into resultado (ok, prueba) values (false, 'A desplazada no recupera sola el control vencido');
  exception when sqlstate 'RD409' then
    insert into resultado (ok, prueba) values (true, 'A desplazada no recupera sola el control vencido');
  end;
  j := public.radio_control(kp, 'latido', '{}', pcAt);
  insert into resultado (ok, prueba) values ((j->'emisor'->>'propio')::boolean, 'A lo recupera solo confirmando «Tomar el control»');
  insert into resultado (ok, prueba) values ((select motivo from private.radio_traspasos order by id desc limit 1) = 'vencido', 'traspaso registrado: vencido');

  -- 8. Una tercera computadora (nunca desplazada) toma un control vencido sin confirmar
  update private.radio_emisor set latido = now() - interval '91 seconds' where id = 1;
  j := public.radio_control(kp, 'latido', '{}', '{"id":"33333333-3333-4333-8333-333333333333","nombre":"Tercera"}');
  insert into resultado (ok, prueba) values ((j->'emisor'->>'propio')::boolean, 'tras 90 s de inactividad, otra computadora lo toma sin confirmar');

  -- 9. Fin ordenado: «habilitar false» del dueño libera y limpia las desplazadas
  j := public.radio_control(kp, 'habilitar', '{"habilitada":false}', '{"id":"33333333-3333-4333-8333-333333333333","nombre":"Tercera"}');
  insert into resultado (ok, prueba) values (j->'emisor'->>'nombre' is null and not (j->'emisor'->>'vigente')::boolean, 'detener la radio libera el control');
  insert into resultado (ok, prueba) values ((select cardinality(desplazados) from private.radio_emisor) = 0, 'el cierre ordenado limpia las desplazadas');
  j := public.radio_control(kp, 'latido', '{}', pcA);
  insert into resultado (ok, prueba) values ((j->'emisor'->>'propio')::boolean, 'después de un cierre ordenado, A toma el control sin confirmar');

  -- 10. «liberar» explícito y BS anterior otra vez permitido
  j := public.radio_control(kp, 'liberar', '{}', pcA);
  insert into resultado (ok, prueba) values (not (j->'emisor'->>'vigente')::boolean, 'acción «liberar»');
  j := public.radio_control(kp, 'latido', '{"estado":"viejo"}', null);
  insert into resultado (ok, prueba) values ((select emisor_id from private.radio_emisor) is null, 'BS anterior funciona sin tomar el control cuando nadie lo tiene (compatibilidad)');

  -- 11. Identificador inválido
  begin
    perform public.radio_control(kp, 'latido', '{}', '{"id":"no-es-un-uuid"}');
    insert into resultado (ok, prueba) values (false, 'identificador inválido rechazado');
  exception when sqlstate '22023' then
    insert into resultado (ok, prueba) values (true, 'identificador inválido rechazado');
  end;
end $$;

-- 12. Permisos: los visitantes no ven ni ejecutan lo nuevo
insert into resultado (ok, prueba)
select not has_table_privilege('anon', 'private.radio_emisor', 'select')
   and not has_table_privilege('authenticated', 'private.radio_traspasos', 'select')
   and not has_function_privilege('anon', 'public.radio_emisor()', 'execute')
   and not has_function_privilege('anon', 'public.radio_liberar_control()', 'execute')
   and has_function_privilege('anon', 'public.radio_control(text, text, jsonb, jsonb)', 'execute'),
  'permisos: emisor y traspasos privados; panel solo para usuarios con sesión';

select n, case when ok then 'OK' else 'FALLA' end as r, prueba from resultado order by n;
select count(*) filter (where ok) || ' de ' || count(*) as total from resultado;
rollback;

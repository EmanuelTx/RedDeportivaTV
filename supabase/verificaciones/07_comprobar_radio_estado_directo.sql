-- =====================================================================
-- Verificación de M10 (20261217000100_radio_estado_directo): estado público calculado en la base.
-- Todo dentro de una transacción que termina en ROLLBACK: no deja nada.
-- =====================================================================

begin;

create temp table resultados (n serial, prueba text, esperado text, obtenido text, ok boolean);
grant select on resultados to anon, authenticated;

create function pg_temp.probar(p_prueba text, p_esperado text, p_obtenido text)
returns void language sql as $$
  insert into resultados (prueba, esperado, obtenido, ok)
  values (p_prueba, p_esperado, coalesce(p_obtenido, '(nada)'),
          case when p_esperado like 'error%' then coalesce(p_obtenido like p_esperado || '%', false)
               else coalesce(p_obtenido, '(nada)') = p_esperado end);
$$;

create function pg_temp.leer(p_rol text, p_sql text)
returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', '{"role":"' || p_rol || '"}', true);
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
grant execute on function pg_temp.leer(text, text) to anon, authenticated;

-- Lo que ve un visitante (rol anon), campo por campo
create function pg_temp.radio(p text) returns text language sql as $$
  select pg_temp.leer('anon', format($q$select (public.en_vivo_publico())->'radio'->>%L$q$, p)) $$;

-- Punto de partida conocido (se deshace al final)
update public.radio set habilitada = false, audio_url = 'https://radio.ejemplo.test/vivo', estado_url = null, montaje = '/vivo',
  local = 'Local Prueba', visitante = 'Visitante Prueba', encoder_latido = null, encoder_estado = null where id = 1;
update private.radio_sondeo set comprobado_en = null, activa = null, oyentes = null where id = 1;
update public.transmisiones set en_vivo = false;

-- A. Permisos y forma
select pg_temp.probar('Visitante: puede consultar en_vivo_publico()', 'true',
  pg_temp.leer('anon', $q$select (public.en_vivo_publico() ? 'en_vivo' and public.en_vivo_publico() ? 'radio' and public.en_vivo_publico() ? 'ahora')::text$q$));
select pg_temp.probar('Visitante: NO puede usar private.radio_al_aire()', 'error (42501',
  pg_temp.leer('anon', $q$select private.radio_al_aire()::text$q$));
select pg_temp.probar('Deshabilitada → fuera del aire', 'false', pg_temp.radio('al_aire'));

-- B. Sin dirección de estado: decide el aviso de Broadcast Studio
update public.radio set habilitada = true where id = 1;
select pg_temp.probar('Habilitada sin aviso de Broadcast Studio → fuera del aire', 'false', pg_temp.radio('al_aire'));
update public.radio set encoder_latido = now(), encoder_estado = 'FFmpeg ok · 96 kbps · 00:01:00' where id = 1;
select pg_temp.probar('Broadcast Studio confirma («FFmpeg ok», reciente) → al aire', 'true', pg_temp.radio('al_aire'));
select pg_temp.probar('Sin dirección de estado → servidor «sin-estado»', 'sin-estado', pg_temp.radio('servidor'));
update public.radio set encoder_latido = now() - interval '151 seconds' where id = 1;
select pg_temp.probar('Aviso vencido (más de 150 s) → fuera del aire', 'false', pg_temp.radio('al_aire'));
update public.radio set encoder_latido = now(), encoder_estado = 'Reconectando · el servidor no responde' where id = 1;
select pg_temp.probar('Broadcast Studio reconectando → fuera del aire', 'false', pg_temp.radio('al_aire'));

-- C. Con dirección de estado: decide el sondeo de la base si está al día
update public.radio set estado_url = 'https://radio.ejemplo.test/status-json.xsl', encoder_estado = 'FFmpeg ok · prueba' where id = 1;
update private.radio_sondeo set comprobado_en = now(), activa = true, oyentes = 7 where id = 1;
select pg_temp.probar('Sondeo al día con audio → al aire', 'true', pg_temp.radio('al_aire'));
select pg_temp.probar('Sondeo al día → servidor «ok» y oyentes', 'ok/7', pg_temp.radio('servidor') || '/' || pg_temp.radio('oyentes'));
update private.radio_sondeo set activa = false where id = 1;
select pg_temp.probar('Sondeo al día SIN audio → fuera del aire aunque BS diga ok', 'false', pg_temp.radio('al_aire'));
update private.radio_sondeo set comprobado_en = now() - interval '41 seconds', activa = false where id = 1;
select pg_temp.probar('Sondeo sin respuesta reciente → respaldo: aviso de BS', 'true', pg_temp.radio('al_aire'));
select pg_temp.probar('Sondeo sin respuesta reciente → servidor «error»', 'error', pg_temp.radio('servidor'));
update public.radio set audio_url = null where id = 1;
select pg_temp.probar('Sin reproductor configurado → deshabilitada', 'false', pg_temp.radio('habilitada'));
update public.radio set audio_url = 'https://radio.ejemplo.test/vivo' where id = 1;

-- D. Nada interno en la respuesta pública
select pg_temp.probar('Sin campos internos (estado_url, montaje, encoder_estado)', 'false',
  pg_temp.leer('anon', $q$select ((public.en_vivo_publico())->'radio' ?| array['estado_url', 'montaje', 'encoder_estado', 'encoder_latido'])::text$q$));

-- E. Rutas de imágenes y video
select pg_temp.probar('Escudo válido → /img/radio/…', '/img/radio/escudos/00000000-0000-0000-0000-000000000000.png',
  private.radio_medio('escudos/00000000-0000-0000-0000-000000000000.png'));
select pg_temp.probar('Ruta inválida → nada', '(nada)', private.radio_medio('../secreto.png'));
select pg_temp.probar('Sin video en vivo → «Ver con video» vacío', '(nada)', pg_temp.radio('video_url'));
insert into public.transmisiones (titulo, youtube_url, en_vivo) values ('Prueba', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', true);
select pg_temp.probar('Video en vivo → aparece con su id', 'dQw4w9WgXcQ',
  pg_temp.leer('anon', $q$select (public.en_vivo_publico())->'en_vivo'->0->>'id'$q$));
select pg_temp.probar('Video en vivo → la radio ofrece «Ver con video»', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', pg_temp.radio('video_url'));
update public.transmisiones set termina_en = now() - interval '1 minute' where titulo = 'Prueba';
select pg_temp.probar('Video con hora de fin vencida → no aparece', '0',
  pg_temp.leer('anon', $q$select jsonb_array_length((public.en_vivo_publico())->'en_vivo')::text$q$));

-- F. Programación
select pg_temp.probar('Sondeo cada 10 s programado', '1', (select count(*)::text from cron.job where jobname = 'rdtv-radio-sondeo' and schedule = '10 seconds'));
select pg_temp.probar('Limpieza diaria del historial de pg_cron programada', '1', (select count(*)::text from cron.job where jobname = 'rdtv-limpiar-cron'));
select pg_temp.probar('M10 registrada', '1', (select count(*)::text from private.migraciones where nombre = '20261217000100_radio_estado_directo'));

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

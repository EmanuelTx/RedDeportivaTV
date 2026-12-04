-- =====================================================================
-- RedDeportivaTV · Migración 4 (M4): buscador más tolerante y límite de
-- 3 administradores escrito en el repositorio.
--
-- 1. Límite de administradores: 3 (producción ya lo tiene desde el
--    02/12/2026; acá queda escrito para que nunca vuelva a 2).
-- 2. Sinónimos en el texto de búsqueda de cada cobertura:
--      «Fecha 5» ⇄ «Jornada 5» (se agregan las formas fecha5 / jornada5)
--      «C-2005», «C 2005» ⇄ «C2005»
-- 3. Términos de búsqueda: «fecha 5», «jornada 5», «fecha5» se buscan como
--    una sola cosa; los números cortos se exigen como palabra entera
--    («4» ya no encuentra «2024»).
-- 4. buscar_entradas: filtro opcional por fecha de PUBLICACIÓN
--    (p_publicado_desde / p_publicado_hasta). Las llamadas actuales
--    siguen funcionando igual (los parámetros nuevos son opcionales).
--
-- Solo se recalcula la columna interna albumes.busqueda: títulos, fechas,
-- direcciones, estados y fotos NO cambian (los disparadores se apagan
-- durante el recálculo para no tocar fechas de modificación ni actividad).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Comprobaciones previas (si algo falla, no se aplica nada)
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('private.migraciones') is null
     or not exists (select 1 from private.migraciones where nombre = '20261117000100_dias_cobertura') then
    raise exception 'Falta la migración 3 (días de cobertura). No se aplicó nada.';
  end if;
end;
$$;
insert into private.migraciones (nombre) values ('20261204000100_busqueda_sinonimos');

-- ---------------------------------------------------------------------
-- 1. Máximo 3 administradores
-- ---------------------------------------------------------------------
create or replace function private.limitar_administradores()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(hashtext('rdtv_administradores'));
  if (select count(*) from public.administradores) >= 3 then
    raise exception 'RedDeportivaTV admite como máximo 3 administradores';
  end if;
  return new;
end;
$$;
revoke all on function private.limitar_administradores() from public, anon, authenticated;
comment on table public.administradores is 'Administradores del panel. Máximo 3.';

-- ---------------------------------------------------------------------
-- 2. Formas alternativas de un texto ya normalizado
-- ---------------------------------------------------------------------
create or replace function private.formas_extra(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select concat_ws(' ',
    (select string_agg('fecha' || m[1] || ' jornada' || m[1], ' ')
       from regexp_matches(coalesce(t, ''), '\m(?:fecha|jornada|fec)\.?\s*0*([0-9]{1,3})\M', 'g') m),
    (select string_agg(m[1] || m[2], ' ')
       from regexp_matches(coalesce(t, ''), '\m([a-z]{1,3})[- ]([0-9]{2,4})\M', 'g') m));
$$;

-- Texto de búsqueda (igual que antes + formas alternativas)
create or replace function private.texto_busqueda(a public.albumes)
returns text
language sql
stable
set search_path = ''
as $$
  select btrim(b.t || ' ' || private.formas_extra(b.t))
  from (
    select private.normalizar(concat_ws(' ',
      a.titulo, a.descripcion,
      case a.tipo when 'partido' then 'partido' when 'jornada' then 'jornada general'
                  when 'campeonato' then 'campeonato general' when 'evento' then 'evento' end,
      c.nombre, c.temporada, k.nombre, j.nombre,
      p.equipo_local, p.equipo_visitante, p.fase, p.lugar,
      to_char(a.fecha, 'YYYY'),
      (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto',
             'septiembre','octubre','noviembre','diciembre'])[extract(month from a.fecha)::int],
      case when extract(month from a.fecha) = 9 then 'setiembre' end,
      to_char(a.fecha, 'DD/MM/YYYY'), to_char(a.fecha, 'MM/YYYY'), to_char(a.fecha, 'YYYY-MM-DD'))) as t
    from (select 1) uno
    left join public.campeonatos c on c.id = a.campeonato_id
    left join public.categorias  k on k.id = a.categoria_id
    left join public.jornadas    j on j.id = a.jornada_id
    left join public.partidos    p on p.id = a.partido_id
  ) b;
$$;

-- ---------------------------------------------------------------------
-- 3. Términos de una búsqueda y coincidencia de un término
-- ---------------------------------------------------------------------
create or replace function private.terminos_busqueda(p_texto text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  with t0 as (select private.normalizar(btrim(coalesce(p_texto, ''))) as t),
  t1 as (select regexp_replace(t0.t, '\m(?:fecha|jornada|fec)\.?\s*0*([0-9]{1,3})\M', 'fecha\1', 'g') as t from t0),
  t2 as (select regexp_replace(t1.t, '\m([b-df-hj-np-tv-xz]|sub)[- ]?([0-9]{2,4})\M', '\1\2', 'g') as t from t1)
  select coalesce(array_agg(w), '{}')
  from t2, regexp_split_to_table(t2.t, '[^a-z0-9]+') w
  where w <> '' and w not in ('de','del','la','el','los','las','y','e','vs','v','contra','partido',
                               'partidos','fotos','foto','video','videos','en','a','al','cobertura');
$$;

-- Un término coincide si aparece (los números cortos y «fechaN», como
-- palabra entera) o, si es una palabra de 4+ letras sin números que no es
-- un mes, con un error leve de tipeo (umbral 0,5, igual que antes).
create or replace function private.coincide(b text, w text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when w ~ '^[0-9]{1,2}$' or w ~ '^fecha[0-9]+$' then b ~ ('\m' || w || '\M')
    else b like '%' || w || '%'
         or (length(w) >= 4 and w !~ '[0-9]'
             and w not in ('enero','febrero','marzo','abril','mayo','junio','julio','agosto',
                           'septiembre','setiembre','octubre','noviembre','diciembre')
             and extensions.word_similarity(w, b) >= 0.5)
  end;
$$;

revoke all on function private.formas_extra(text), private.terminos_busqueda(text), private.coincide(text, text)
  from public, anon, authenticated;
grant execute on function private.formas_extra(text), private.terminos_busqueda(text), private.coincide(text, text)
  to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Recalcular el texto de búsqueda (sin tocar nada más)
-- ---------------------------------------------------------------------
alter table public.albumes disable trigger user;
update public.albumes a set busqueda = private.texto_busqueda(a);
alter table public.albumes enable trigger user;

-- ---------------------------------------------------------------------
-- 5. buscar_coberturas (panel): misma firma, nuevos términos
-- ---------------------------------------------------------------------
create or replace function public.buscar_coberturas(
  p_texto      text    default null,
  p_campeonato uuid    default null,
  p_categoria  uuid    default null,
  p_jornada    uuid    default null,
  p_tipo       text    default null,
  p_desde      date    default null,
  p_hasta      date    default null,
  p_orden      text    default 'fecha',
  p_limite     integer default 24,
  p_offset     integer default 0,
  p_con_video  boolean default null)
returns table (
  id uuid, slug text, titulo text, tipo text, fecha date,
  campeonato_id uuid, categoria_id uuid, jornada_id uuid, partido_id uuid,
  portada_publica text, video_publico text, fotos_disponibles boolean,
  fotos_estado_publico text, video_estado_publico text,
  actividad_en timestamptz, publicado_en timestamptz,
  relevancia real, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with consulta as (
    select private.normalizar(btrim(coalesce(p_texto, ''))) as t,
           private.terminos_busqueda(p_texto) as palabras
  ), filas as (
    select a.id, a.slug, a.titulo, a.tipo, a.fecha, a.campeonato_id, a.categoria_id, a.jornada_id,
           a.partido_id, a.portada_publica, a.video_publico, a.fotos_disponibles,
           a.fotos_estado_publico, a.video_estado_publico, a.actividad_en, a.publicado_en,
           case when cardinality(c.palabras) = 0 then 0::real
                else ((select count(*) from unnest(c.palabras) w where private.coincide(a.busqueda, w))
                      + extensions.word_similarity(c.t, a.busqueda)
                      + case when private.normalizar(a.titulo) like '%' || c.t || '%' then 1 else 0 end)::real
           end as relevancia
    from public.albumes a, consulta c
    where (p_campeonato is null or a.campeonato_id = p_campeonato)
      and (p_categoria  is null or a.categoria_id  = p_categoria)
      and (p_jornada    is null or a.jornada_id    = p_jornada)
      and (p_tipo       is null or a.tipo          = p_tipo)
      and (p_desde      is null or a.fecha >= p_desde)
      and (p_hasta      is null or a.fecha <= p_hasta)
      and (p_con_video  is null or ((a.video_publico is not null) = p_con_video))
      and not exists (select 1 from unnest(c.palabras) w where not private.coincide(a.busqueda, w))
  )
  select f.id, f.slug, f.titulo, f.tipo, f.fecha, f.campeonato_id, f.categoria_id, f.jornada_id,
         f.partido_id, f.portada_publica, f.video_publico, f.fotos_disponibles,
         f.fotos_estado_publico, f.video_estado_publico, f.actividad_en,
         f.publicado_en, f.relevancia, count(*) over ()
  from filas f
  order by f.relevancia desc,
           case when p_orden = 'reciente' then coalesce(f.actividad_en, f.publicado_en) end desc nulls last,
           f.fecha desc nulls last,
           coalesce(f.actividad_en, f.publicado_en) desc nulls last,
           f.id
  limit least(greatest(coalesce(p_limite, 24), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ---------------------------------------------------------------------
-- 6. buscar_entradas (web): nuevos términos + fecha de publicación
-- ---------------------------------------------------------------------
drop function public.buscar_entradas(text, uuid, uuid, uuid, text, date, date, text, integer, integer);

create function public.buscar_entradas(
  p_texto      text    default null,
  p_campeonato uuid    default null,
  p_categoria  uuid    default null,
  p_jornada    uuid    default null,
  p_tipo       text    default null,
  p_desde      date    default null,
  p_hasta      date    default null,
  p_orden      text    default 'fecha',      -- 'fecha' (real) | 'reciente' (agregadas o completadas)
  p_limite     integer default 24,
  p_offset     integer default 0,
  p_publicado_desde date default null,       -- fecha de PUBLICACIÓN (no del partido)
  p_publicado_hasta date default null)
returns table (
  clave text, es_dia boolean, id uuid, slug text, titulo text, tipo text, fecha date,
  campeonato_id uuid, categoria_id uuid, jornada_id uuid, partido_id uuid,
  categorias uuid[], partidos integer, con_fotos integer,
  portada_publica text, video_publico text, fotos_disponibles boolean,
  fotos_estado_publico text, video_estado_publico text,
  actividad_en timestamptz, publicado_en timestamptz,
  relevancia real, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with consulta as (
    select private.normalizar(btrim(coalesce(p_texto, ''))) as t,
           private.terminos_busqueda(p_texto) as palabras
  ), filas as (
    select a.id, a.slug, a.titulo, a.tipo, a.fecha, a.campeonato_id, a.categoria_id, a.jornada_id,
           a.partido_id, a.portada_publica, a.video_publico, a.fotos_disponibles,
           a.fotos_estado_publico, a.video_estado_publico, a.actividad_en, a.publicado_en,
           (a.tipo in ('partido', 'jornada') and a.campeonato_id is not null and a.fecha is not null) as agrupable,
           case when cardinality(c.palabras) = 0 then 0::real
                else ((select count(*) from unnest(c.palabras) w where private.coincide(a.busqueda, w))
                      + extensions.word_similarity(c.t, a.busqueda)
                      + case when private.normalizar(a.titulo) like '%' || c.t || '%' then 1 else 0 end)::real
           end as relevancia
    from public.albumes a, consulta c
    where (p_campeonato is null or a.campeonato_id = p_campeonato)
      and (p_categoria  is null or a.categoria_id  = p_categoria)
      and (p_jornada    is null or a.jornada_id    = p_jornada)
      and (p_tipo       is null or a.tipo          = p_tipo)
      and (p_desde      is null or a.fecha >= p_desde)
      and (p_hasta      is null or a.fecha <= p_hasta)
      and (p_publicado_desde is null or a.publicado_en >= p_publicado_desde::timestamp at time zone 'America/Asuncion')
      and (p_publicado_hasta is null or a.publicado_en <  (p_publicado_hasta + 1)::timestamp at time zone 'America/Asuncion')
      and not exists (select 1 from unnest(c.palabras) w where not private.coincide(a.busqueda, w))
  ), dias as (
    select d.id, d.slug, d.campeonato_id, d.fecha, d.video_publico as dia_video, d.video_estado_publico as dia_estado, d.video_en,
           count(*) filter (where f.tipo = 'partido')::int as partidos,
           count(*) filter (where f.fotos_disponibles)::int as con_fotos,
           bool_or(f.fotos_estado_publico = 'preparacion') as en_preparacion,
           array_agg(distinct f.categoria_id) filter (where f.categoria_id is not null) as categorias,
           max(f.relevancia) as relevancia,
           max(f.actividad_en) as actividad,
           max(f.publicado_en) as publicado,
           (array_agg(f.portada_publica order by k.orden, k.nombre, j.orden, p.orden, p.hora, f.titulo)
              filter (where f.portada_publica is not null))[1] as portada,
           (array_agg(f.video_publico order by f.titulo) filter (where f.video_publico is not null))[1] as video_partido
    from filas f
    join public.dias_cobertura d on d.campeonato_id = f.campeonato_id and d.fecha = f.fecha
    left join public.categorias k on k.id = f.categoria_id
    left join public.jornadas j on j.id = f.jornada_id
    left join public.partidos p on p.id = f.partido_id
    where f.agrupable
    group by d.id
  ), entradas as (
    select 'dia:' || x.id::text as clave, true as es_dia, x.id, x.slug, null::text as titulo, 'dia'::text as tipo, x.fecha,
           x.campeonato_id, null::uuid as categoria_id, null::uuid as jornada_id, null::uuid as partido_id,
           coalesce(x.categorias, '{}'::uuid[]) as categorias, x.partidos, x.con_fotos,
           x.portada as portada_publica,
           coalesce(x.dia_video, x.video_partido) as video_publico,
           (x.con_fotos > 0) as fotos_disponibles,
           case when x.con_fotos > 0 then 'disponible' when x.en_preparacion then 'preparacion' else 'pendiente' end as fotos_estado_publico,
           case when x.dia_video is not null or x.video_partido is not null then 'disponible' else x.dia_estado end as video_estado_publico,
           greatest(x.actividad, x.video_en) as actividad_en, x.publicado as publicado_en, x.relevancia
    from dias x
    union all
    select 'cob:' || f.id::text, false, f.id, f.slug, f.titulo, f.tipo, f.fecha,
           f.campeonato_id, f.categoria_id, f.jornada_id, f.partido_id,
           case when f.categoria_id is null then '{}'::uuid[] else array[f.categoria_id] end, 0,
           case when f.fotos_disponibles then 1 else 0 end,
           f.portada_publica, f.video_publico, f.fotos_disponibles, f.fotos_estado_publico, f.video_estado_publico,
           f.actividad_en, f.publicado_en, f.relevancia
    from filas f
    where not f.agrupable
       or not exists (select 1 from public.dias_cobertura d where d.campeonato_id = f.campeonato_id and d.fecha = f.fecha)
  )
  select e.clave, e.es_dia, e.id, e.slug, e.titulo, e.tipo, e.fecha, e.campeonato_id, e.categoria_id, e.jornada_id,
         e.partido_id, e.categorias, e.partidos, e.con_fotos, e.portada_publica, e.video_publico, e.fotos_disponibles,
         e.fotos_estado_publico, e.video_estado_publico, e.actividad_en, e.publicado_en, e.relevancia,
         count(*) over ()
  from entradas e
  order by e.relevancia desc,
           case when p_orden = 'reciente' then coalesce(e.publicado_en, e.actividad_en) end desc nulls last,
           e.fecha desc nulls last,
           e.actividad_en desc nulls last,
           e.clave
  limit least(greatest(coalesce(p_limite, 24), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function
  public.buscar_entradas(text, uuid, uuid, uuid, text, date, date, text, integer, integer, date, date)
  from public, anon, authenticated;
grant execute on function
  public.buscar_entradas(text, uuid, uuid, uuid, text, date, date, text, integer, integer, date, date)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;

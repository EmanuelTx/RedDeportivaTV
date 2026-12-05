-- =====================================================================
-- RedDeportivaTV · Migración 6 (M6): los permisos de administrador solo
-- valen en una sesión iniciada CON CONTRASEÑA.
--
-- Por qué: el enlace de «¿Olvidaste tu contraseña?» abre una sesión de
-- recuperación (método «recovery» en el token firmado por Supabase).
-- Esa sesión debe servir SOLO para elegir la contraseña nueva. Hasta hoy
-- lo impedía únicamente el panel (pantalla bloqueada); con esta migración
-- lo impide también la base de datos: con una sesión de recuperación,
-- enlace mágico o código, private.es_admin() devuelve FALSO y todas las
-- reglas de administradores (leer borradores, crear, editar, borrar,
-- subir fotos) quedan denegadas.
--
-- Cómo se lee: auth.jwt() -> 'amr' es la lista de métodos con los que se
-- inició ESA sesión (lo firma Supabase; no se puede falsificar desde la
-- web). Se exige que incluya «password».
--
-- No cambia datos, ni contraseñas, ni la lista de administradores.
-- Las sesiones abiertas hoy con contraseña siguen funcionando igual.
-- =====================================================================

begin;

do $$
begin
  if to_regclass('private.migraciones') is null
     or not exists (select 1 from private.migraciones where nombre = '20261204000100_busqueda_sinonimos') then
    raise exception 'Falta aplicar antes la migración 20261204000100_busqueda_sinonimos';
  end if;
  if exists (select 1 from private.migraciones where nombre = '20261205000200_admin_solo_con_clave') then
    raise exception 'La migración 20261205000200_admin_solo_con_clave ya estaba aplicada';
  end if;
  if to_regprocedure('private.es_admin()') is null then
    raise exception 'No existe private.es_admin(): revisar antes de aplicar';
  end if;
end $$;

-- Misma firma, mismos permisos (create or replace conserva los GRANT).
create or replace function private.es_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1 from public.administradores a where a.user_id = (select auth.uid())
         )
     and exists (
           select 1
           from pg_catalog.jsonb_array_elements(
                  case when pg_catalog.jsonb_typeof((select auth.jwt()) -> 'amr') = 'array'
                       then (select auth.jwt()) -> 'amr' else '[]'::jsonb end) m
           where m ->> 'method' = 'password'
         );
$$;

comment on function private.es_admin() is
  'Verdadero solo si quien consulta es administrador Y su sesión se inició con contraseña (no con el enlace de recuperación).';

-- Comprobación final: sin token (consulta interna) nunca es admin.
do $$
begin
  if private.es_admin() then
    raise exception 'Comprobación: sin sesión no debería haber permisos de administrador';
  end if;
  if not has_function_privilege('authenticated', 'private.es_admin()', 'EXECUTE') then
    raise exception 'Comprobación: las reglas necesitan poder usar private.es_admin()';
  end if;
end $$;

insert into private.migraciones (nombre) values ('20261205000200_admin_solo_con_clave');

commit;

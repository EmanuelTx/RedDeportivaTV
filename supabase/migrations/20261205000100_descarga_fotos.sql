-- =====================================================================
-- RedDeportivaTV · Migración 5 (M5): permitir descargar las fotos de una
-- cobertura (opcional, apagado por omisión).
--
-- 1. albumes.descarga_permitida (boolean, por omisión FALSE): todas las
--    coberturas existentes quedan SIN botón de descarga, como hasta hoy.
-- 2. El visitante (anon) puede LEER esa columna (solo dice sí/no), para que
--    la página pública sepa si muestra el botón «Descargar».
--    El panel ya puede modificarla (sus permisos son por tabla).
--
-- No cambia ningún dato existente, ni fotos, ni permisos de los
-- administradores. La descarga entrega la misma foto pública que ya se ve
-- en la web (versión reducida), nunca el archivo original.
-- =====================================================================

begin;

do $$
begin
  if to_regclass('private.migraciones') is null
     or not exists (select 1 from private.migraciones where nombre = '20261204000100_busqueda_sinonimos') then
    raise exception 'Falta aplicar antes la migración 20261204000100_busqueda_sinonimos';
  end if;
  if exists (select 1 from private.migraciones where nombre = '20261205000100_descarga_fotos') then
    raise exception 'La migración 20261205000100_descarga_fotos ya estaba aplicada';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'albumes' and column_name = 'descarga_permitida') then
    raise exception 'La columna albumes.descarga_permitida ya existe: revisar antes de aplicar';
  end if;
end $$;

alter table public.albumes
  add column if not exists descarga_permitida boolean not null default false;

comment on column public.albumes.descarga_permitida is
  'Si es true, la página pública muestra «Descargar» en el visor (foto pública reducida, nunca el original).';

grant select (descarga_permitida) on public.albumes to anon;

-- Comprobación final (dentro de la transacción): si algo no quedó como se
-- espera, se deshace todo.
do $$
begin
  if exists (select 1 from public.albumes where descarga_permitida) then
    raise exception 'Comprobación: ninguna cobertura debería quedar con descarga permitida';
  end if;
  if not has_column_privilege('anon', 'public.albumes', 'descarga_permitida', 'SELECT') then
    raise exception 'Comprobación: falta el permiso de lectura para visitantes';
  end if;
  if has_column_privilege('anon', 'public.albumes', 'descarga_permitida', 'UPDATE') then
    raise exception 'Comprobación: los visitantes no deben poder modificar la columna';
  end if;
end $$;

insert into private.migraciones (nombre) values ('20261205000100_descarga_fotos');

commit;

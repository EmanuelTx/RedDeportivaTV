-- =====================================================================
-- RedDeportivaTV · REVERTIR la migración 7 (agenda deportiva)
-- ---------------------------------------------------------------------
-- ⚠ Antes de usarlo: hacer un respaldo. Borra la tabla agenda y TODAS
--   las actividades cargadas. No toca coberturas, fotos, noticias,
--   campeonatos, cuentas ni archivos.
--   Después de revertir hay que volver a la versión anterior de la web
--   (la nueva usa agenda_publica en /agenda y «Mi agenda» en el panel).
-- =====================================================================

begin;

do $$
begin
  if not exists (select 1 from private.migraciones where nombre = '20261206000100_agenda') then
    raise exception 'La migración 20261206000100_agenda no está aplicada: no hay nada que revertir';
  end if;
end $$;

drop function if exists public.agenda_publica(date, date);
drop table if exists public.agenda;           -- arrastra sus reglas, índices y disparadores
drop function if exists private.normalizar_agenda();

delete from private.migraciones where nombre = '20261206000100_agenda';

commit;

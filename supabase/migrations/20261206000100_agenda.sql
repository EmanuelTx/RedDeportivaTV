-- =====================================================================
-- RedDeportivaTV · Migración 7 (M7): Agenda deportiva
--
-- Qué agrega:
--   * public.agenda: compromisos de trabajo (coberturas, transmisiones,
--     días bloqueados…). Separada de las coberturas de fotos: no exige
--     campeonato, partido ni cobertura (el campeonato es opcional).
--   * public.agenda_publica(desde, hasta): lo ÚNICO que ven los visitantes.
--     Devuelve solo lo autorizado según la visibilidad de cada actividad y
--     nunca las notas internas, el lugar privado ni datos de quien la cargó.
--
-- Privacidad (no depende del panel ni de la web):
--   * Los visitantes NO tienen ningún permiso sobre la tabla: una consulta
--     directa a /rest/v1/agenda responde «permiso denegado».
--   * Visibilidad «publica»: nombre, servicio, horario, campeonato visible,
--     estado y lugar (solo si se marcó «mostrar el lugar»).
--   * Visibilidad «reserva»: solo que hay una reserva, su horario y estado.
--   * Visibilidad «privada»: solo un horario ocupado, sin nombre, motivo,
--     estado ni lugar.
--   * Lo cancelado no aparece en la agenda pública.
--
-- Servicios en paralelo: fotografía, transmisión, videos resumen y narración
-- los pueden hacer personas distintas al mismo tiempo. Solo «Cobertura
-- completa» y «Fecha no disponible» ocupan a todo el equipo: la columna
-- pública ocupa_todo lo indica sin revelar nada más de la actividad.
-- La disponibilidad que muestra la web es orientativa: siempre se confirma
-- por WhatsApp.
--
-- Fechas: «fecha» es una fecha de calendario (tipo date) y las horas son
-- horas locales de Paraguay (tipo time). No hay conversiones a UTC, así que
-- no puede haber corrimientos de día.
--
-- Escritura: solo administradores con sesión iniciada CON CONTRASEÑA
-- (private.es_admin(), M6). No cambia ninguna tabla ni dato existente.
-- =====================================================================

begin;

do $$
begin
  if to_regclass('private.migraciones') is null
     or not exists (select 1 from private.migraciones where nombre = '20261205000200_admin_solo_con_clave') then
    raise exception 'Falta aplicar antes la migración 20261205000200_admin_solo_con_clave';
  end if;
  if exists (select 1 from private.migraciones where nombre = '20261206000100_agenda') then
    raise exception 'La migración 20261206000100_agenda ya estaba aplicada';
  end if;
  if to_regclass('public.agenda') is not null then
    raise exception 'Ya existe una tabla public.agenda: revisar antes de aplicar';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. Tabla
-- ---------------------------------------------------------------------
create table public.agenda (
  id             uuid primary key default gen_random_uuid(),   -- lo genera el panel: un doble toque no duplica
  titulo         text not null check (char_length(titulo) between 1 and 120),
  fecha          date not null check (fecha between date '2024-01-01' and date '2100-12-31'),
  todo_el_dia    boolean not null default false,
  hora_inicio    time(0),
  hora_fin       time(0),
  servicio       text not null default 'fotografia'
                 check (servicio in ('fotografia', 'transmision', 'resumen', 'narracion', 'cobertura', 'otro', 'no_disponible')),
  campeonato_id  uuid references public.campeonatos (id) on delete set null,
  lugar          text check (char_length(lugar) between 1 and 160),
  lugar_publico  boolean not null default false,
  notas          text check (char_length(notas) between 1 and 2000),
  estado         text not null default 'confirmada' check (estado in ('confirmada', 'pendiente', 'cancelada')),
  visibilidad    text not null default 'reserva' check (visibilidad in ('publica', 'reserva', 'privada')),
  creado_por     uuid default auth.uid() references auth.users (id) on delete set null,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  -- Todo el día: sin horas. Con horario: la hora de fin (si hay) va después del inicio.
  -- Sin horas y sin «todo el día» = horario a confirmar.
  constraint agenda_horario check (
    case when todo_el_dia then hora_inicio is null and hora_fin is null
         else hora_fin is null or (hora_inicio is not null and hora_fin > hora_inicio) end)
);
comment on table public.agenda is
  'Agenda de trabajos (independiente de las coberturas). Visitantes: solo vía public.agenda_publica().';
comment on column public.agenda.notas is 'Notas internas: nunca salen por la API pública.';
comment on column public.agenda.visibilidad is 'publica = nombre y horario; reserva = solo «reservado»; privada = solo horario ocupado.';

create index agenda_fecha_idx on public.agenda (fecha) where estado <> 'cancelada';

-- Limpieza de textos (espacios, vacíos → nulo) y validación del servidor
create function private.normalizar_agenda()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.titulo := pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(new.titulo, ''), '\s+', ' ', 'g'));
  if new.titulo = '' then
    raise exception 'Escribí qué actividad es.' using errcode = '23514';
  end if;
  new.lugar := nullif(pg_catalog.btrim(coalesce(new.lugar, '')), '');
  new.notas := nullif(pg_catalog.btrim(coalesce(new.notas, '')), '');
  if new.lugar is null then new.lugar_publico := false; end if;
  if new.todo_el_dia then new.hora_inicio := null; new.hora_fin := null; end if;
  if tg_op = 'UPDATE' then
    new.creado_por := old.creado_por;   -- no se puede reasignar
    new.creado_en := old.creado_en;
  end if;
  return new;
end;
$$;

create trigger normalizar_agenda before insert or update on public.agenda
  for each row execute function private.normalizar_agenda();
create trigger tocar_actualizado before update on public.agenda
  for each row execute function private.tocar_actualizado();

-- ---------------------------------------------------------------------
-- 2. Permisos: RLS + GRANT explícitos
-- ---------------------------------------------------------------------
alter table public.agenda enable row level security;

create policy "Admins leen la agenda" on public.agenda
  for select to authenticated using ((select private.es_admin()));
create policy "Admins agendan" on public.agenda
  for insert to authenticated with check ((select private.es_admin()));
create policy "Admins editan la agenda" on public.agenda
  for update to authenticated using ((select private.es_admin())) with check ((select private.es_admin()));
create policy "Admins borran de la agenda" on public.agenda
  for delete to authenticated using ((select private.es_admin()));

revoke all on public.agenda from public, anon, authenticated;
grant select, insert, update, delete on public.agenda to authenticated;   -- RLS: solo admins
grant all on public.agenda to service_role;
-- anon: NINGÚN permiso sobre la tabla.

revoke all on function private.normalizar_agenda() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Agenda pública (lo único que ven los visitantes)
-- ---------------------------------------------------------------------
create function public.agenda_publica(desde date, hasta date)
returns table (
  fecha        date,
  tipo         text,      -- publica | reserva | ocupado | no_disponible
  todo_el_dia  boolean,
  hora_inicio  time,
  hora_fin     time,
  titulo       text,      -- solo «publica»
  servicio     text,      -- solo «publica»
  campeonato   text,      -- solo «publica» y si el campeonato es visible
  lugar        text,      -- solo «publica» con «mostrar el lugar»
  estado       text,      -- confirmada | pendiente (no en «ocupado»)
  ocupa_todo   boolean    -- cobertura completa o fecha no disponible: todo el equipo
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if desde is null or hasta is null or hasta < desde then
    raise exception 'Período inválido' using errcode = '22023';
  end if;
  if hasta - desde > 62 then
    raise exception 'Consultá como máximo dos meses por vez' using errcode = '22023';
  end if;
  return query
    select a.fecha,
           case when a.servicio = 'no_disponible' then 'no_disponible'
                when a.visibilidad = 'publica' then 'publica'
                when a.visibilidad = 'reserva' then 'reserva'
                else 'ocupado' end,
           a.todo_el_dia, a.hora_inicio, a.hora_fin,
           case when a.visibilidad = 'publica' and a.servicio <> 'no_disponible' then a.titulo end,
           case when a.visibilidad = 'publica' and a.servicio <> 'no_disponible' then a.servicio end,
           case when a.visibilidad = 'publica' and a.servicio <> 'no_disponible' and c.visible then c.nombre end,
           case when a.visibilidad = 'publica' and a.servicio <> 'no_disponible' and a.lugar_publico then a.lugar end,
           case when a.visibilidad in ('publica', 'reserva') and a.servicio <> 'no_disponible' then a.estado end,
           a.servicio in ('cobertura', 'no_disponible')
    from public.agenda a
    left join public.campeonatos c on c.id = a.campeonato_id
    where a.fecha between desde and hasta
      and a.estado <> 'cancelada'
    order by a.fecha, a.todo_el_dia desc, a.hora_inicio nulls last;
end;
$$;
comment on function public.agenda_publica(date, date) is
  'Agenda para visitantes: solo lo autorizado, sin notas, sin lugar privado y sin cancelados. Máximo 62 días por consulta.';

revoke all on function public.agenda_publica(date, date) from public;
grant execute on function public.agenda_publica(date, date) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. Comprobación final
-- ---------------------------------------------------------------------
do $$
begin
  if has_table_privilege('anon', 'public.agenda', 'SELECT') then
    raise exception 'Comprobación: los visitantes no deben poder leer la tabla agenda';
  end if;
  if not has_function_privilege('anon', 'public.agenda_publica(date, date)', 'EXECUTE') then
    raise exception 'Comprobación: los visitantes necesitan la agenda pública';
  end if;
  if not (select relrowsecurity from pg_catalog.pg_class where oid = 'public.agenda'::regclass) then
    raise exception 'Comprobación: la agenda debe tener RLS activo';
  end if;
end $$;

insert into private.migraciones (nombre) values ('20261206000100_agenda');

commit;

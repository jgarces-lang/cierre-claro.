-- =====================================================================
-- CierreClaro · MULTIEMPRESA (rama multiempresa)
-- Una sola app, una sola base: cada empresa ve SOLO lo suyo.
-- Roles: superadmin (dueño del producto) · admin (dueño de la empresa) · asesor (su equipo).
-- Ejecutar UNA vez en Supabase → SQL Editor → New query → Run.
-- Se puede correr dos veces sin romper nada.
-- ANTES: crear en Authentication → Users el usuario del superadmin:
--        superadmin@cierreclaro.app (con "Auto Confirm User").
-- =====================================================================

-- 1) PLANES: los límites de cada plan son datos, no código.
create table if not exists public.planes (
  id           text primary key,                  -- 'basico' | 'pro' | 'equipo'
  nombre       text not null,
  precio       numeric not null,                  -- $ al mes
  max_usuarios int not null,
  cupo_ia_mes  int not null                       -- consultas de IA al mes por empresa
);
insert into public.planes (id, nombre, precio, max_usuarios, cupo_ia_mes) values
  ('basico', 'Básico', 49900, 1, 0),
  ('pro',    'Pro',    89900, 3, 300),
  ('equipo', 'Equipo', 189900, 10, 1000)
on conflict (id) do nothing;

-- 2) EMPRESAS: un "apartamento" por cliente. Marca y parámetros viven aquí.
create table if not exists public.empresas (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  nombre         text not null,
  slug           text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),  -- para la ruta de su marca
  plan           text not null default 'pro' references public.planes (id),
  estado         text not null default 'prueba' check (estado in ('prueba', 'activa', 'suspendida')),
  logo_url       text,
  color_primario text not null default '#12355B' check (color_primario ~ '^#[0-9A-Fa-f]{6}$'),
  dias_alerta    int  not null default 3 check (dias_alerta between 1 and 30),   -- días sin contacto para marcar ⚠
  tono_ia        text not null default 'tu' check (tono_ia in ('tu', 'usted'))  -- cómo le habla la IA al cliente
);

-- 3) PERFILES: une a cada usuario de Supabase Auth con SU empresa y SU rol.
create table if not exists public.perfiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  empresa_id uuid references public.empresas (id) on delete cascade,   -- null solo para el superadmin
  nombre     text not null,
  email      text not null,
  rol        text not null check (rol in ('superadmin', 'admin', 'asesor')),
  activo     boolean not null default true,
  check ((rol = 'superadmin') = (empresa_id is null))
);

-- 4) USO DE LA IA: para el cupo de cada plan y el tablero del superadmin.
create table if not exists public.uso_ia (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  funcion    text not null check (funcion in ('mensaje', 'plan_del_dia'))
);

-- 5) FUNCIONES DE AYUDA (las usan las políticas). security definer = leen perfiles sin chocar con RLS.
create or replace function public.mi_empresa() returns uuid
language sql stable security definer set search_path = public as $$
  -- La empresa del usuario, SOLO si su perfil está activo y la empresa no está suspendida.
  select p.empresa_id from perfiles p join empresas e on e.id = p.empresa_id
  where p.id = auth.uid() and p.activo and e.estado <> 'suspendida'
$$;
create or replace function public.mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select rol from perfiles where id = auth.uid() and activo
$$;
create or replace function public.es_superadmin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select rol = 'superadmin' from perfiles where id = auth.uid() and activo), false)
$$;
grant execute on function public.mi_empresa(), public.mi_rol(), public.es_superadmin() to authenticated;

-- 6) LOS DATOS QUE YA EXISTEN pasan a una empresa: "Demo CierreClaro".
insert into public.empresas (nombre, slug, plan, estado)
values ('Demo CierreClaro', 'demo', 'pro', 'activa')
on conflict (slug) do nothing;

insert into public.perfiles (id, empresa_id, nombre, email, rol)
select u.id, (select id from empresas where slug = 'demo'), 'Usuario demo', u.email, 'admin'
from auth.users u where u.email = 'demo@cierreclaro.app'
on conflict (id) do nothing;

insert into public.perfiles (id, empresa_id, nombre, email, rol)
select u.id, null, 'Juan Esteban Garcés', u.email, 'superadmin'
from auth.users u where u.email = 'superadmin@cierreclaro.app'
on conflict (id) do nothing;

-- 7) SEPARACIÓN POR EMPRESA (forma A: columna empresa_id en cada tabla de negocio).
alter table public.prospectos    add column if not exists empresa_id uuid references public.empresas (id) on delete cascade;
alter table public.interacciones add column if not exists empresa_id uuid references public.empresas (id) on delete cascade;
update public.prospectos    set empresa_id = (select id from empresas where slug = 'demo') where empresa_id is null;
update public.interacciones set empresa_id = (select id from empresas where slug = 'demo') where empresa_id is null;
alter table public.prospectos    alter column empresa_id set default public.mi_empresa(), alter column empresa_id set not null;
alter table public.interacciones alter column empresa_id set default public.mi_empresa(), alter column empresa_id set not null;
-- user_id de prospectos = el asesor responsable (por defecto, quien lo crea).
create index if not exists prospectos_empresa_idx    on public.prospectos (empresa_id, user_id);
create index if not exists interacciones_empresa_idx on public.interacciones (empresa_id, prospecto_id);

-- 8) SEGURIDAD (RLS): de "solo veo lo mío" a "solo veo lo de MI empresa".
alter table public.planes   enable row level security;
alter table public.empresas enable row level security;
alter table public.perfiles enable row level security;
alter table public.uso_ia   enable row level security;

drop policy if exists "Cada usuario lee sus prospectos"       on public.prospectos;
drop policy if exists "Cada usuario crea sus prospectos"      on public.prospectos;
drop policy if exists "Cada usuario actualiza sus prospectos" on public.prospectos;
drop policy if exists "Cada usuario lee sus interacciones"    on public.interacciones;
drop policy if exists "Cada usuario crea sus interacciones"   on public.interacciones;

-- Prospectos: el admin ve todos los de SU empresa; el asesor, solo los que tiene a cargo.
drop policy if exists "Empresa: leer prospectos" on public.prospectos;
create policy "Empresa: leer prospectos" on public.prospectos for select to authenticated
  using (empresa_id = mi_empresa() and (mi_rol() = 'admin' or user_id = auth.uid()));
drop policy if exists "Empresa: crear prospectos" on public.prospectos;
create policy "Empresa: crear prospectos" on public.prospectos for insert to authenticated
  with check (empresa_id = mi_empresa() and (user_id = auth.uid() or mi_rol() = 'admin'));
drop policy if exists "Empresa: actualizar prospectos" on public.prospectos;
create policy "Empresa: actualizar prospectos" on public.prospectos for update to authenticated
  using (empresa_id = mi_empresa() and (mi_rol() = 'admin' or user_id = auth.uid()))
  with check (empresa_id = mi_empresa());

-- Interacciones: solo las de prospectos que el usuario puede ver.
drop policy if exists "Empresa: leer interacciones" on public.interacciones;
create policy "Empresa: leer interacciones" on public.interacciones for select to authenticated
  using (empresa_id = mi_empresa() and exists (select 1 from prospectos p where p.id = prospecto_id));
drop policy if exists "Empresa: crear interacciones" on public.interacciones;
create policy "Empresa: crear interacciones" on public.interacciones for insert to authenticated
  with check (empresa_id = mi_empresa() and exists (select 1 from prospectos p where p.id = prospecto_id));

-- Planes: todos los pueden leer (son el catálogo de precios).
drop policy if exists "Planes: lectura" on public.planes;
create policy "Planes: lectura" on public.planes for select to authenticated using (true);
-- Empresas: cada quien lee la suya; el superadmin, todas. Nadie la modifica directo: solo con las funciones de abajo.
drop policy if exists "Empresas: leer la mía" on public.empresas;
create policy "Empresas: leer la mía" on public.empresas for select to authenticated
  using (id = mi_empresa() or es_superadmin());
-- Perfiles: el admin ve el equipo de su empresa; el asesor, solo el suyo; el superadmin, todos.
drop policy if exists "Perfiles: leer" on public.perfiles;
create policy "Perfiles: leer" on public.perfiles for select to authenticated
  using (id = auth.uid() or (empresa_id = mi_empresa() and mi_rol() = 'admin') or es_superadmin());
-- Uso de IA: el admin ve el de su empresa; el superadmin, todo. Se escribe desde el servidor.
drop policy if exists "Uso IA: leer" on public.uso_ia;
create policy "Uso IA: leer" on public.uso_ia for select to authenticated
  using ((empresa_id = mi_empresa() and mi_rol() = 'admin') or es_superadmin());

grant select on public.planes, public.empresas, public.perfiles, public.uso_ia to authenticated;

-- 9) PANEL DE LA EMPRESA (admin): marca y parámetros.
create or replace function public.actualizar_empresa(p_nombre text, p_logo_url text, p_color text, p_dias_alerta int, p_tono_ia text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if mi_rol() is distinct from 'admin' or mi_empresa() is null then
    raise exception 'Solo el administrador de la empresa puede cambiar su configuración.';
  end if;
  update empresas set nombre = trim(p_nombre), logo_url = nullif(trim(p_logo_url), ''),
         color_primario = p_color, dias_alerta = p_dias_alerta, tono_ia = p_tono_ia
   where id = mi_empresa();
end $$;

-- Activar o desactivar a un usuario de SU empresa (nunca a sí mismo).
create or replace function public.cambiar_estado_usuario(p_usuario uuid, p_activo boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_max int; v_activos int;
begin
  if mi_rol() is distinct from 'admin' or mi_empresa() is null then
    raise exception 'Solo el administrador puede gestionar usuarios.';
  end if;
  if p_usuario = auth.uid() then raise exception 'No puedes desactivarte a ti mismo.'; end if;
  if not exists (select 1 from perfiles where id = p_usuario and empresa_id = mi_empresa()) then
    raise exception 'Ese usuario no es de tu empresa.';
  end if;
  if p_activo then
    select pl.max_usuarios into v_max from empresas e join planes pl on pl.id = e.plan where e.id = mi_empresa();
    select count(*) into v_activos from perfiles where empresa_id = mi_empresa() and activo;
    if v_activos >= v_max then raise exception 'Tu plan permite % usuarios activos.', v_max; end if;
  end if;
  update perfiles set activo = p_activo where id = p_usuario;
end $$;

-- Reasignar un prospecto a otro asesor de la misma empresa.
create or replace function public.reasignar_prospecto(p_prospecto uuid, p_asesor uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if mi_rol() is distinct from 'admin' or mi_empresa() is null then
    raise exception 'Solo el administrador puede reasignar prospectos.';
  end if;
  if not exists (select 1 from perfiles where id = p_asesor and empresa_id = mi_empresa() and activo) then
    raise exception 'Ese asesor no es de tu empresa.';
  end if;
  update prospectos set user_id = p_asesor where id = p_prospecto and empresa_id = mi_empresa();
end $$;

-- 10) PANEL DEL SUPERADMIN: estado y plan de cada empresa, y su uso (sin ver el detalle del negocio).
create or replace function public.resumen_empresas()
returns table (id uuid, nombre text, slug text, plan text, estado text, created_at timestamptz,
               usuarios bigint, prospectos bigint, ia_mes bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not es_superadmin() then raise exception 'Solo el superadmin.'; end if;
  return query
  select e.id, e.nombre, e.slug, e.plan, e.estado, e.created_at,
         (select count(*) from perfiles p where p.empresa_id = e.id and p.activo),
         (select count(*) from prospectos x where x.empresa_id = e.id and x.activo),
         (select count(*) from uso_ia u where u.empresa_id = e.id and u.created_at >= date_trunc('month', now()))
  from empresas e order by e.created_at;
end $$;

create or replace function public.cambiar_empresa(p_empresa uuid, p_estado text, p_plan text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_superadmin() then raise exception 'Solo el superadmin.'; end if;
  update empresas set estado = coalesce(p_estado, estado), plan = coalesce(p_plan, plan) where id = p_empresa;
end $$;

-- Marca pública por slug (solo nombre, logo y color) para la pantalla de inicio de sesión con su marca.
create or replace function public.marca_por_slug(p_slug text)
returns table (nombre text, logo_url text, color_primario text)
language sql stable security definer set search_path = public as $$
  select nombre, logo_url, color_primario from empresas where slug = p_slug and estado <> 'suspendida'
$$;

grant execute on function public.actualizar_empresa(text, text, text, int, text),
                          public.cambiar_estado_usuario(uuid, boolean),
                          public.reasignar_prospecto(uuid, uuid),
                          public.resumen_empresas(),
                          public.cambiar_empresa(uuid, text, text) to authenticated;
grant execute on function public.marca_por_slug(text) to anon, authenticated;
revoke execute on function public.actualizar_empresa(text, text, text, int, text), public.cambiar_estado_usuario(uuid, boolean),
  public.reasignar_prospecto(uuid, uuid), public.resumen_empresas(), public.cambiar_empresa(uuid, text, text) from anon, public;

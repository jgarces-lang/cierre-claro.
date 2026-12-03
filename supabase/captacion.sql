-- =========================================================
-- CierreClaro · Captación de leads y reporte mensual
-- Ejecutar UNA vez en Supabase → SQL Editor → New query → Run
-- (después de multiempresa.sql). Se puede volver a correr sin daño.
-- =========================================================

-- 1) DE DÓNDE VIENE CADA PROSPECTO (origen fino: formulario, campaña, anuncio, UTM).
alter table public.prospectos
  add column if not exists email         text,
  add column if not exists entrada       text not null default 'manual',   -- manual | formulario | webhook
  add column if not exists formulario_id uuid,
  add column if not exists campana       text,
  add column if not exists anuncio       text,
  add column if not exists utm_source    text,
  add column if not exists utm_medium    text,
  add column if not exists utm_campaign  text,
  add column if not exists utm_content   text,
  add column if not exists cerrado_at    timestamptz;                      -- cuándo se cerró la venta

alter table public.prospectos drop constraint if exists prospectos_entrada_chk;
alter table public.prospectos add constraint prospectos_entrada_chk check (entrada in ('manual', 'formulario', 'webhook'));

-- Las ventas cerradas que ya existían toman como fecha de cierre su último contacto.
update public.prospectos set cerrado_at = ultimo_contacto where estado = 'Cerrado' and cerrado_at is null;

create index if not exists prospectos_empresa_creado_idx on public.prospectos (empresa_id, created_at);
create index if not exists prospectos_empresa_cierre_idx on public.prospectos (empresa_id, cerrado_at);

-- 2) HISTORIAL DE ESTADOS: para medir el embudo (cuántos llegaron a cotizar, cuántos cerraron).
create table if not exists public.cambios_estado (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas (id) on delete cascade,
  prospecto_id uuid not null references public.prospectos (id) on delete cascade,
  de           text,
  a            text not null,
  created_at   timestamptz not null default now()
);
create index if not exists cambios_estado_idx on public.cambios_estado (empresa_id, prospecto_id);
alter table public.cambios_estado enable row level security;
drop policy if exists "Empresa: leer cambios de estado" on public.cambios_estado;
create policy "Empresa: leer cambios de estado" on public.cambios_estado for select to authenticated
  using (empresa_id = mi_empresa() and exists (select 1 from prospectos p where p.id = prospecto_id));
grant select on public.cambios_estado to authenticated;

-- Disparadores: anotan cada cambio de estado y la fecha de cierre. Nadie tiene que acordarse.
-- BEFORE para poder poner cerrado_at; el insert del historial va en AFTER (necesita que el prospecto exista).
create or replace function public.anotar_estado_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into cambios_estado (empresa_id, prospecto_id, de, a) values (new.empresa_id, new.id, null, new.estado);
  return new;
end $$;
create or replace function public.anotar_estado_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado is distinct from old.estado then
    insert into cambios_estado (empresa_id, prospecto_id, de, a) values (new.empresa_id, new.id, old.estado, new.estado);
  end if;
  return new;
end $$;
create or replace function public.fecha_cierre() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.estado = 'Cerrado' and new.cerrado_at is null then new.cerrado_at := now(); end if;
  elsif new.estado is distinct from old.estado then
    new.cerrado_at := case when new.estado = 'Cerrado' then now() else null end;
  end if;
  return new;
end $$;
drop trigger if exists prospectos_fecha_cierre on public.prospectos;
create trigger prospectos_fecha_cierre before insert or update of estado on public.prospectos
  for each row execute function public.fecha_cierre();
drop trigger if exists prospectos_historial_ins on public.prospectos;
create trigger prospectos_historial_ins after insert on public.prospectos
  for each row execute function public.anotar_estado_insert();
drop trigger if exists prospectos_historial_upd on public.prospectos;
create trigger prospectos_historial_upd after update of estado on public.prospectos
  for each row execute function public.anotar_estado_update();

-- 3) FORMULARIOS: páginas de captura que CierreClaro le crea a cada empresa (para la pauta, la bio, el QR…).
create table if not exists public.formularios (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default mi_empresa() references public.empresas (id) on delete cascade,
  nombre      text not null check (length(trim(nombre)) between 2 and 60),        -- nombre interno: "Pauta diciembre"
  titulo      text not null check (length(trim(titulo)) between 2 and 90),        -- lo que ve el cliente
  descripcion text check (length(descripcion) <= 300),
  pregunta    text check (length(pregunta) <= 120),                               -- "¿Qué producto te interesa?"
  pide_email  boolean not null default false,
  boton       text not null default 'Quiero que me contacten' check (length(boton) <= 40),
  gracias     text not null default '¡Listo! Te escribimos muy pronto por WhatsApp.' check (length(gracias) <= 200),
  origen      text not null default 'Formulario web',                             -- cómo se clasifica si no trae UTM
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists formularios_empresa_idx on public.formularios (empresa_id);
alter table public.formularios enable row level security;
drop policy if exists "Empresa: leer formularios" on public.formularios;
create policy "Empresa: leer formularios" on public.formularios for select to authenticated
  using (empresa_id = mi_empresa());
drop policy if exists "Empresa: admin crea formularios" on public.formularios;
create policy "Empresa: admin crea formularios" on public.formularios for insert to authenticated
  with check (empresa_id = mi_empresa() and mi_rol() = 'admin');
drop policy if exists "Empresa: admin edita formularios" on public.formularios;
create policy "Empresa: admin edita formularios" on public.formularios for update to authenticated
  using (empresa_id = mi_empresa() and mi_rol() = 'admin') with check (empresa_id = mi_empresa());
grant select, insert, update on public.formularios to authenticated;

alter table public.prospectos drop constraint if exists prospectos_formulario_fk;
alter table public.prospectos add constraint prospectos_formulario_fk
  foreign key (formulario_id) references public.formularios (id) on delete set null;

-- Lo que ve un visitante SIN sesión: solo el formulario activo y la marca de su empresa.
create or replace function public.formulario_publico(p_id uuid)
returns table (titulo text, descripcion text, pregunta text, pide_email boolean, boton text, gracias text,
               empresa text, logo_url text, color_primario text)
language sql stable security definer set search_path = public as $$
  select f.titulo, f.descripcion, f.pregunta, f.pide_email, f.boton, f.gracias, e.nombre, e.logo_url, e.color_primario
  from formularios f join empresas e on e.id = f.empresa_id
  where f.id = p_id and f.activo and e.estado <> 'suspendida'
$$;
grant execute on function public.formulario_publico(uuid) to anon, authenticated;

-- 4) LLAVE DE ENTRADA DE LEADS por empresa (para Make, Zapier o cualquier sistema que mande leads).
alter table public.empresas add column if not exists token_leads text;
update public.empresas set token_leads = encode(extensions.gen_random_bytes(18), 'hex') where token_leads is null;
alter table public.empresas alter column token_leads set default encode(extensions.gen_random_bytes(18), 'hex');
create unique index if not exists empresas_token_leads_idx on public.empresas (token_leads);

-- El admin ve y cambia SU llave (cambiarla apaga la anterior al instante).
create or replace function public.mi_token_leads() returns text
language sql stable security definer set search_path = public as $$
  select token_leads from empresas where id = mi_empresa() and mi_rol() = 'admin'
$$;
create or replace function public.renovar_token_leads() returns text
language plpgsql security definer set search_path = public as $$
declare v text := encode(extensions.gen_random_bytes(18), 'hex');
begin
  if mi_rol() is distinct from 'admin' then raise exception 'Solo el administrador puede cambiar la llave.'; end if;
  update empresas set token_leads = v where id = mi_empresa();
  return v;
end $$;
grant execute on function public.mi_token_leads(), public.renovar_token_leads() to authenticated;
revoke execute on function public.mi_token_leads(), public.renovar_token_leads() from anon, public;

-- Clave para reconocer al mismo cliente: los últimos 10 dígitos del teléfono
-- (+57 315 123 4567 = 3151234567) o el correo en minúscula.
create or replace function public.clave_contacto(t text) returns text
language sql immutable set search_path = public as $$
  select case when position('@' in coalesce(t, '')) > 0 then lower(trim(t))
              else right(regexp_replace(coalesce(t, ''), '\D', '', 'g'), 10) end
$$;

-- 5) REGISTRAR UN LEAD QUE LLEGA SOLO (formulario o llave). Solo lo llama el servidor de CierreClaro.
--    · Reparte en rotación: se lo da al asesor activo con menos leads nuevos en los últimos 30 días.
--    · Si el mismo contacto ya existe en la empresa, NO duplica: le suma una interacción.
create or replace function public.registrar_lead(
  p_empresa uuid, p_formulario uuid, p_entrada text,
  p_nombre text, p_contacto text, p_email text, p_mensaje text, p_origen text,
  p_campana text, p_anuncio text, p_utm_source text, p_utm_medium text, p_utm_campaign text, p_utm_content text)
returns table (prospecto_id uuid, duplicado boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_resp uuid; v_id uuid; v_nota text; v_estado text;
  v_contacto text := clave_contacto(p_contacto);
begin
  select estado into v_estado from empresas where id = p_empresa;
  if v_estado is null or v_estado = 'suspendida' then raise exception 'Empresa no disponible.'; end if;
  if length(trim(coalesce(p_nombre, ''))) < 2 then raise exception 'Falta el nombre.'; end if;
  if length(regexp_replace(coalesce(p_contacto, ''), '\D', '', 'g')) < 7 then raise exception 'Falta un WhatsApp o teléfono válido.'; end if;

  v_nota := 'Llegó solo por ' || case p_entrada when 'formulario' then 'el formulario' else 'una integración' end
    || coalesce(' · campaña «' || nullif(trim(coalesce(p_campana, p_utm_campaign)), '') || '»', '')
    || coalesce(' · anuncio «' || nullif(trim(coalesce(p_anuncio, p_utm_content)), '') || '»', '')
    || coalesce('. Escribió: ' || nullif(trim(p_mensaje), ''), '');
  v_nota := left(v_nota, 500);

  -- ¿Ya lo teníamos? (mismo contacto, sin importar espacios)
  select p.id, p.user_id into v_id, v_resp from prospectos p
   where p.empresa_id = p_empresa and p.activo
     and clave_contacto(p.contacto) = v_contacto
   order by p.created_at desc limit 1;

  if v_id is not null then
    insert into interacciones (empresa_id, user_id, prospecto_id, canal, nota)
    values (p_empresa, v_resp, v_id, 'Formulario', 'Volvió a escribir. ' || v_nota);
    return query select v_id, true;
    return;
  end if;

  -- Rotación entre el equipo activo (admin incluido si no hay asesores).
  select pf.id into v_resp from perfiles pf
   where pf.empresa_id = p_empresa and pf.activo and pf.rol in ('asesor', 'admin')
   order by (pf.rol = 'admin'),   -- primero los asesores
            (select count(*) from prospectos x where x.user_id = pf.id and x.entrada <> 'manual'
               and x.created_at > now() - interval '30 days'),
            pf.created_at
   limit 1;
  if v_resp is null then raise exception 'La empresa no tiene usuarios activos.'; end if;

  insert into prospectos (empresa_id, user_id, nombre, contacto, email, origen, estado, monto, ultimo_contacto,
                          entrada, formulario_id, campana, anuncio, utm_source, utm_medium, utm_campaign, utm_content)
  values (p_empresa, v_resp, left(trim(p_nombre), 80), left(trim(p_contacto), 60), nullif(left(trim(coalesce(p_email, '')), 120), ''),
          coalesce(nullif(p_origen, ''), 'Formulario web'), 'Nuevo', 0, now(),
          p_entrada, p_formulario, nullif(left(trim(coalesce(p_campana, p_utm_campaign, '')), 120), ''),
          nullif(left(trim(coalesce(p_anuncio, p_utm_content, '')), 120), ''),
          nullif(left(p_utm_source, 60), ''), nullif(left(p_utm_medium, 60), ''),
          nullif(left(p_utm_campaign, 120), ''), nullif(left(p_utm_content, 120), ''))
  returning id into v_id;

  insert into interacciones (empresa_id, user_id, prospecto_id, canal, nota)
  values (p_empresa, v_resp, v_id, 'Formulario', v_nota);
  return query select v_id, false;
end $$;
-- Nadie desde el navegador: solo el servidor con la clave secreta (service_role).
revoke execute on function public.registrar_lead(uuid, uuid, text, text, text, text, text, text, text, text, text, text, text, text) from anon, authenticated, public;
grant execute on function public.registrar_lead(uuid, uuid, text, text, text, text, text, text, text, text, text, text, text, text) to service_role;

-- 6) REPORTE MENSUAL. security invoker → respeta RLS: el admin ve su empresa, el asesor solo lo suyo.
--    Todo se calcula aquí, en la base, para que la app siga rápida en el celular.
create or replace function public.reporte_mensual(p_mes date)
returns jsonb
language sql stable security invoker set search_path = public as $$
with r as (
  select date_trunc('month', p_mes)::timestamptz as ini,
         (date_trunc('month', p_mes) + interval '1 month')::timestamptz as fin,
         (date_trunc('month', p_mes) - interval '1 month')::timestamptz as ini_ant,
         coalesce((select dias_alerta from empresas where id = mi_empresa()), 3) as dias
),
p as (select * from prospectos where activo or estado = 'Cerrado'),
nuevos as (select p.* from p, r where p.created_at >= r.ini and p.created_at < r.fin),
cerrados as (select p.* from p, r where p.cerrado_at >= r.ini and p.cerrado_at < r.fin),
hist as (select distinct prospecto_id, a from cambios_estado)
select jsonb_build_object(
  'mes', to_char((select ini from r), 'YYYY-MM'),
  'nuevos', (select count(*) from nuevos),
  'nuevos_mes_anterior', (select count(*) from p, r where p.created_at >= r.ini_ant and p.created_at < r.ini),
  'ventas', (select count(*) from cerrados),
  'ventas_monto', (select coalesce(sum(monto), 0) from cerrados),
  'ventas_mes_anterior', (select count(*) from p, r where p.cerrado_at >= r.ini_ant and p.cerrado_at < r.ini),
  'ventas_monto_mes_anterior', (select coalesce(sum(monto), 0) from p, r where p.cerrado_at >= r.ini_ant and p.cerrado_at < r.ini),
  'dias_promedio_cierre', (select round(avg(extract(epoch from (cerrado_at - created_at)) / 86400)::numeric, 1) from cerrados),
  'en_juego', (select coalesce(sum(monto), 0) from p where estado <> 'Cerrado' and activo),
  'embudo', jsonb_build_object(
     'llegaron',   (select count(*) from nuevos),
     'avanzaron',  (select count(*) from nuevos n where n.estado <> 'Nuevo'
                      or exists (select 1 from hist h where h.prospecto_id = n.id and h.a <> 'Nuevo')),
     'cotizaron',  (select count(*) from nuevos n where n.estado in ('Cotizado', 'Cerrado')
                      or exists (select 1 from hist h where h.prospecto_id = n.id and h.a in ('Cotizado', 'Cerrado'))),
     'cerraron',   (select count(*) from nuevos n where n.estado = 'Cerrado')),
  'por_origen', coalesce((select jsonb_agg(x order by x.leads desc) from (
     select n.origen as nombre, count(*) as leads,
            count(*) filter (where n.estado = 'Cerrado') as cerrados,
            coalesce(sum(n.monto) filter (where n.estado = 'Cerrado'), 0) as monto
     from nuevos n group by n.origen) x), '[]'::jsonb),
  'por_campana', coalesce((select jsonb_agg(x order by x.leads desc) from (
     select coalesce(n.campana, n.utm_campaign) as nombre, count(*) as leads,
            count(*) filter (where n.estado = 'Cerrado') as cerrados,
            coalesce(sum(n.monto) filter (where n.estado = 'Cerrado'), 0) as monto
     from nuevos n where coalesce(n.campana, n.utm_campaign) is not null
     group by coalesce(n.campana, n.utm_campaign)) x), '[]'::jsonb),
  'por_asesor', coalesce((select jsonb_agg(x order by x.monto desc, x.leads desc) from (
     select pf.nombre,
            (select count(*) from nuevos n where n.user_id = pf.id) as leads,
            (select count(*) from cerrados c where c.user_id = pf.id) as cerrados,
            (select coalesce(sum(c.monto), 0) from cerrados c where c.user_id = pf.id) as monto,
            (select count(*) from p, r where p.user_id = pf.id and p.activo and p.estado <> 'Cerrado'
               and p.ultimo_contacto < now() - make_interval(days => r.dias)) as atrasados
     from perfiles pf where pf.empresa_id = mi_empresa() and pf.rol in ('admin', 'asesor')
       and (mi_rol() = 'admin' or pf.id = auth.uid())) x), '[]'::jsonb),
  'por_dia', coalesce((select jsonb_agg(x order by x.dia) from (
     select to_char(d, 'YYYY-MM-DD') as dia,
            (select count(*) from nuevos n where n.created_at >= d and n.created_at < d + interval '1 day') as leads
     from r, generate_series(r.ini, r.fin - interval '1 day', interval '1 day') d) x), '[]'::jsonb),
  'enfriados', coalesce((select jsonb_agg(x) from (
     select p.id, p.nombre, p.monto, p.estado,
            floor(extract(epoch from (now() - p.ultimo_contacto)) / 86400)::int as dias
     from p, r where p.activo and p.estado <> 'Cerrado' and p.ultimo_contacto < now() - make_interval(days => r.dias)
     order by p.monto desc, p.ultimo_contacto limit 10) x), '[]'::jsonb),
  'enfriados_total', (select count(*) from p, r where p.activo and p.estado <> 'Cerrado'
                        and p.ultimo_contacto < now() - make_interval(days => r.dias))
)
$$;
grant execute on function public.reporte_mensual(date) to authenticated;
revoke execute on function public.reporte_mensual(date) from anon, public;

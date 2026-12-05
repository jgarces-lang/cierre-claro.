-- =====================================================================
-- CierreClaro · Personalización de marca por empresa
--   1) Etapas del embudo con nombre propio de cada empresa (colores fijos)
--   2) Logo subido como imagen (Supabase Storage, bucket "logos")
-- Se corre DESPUÉS de multiempresa.sql y captacion.sql. Se puede correr
-- dos veces sin dañar nada.
-- =====================================================================

-- ---------- 1) Etapas editables ----------
-- Por dentro las etapas siguen siendo las 4 de siempre (Nuevo, Cotizado,
-- En Seguimiento, Cerrado): reportes, embudo y fecha de cierre dependen de
-- ellas. Cada empresa solo cambia CÓMO se llaman. Los colores son los de la
-- paleta de CierreClaro (iguales para todos, con modo claro y oscuro).
-- Formato: {"Cotizado": {"nombre": "Propuesta enviada"}, ...}
alter table public.empresas add column if not exists etapas jsonb not null default '{}'::jsonb;
alter table public.empresas drop constraint if exists empresas_etapas_objeto;
alter table public.empresas add constraint empresas_etapas_objeto check (jsonb_typeof(etapas) = 'object');

create or replace function public.actualizar_etapas(p_etapas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  limpio jsonb := '{}'::jsonb;
  k text; v jsonb; nom text;
begin
  if mi_rol() is distinct from 'admin' or mi_empresa() is null then
    raise exception 'Solo el administrador de la empresa puede cambiar las etapas.';
  end if;
  if p_etapas is null or jsonb_typeof(p_etapas) <> 'object' then
    raise exception 'Formato de etapas no válido.';
  end if;
  for k, v in select * from jsonb_each(p_etapas) loop
    if k not in ('Nuevo', 'Cotizado', 'En Seguimiento', 'Cerrado') then
      raise exception 'Etapa desconocida: %', k;
    end if;
    nom := trim(coalesce(v->>'nombre', ''));
    if length(nom) < 2 or length(nom) > 24 then
      raise exception 'El nombre de cada etapa debe tener entre 2 y 24 letras.';
    end if;
    limpio := limpio || jsonb_build_object(k, jsonb_build_object('nombre', nom));
  end loop;
  -- Dos etapas con el mismo nombre confundirían al equipo.
  if (select count(distinct lower(e->>'nombre')) from jsonb_each(limpio) as t(_k, e))
     <> (select count(*) from jsonb_each(limpio)) then
    raise exception 'Dos etapas no pueden llamarse igual.';
  end if;
  update empresas set etapas = limpio where id = mi_empresa();
  return limpio;
end $$;

revoke execute on function public.actualizar_etapas(jsonb) from anon, public;
grant execute on function public.actualizar_etapas(jsonb) to authenticated;

-- ---------- 2) Logo como imagen ----------
-- Nota: el color de marca por empresa (empresas.color_primario) queda en la
-- base de datos pero la app ya no lo usa: todas las empresas usan la paleta fija.

-- Bucket público de solo lectura: el logo se muestra en el login y en los
-- formularios públicos. Máximo 1 MB y solo PNG, JPG o WEBP (no SVG: puede
-- llevar código). Cada empresa escribe solo en su carpeta: logos/<empresa_id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Logos: subir el de mi empresa" on storage.objects;
drop policy if exists "Logos: cambiar el de mi empresa" on storage.objects;
drop policy if exists "Logos: borrar el de mi empresa" on storage.objects;
drop policy if exists "Logos: ver los de mi empresa" on storage.objects;

-- Storage exige poder "ver" el archivo para reemplazarlo o borrarlo.
create policy "Logos: ver los de mi empresa" on storage.objects for select to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = public.mi_empresa()::text);

create policy "Logos: subir el de mi empresa" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and public.mi_rol() = 'admin'
              and (storage.foldername(name))[1] = public.mi_empresa()::text);
create policy "Logos: cambiar el de mi empresa" on storage.objects for update to authenticated
  using (bucket_id = 'logos' and public.mi_rol() = 'admin'
         and (storage.foldername(name))[1] = public.mi_empresa()::text);
create policy "Logos: borrar el de mi empresa" on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and public.mi_rol() = 'admin'
         and (storage.foldername(name))[1] = public.mi_empresa()::text);

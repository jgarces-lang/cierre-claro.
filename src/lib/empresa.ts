import { useEffect, useState, useSyncExternalStore } from "react";
import { supabase } from "./supabase";
import { alCambiarSesion } from "./auth";

// Quién es el usuario dentro de CierreClaro: su perfil (rol) y su empresa (marca, plan y parámetros).
export type Rol = "superadmin" | "admin" | "asesor";
export type Empresa = {
  id: string; nombre: string; slug: string; plan: string; estado: "prueba" | "activa" | "suspendida";
  logo_url: string | null; color_primario: string; dias_alerta: number; tono_ia: "tu" | "usted";
  planes: { nombre: string; precio: number; max_usuarios: number; cupo_ia_mes: number } | null;
};
export type Perfil = { id: string; nombre: string; email: string; rol: Rol; activo: boolean; empresa_id: string | null };
export type MiCuenta = { perfil: Perfil | null; empresa: Empresa | null };

const COLOR_BASE = "#12355B";
let cache: MiCuenta | null = null;
let cargando = false;
const subs = new Set<() => void>();
const publicar = (c: MiCuenta | null) => { cache = c; subs.forEach((f) => f()); };

if (typeof window !== "undefined") {
  alCambiarSesion((s) => { publicar(null); if (s) refrescarCuenta(); });
}

export async function refrescarCuenta() {
  cargando = true;
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) { cargando = false; publicar(null); return; }
  const { data: perfil } = await supabase.from("perfiles").select("id, nombre, email, rol, activo, empresa_id").eq("id", u.user.id).maybeSingle();
  let empresa: Empresa | null = null;
  if (perfil?.empresa_id) {
    // Si la empresa está suspendida, RLS no la devuelve: empresa queda en null.
    const { data } = await supabase.from("empresas")
      .select("id, nombre, slug, plan, estado, logo_url, color_primario, dias_alerta, tono_ia, planes(nombre, precio, max_usuarios, cupo_ia_mes)")
      .eq("id", perfil.empresa_id).maybeSingle();
    empresa = (data as unknown as Empresa) ?? null;
  }
  cargando = false;
  publicar({ perfil: (perfil as Perfil) ?? null, empresa });
}

/** undefined mientras carga; luego { perfil, empresa }. */
export function useMiCuenta(): MiCuenta | undefined {
  useEffect(() => { if (!cache && !cargando) refrescarCuenta(); }, []);
  const c = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => cache, () => null);
  return c ?? undefined;
}

/** Días sin contacto para marcar ⚠ (parámetro de cada empresa; 3 por defecto). */
export const diasAlerta = (c: MiCuenta | undefined) => c?.empresa?.dias_alerta ?? 3;

/** Línea blanca: el color de la empresa reemplaza el azul de CierreClaro en el encabezado. */
export function estiloMarca(e: Empresa | null | undefined): React.CSSProperties | undefined {
  if (!e || e.color_primario.toUpperCase() === COLOR_BASE) return undefined;
  return { background: `linear-gradient(135deg, ${e.color_primario}, ${e.color_primario}cc)` };
}

/** El equipo de la empresa (solo el admin lo puede leer: RLS). */
export function useEquipo(habilitado: boolean) {
  const [equipo, setEquipo] = useState<Perfil[]>([]);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!habilitado) return;
    supabase.from("perfiles").select("id, nombre, email, rol, activo, empresa_id").order("created_at")
      .then(({ data }) => setEquipo((data as Perfil[]) ?? []));
  }, [habilitado, version]);
  return { equipo, recargar: () => setVersion((v) => v + 1) };
}

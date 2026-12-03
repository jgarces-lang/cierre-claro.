import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";

// =====================================================================
// Altas de usuarios y empresas. Corren SOLO en el servidor porque crear
// usuarios en Supabase Auth necesita la llave SECRETA (SUPABASE_SECRET_KEY),
// que vive en Vercel sin prefijo VITE_ y nunca llega al navegador.
// Antes de crear nada, se verifica quién pide y qué rol tiene.
// =====================================================================

type Resultado = { ok: boolean; error: string | null };
const url = () => import.meta.env.VITE_SUPABASE_URL;

function clienteServicio() {
  const llave = process.env["SUPABASE_SECRET_KEY"];
  if (!llave) return null;
  return createClient(url(), llave, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Verifica el token y devuelve el perfil de quien hace la petición. */
async function quienPide(token: string) {
  const sb = clienteServicio();
  if (!sb) return { sb: null, perfil: null, error: "Falta configurar SUPABASE_SECRET_KEY en el servidor." };
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return { sb, perfil: null, error: "Tu sesión expiró. Vuelve a entrar." };
  const { data: perfil } = await sb.from("perfiles").select("id, rol, activo, empresa_id").eq("id", data.user.id).maybeSingle();
  if (!perfil || !perfil.activo) return { sb, perfil: null, error: "Tu usuario no está activo." };
  return { sb, perfil, error: null };
}

const correoValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** Crea el usuario en Auth y su perfil. Si el perfil falla, borra el usuario (no queda nada a medias). */
async function crearUsuarioConPerfil(sb: NonNullable<ReturnType<typeof clienteServicio>>, d: { nombre: string; email: string; password: string; rol: "admin" | "asesor"; empresaId: string }): Promise<Resultado> {
  const { data, error } = await sb.auth.admin.createUser({ email: d.email.trim().toLowerCase(), password: d.password, email_confirm: true });
  if (error || !data.user) {
    return { ok: false, error: /already|registered|exists/i.test(error?.message ?? "") ? "Ya existe un usuario con ese correo." : "No se pudo crear el usuario." };
  }
  const r = await sb.from("perfiles").insert({ id: data.user.id, empresa_id: d.empresaId, nombre: d.nombre.trim(), email: d.email.trim().toLowerCase(), rol: d.rol });
  if (r.error) {
    await sb.auth.admin.deleteUser(data.user.id);
    return { ok: false, error: "No se pudo guardar el perfil del usuario." };
  }
  return { ok: true, error: null };
}

function validarUsuario(d: { nombre: string; email: string; password: string }): string | null {
  if (d.nombre.trim().length < 2) return "Escribe el nombre.";
  if (!correoValido(d.email)) return "Escribe un correo válido.";
  if (d.password.length < 8) return "La contraseña debe tener mínimo 8 caracteres.";
  return null;
}

// ---------------------------------------------------------------------
// ADMIN de una empresa: agrega un asesor a SU empresa (respetando el límite del plan).
// ---------------------------------------------------------------------
export const crearAsesor = createServerFn({ method: "POST" })
  .inputValidator((d: { token: string; nombre: string; email: string; password: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const { sb, perfil, error } = await quienPide(data.token);
    if (!sb || !perfil) return { ok: false, error };
    if (perfil.rol !== "admin" || !perfil.empresa_id) return { ok: false, error: "Solo el administrador de la empresa puede agregar usuarios." };
    const invalido = validarUsuario(data);
    if (invalido) return { ok: false, error: invalido };

    const { data: emp } = await sb.from("empresas").select("estado, planes(max_usuarios)").eq("id", perfil.empresa_id).maybeSingle();
    if (!emp || emp.estado === "suspendida") return { ok: false, error: "Tu empresa no está activa." };
    const max = (emp.planes as unknown as { max_usuarios: number } | null)?.max_usuarios ?? 1;
    const { count } = await sb.from("perfiles").select("id", { count: "exact", head: true }).eq("empresa_id", perfil.empresa_id).eq("activo", true);
    if ((count ?? 0) >= max) return { ok: false, error: `Tu plan permite ${max} usuario(s) activo(s). Cambia de plan para agregar más.` };

    return crearUsuarioConPerfil(sb, { ...data, rol: "asesor", empresaId: perfil.empresa_id });
  });

// ---------------------------------------------------------------------
// SUPERADMIN: da de alta una empresa nueva con su administrador (onboarding).
// ---------------------------------------------------------------------
export const crearEmpresa = createServerFn({ method: "POST" })
  .inputValidator((d: { token: string; nombre: string; slug: string; plan: string; adminNombre: string; adminEmail: string; adminPassword: string }) => d)
  .handler(async ({ data }): Promise<Resultado> => {
    const { sb, perfil, error } = await quienPide(data.token);
    if (!sb || !perfil) return { ok: false, error };
    if (perfil.rol !== "superadmin") return { ok: false, error: "Solo el superadmin puede crear empresas." };
    if (data.nombre.trim().length < 2) return { ok: false, error: "Escribe el nombre de la empresa." };
    const slug = data.slug.trim().toLowerCase();
    if (!/^[a-z0-9-]{3,40}$/.test(slug)) return { ok: false, error: "El identificador solo lleva minúsculas, números y guiones (3 a 40)." };
    if (!["basico", "pro", "equipo"].includes(data.plan)) return { ok: false, error: "Plan no válido." };
    const invalido = validarUsuario({ nombre: data.adminNombre, email: data.adminEmail, password: data.adminPassword });
    if (invalido) return { ok: false, error: invalido };

    const { data: emp, error: e1 } = await sb.from("empresas").insert({ nombre: data.nombre.trim(), slug, plan: data.plan, estado: "prueba" }).select("id").single();
    if (e1 || !emp) return { ok: false, error: /duplicate|unique/i.test(e1?.message ?? "") ? "Ya existe una empresa con ese identificador." : "No se pudo crear la empresa." };

    const r = await crearUsuarioConPerfil(sb, { nombre: data.adminNombre, email: data.adminEmail, password: data.adminPassword, rol: "admin", empresaId: emp.id });
    if (!r.ok) { await sb.from("empresas").delete().eq("id", emp.id); return r; }
    return { ok: true, error: null };
  });

import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";

// =====================================================================
// Captación: leads que llegan SOLOS al CRM, sin que nadie los digite.
//  · Formularios de CierreClaro (/f/:id): para la pauta de Meta, la bio, un QR…
//  · Llave de entrada (/api/leads/:llave): para Make, Zapier o cualquier sistema.
// Todo se guarda en el servidor con la clave secreta, llamando a registrar_lead()
// en la base: ahí se valida, se evita el duplicado y se reparte al equipo.
// =====================================================================

type Opc = string | undefined;
export type DatosLead = {
  nombre: string; contacto: string; email?: Opc; mensaje?: Opc; origen?: Opc;
  campana?: Opc; anuncio?: Opc;
  utm_source?: Opc; utm_medium?: Opc; utm_campaign?: Opc; utm_content?: Opc;
};
export type ResultadoLead = { ok: boolean; error: string | null; duplicado?: boolean; id?: string };

export function clienteServicio() {
  const llave = process.env["SUPABASE_SECRET_KEY"];
  if (!llave) return null;
  return createClient(import.meta.env.VITE_SUPABASE_URL, llave, { auth: { persistSession: false, autoRefreshToken: false } });
}

// Si el enlace de Meta se abre por fuera de un anuncio, llegan las llaves sin reemplazar ({{campaign.name}}): se ignoran.
const txt = (v: unknown, max: number) => {
  const s = typeof v === "string" || typeof v === "number" ? String(v).trim() : "";
  return /\{\{.*\}\}/.test(s) ? "" : s.slice(0, max);
};

/** Si el lead trae utm_source (o la plataforma de Meta), de ahí sale el origen. */
export function origenDesde(fuente: string | undefined, porDefecto: string) {
  const f = txt(fuente, 60).toLowerCase();
  if (/^(ig|instagram)/.test(f)) return "Instagram";
  if (/^(fb|facebook|meta|messenger|an$|audience)/.test(f)) return "Facebook";
  if (/whatsapp|^wa$/.test(f)) return "WhatsApp";
  if (/google|youtube/.test(f)) return "Google";
  if (/tiktok/.test(f)) return "TikTok";
  return porDefecto;
}

export async function registrarLead(empresaId: string, formularioId: string | null, entrada: "formulario" | "webhook", d: DatosLead): Promise<ResultadoLead> {
  const sb = clienteServicio();
  if (!sb) return { ok: false, error: "El servidor no tiene configurada la llave secreta." };
  const { data, error } = await sb.rpc("registrar_lead", {
    p_empresa: empresaId, p_formulario: formularioId, p_entrada: entrada,
    p_nombre: txt(d.nombre, 80), p_contacto: txt(d.contacto, 60), p_email: txt(d.email, 120) || null,
    p_mensaje: txt(d.mensaje, 300) || null, p_origen: txt(d.origen, 40) || null,
    p_campana: txt(d.campana, 120) || null, p_anuncio: txt(d.anuncio, 120) || null,
    p_utm_source: txt(d.utm_source, 60) || null, p_utm_medium: txt(d.utm_medium, 60) || null,
    p_utm_campaign: txt(d.utm_campaign, 120) || null, p_utm_content: txt(d.utm_content, 120) || null,
  });
  if (error) {
    // Los mensajes de validación de la base son claros ("Falta el nombre."); lo demás se oculta.
    const claro = /Falta|Empresa no disponible|no tiene usuarios/.test(error.message);
    return { ok: false, error: claro ? error.message : "No se pudo registrar el lead." };
  }
  const fila = Array.isArray(data) ? data[0] : data;
  return { ok: true, error: null, duplicado: Boolean(fila?.duplicado), id: fila?.prospecto_id };
}

// ---------------------------------------------------------------------
// Formulario público: lo llena el cliente final, sin sesión.
// ---------------------------------------------------------------------
type Envio = DatosLead & { formularioId: string; trampa?: Opc };

export const enviarFormulario = createServerFn({ method: "POST" })
  .inputValidator((d: Envio) => d)
  .handler(async ({ data }): Promise<ResultadoLead> => {
    // Campo trampa: las personas no lo ven; los robots lo llenan. Respondemos "ok" y no guardamos nada.
    if (data.trampa) return { ok: true, error: null };
    if (!/^[0-9a-f-]{36}$/i.test(data.formularioId)) return { ok: false, error: "Formulario no encontrado." };
    const soloDigitos = txt(data.contacto, 60).replace(/\D/g, "");
    if (soloDigitos.length < 7) return { ok: false, error: "Escribe un WhatsApp o teléfono válido." };
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) return { ok: false, error: "Revisa el correo." };

    const sb = clienteServicio();
    if (!sb) return { ok: false, error: "El servidor no tiene configurada la llave secreta." };
    const { data: f } = await sb.from("formularios").select("id, empresa_id, origen, activo").eq("id", data.formularioId).maybeSingle();
    if (!f || !f.activo) return { ok: false, error: "Este formulario ya no está disponible." };

    return registrarLead(f.empresa_id, f.id, "formulario", {
      ...data,
      origen: origenDesde(data.utm_source, f.origen),
      campana: data.utm_campaign, anuncio: data.utm_content,
    });
  });

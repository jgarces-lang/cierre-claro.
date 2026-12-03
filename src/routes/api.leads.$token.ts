import { createFileRoute } from "@tanstack/react-router";
import { clienteServicio, origenDesde, registrarLead } from "@/lib/captacion";

// =====================================================================
// Entrada de leads por llave: POST /api/leads/<llave-de-la-empresa>
// La usan Make, Zapier, n8n o cualquier sistema (por ejemplo, para pasar los
// formularios instantáneos de Meta Lead Ads a CierreClaro en segundos).
// Acepta JSON o formulario, con nombres de campo en español o en inglés.
// =====================================================================

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...CORS } });

type Cuerpo = Record<string, unknown>;
/** Toma el primer campo que exista entre varios nombres posibles (nombre, name, full_name…). */
function campo(b: Cuerpo, ...nombres: string[]) {
  for (const n of nombres) {
    const v = b[n] ?? b[n.toLowerCase()];
    if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
  }
  return "";
}

async function leerCuerpo(request: Request): Promise<Cuerpo | null> {
  const tipo = request.headers.get("content-type") ?? "";
  try {
    if (tipo.includes("application/json")) {
      const b = await request.json();
      // Algunos sistemas mandan una lista o { data: {...} }.
      const obj = Array.isArray(b) ? b[0] : b?.data && typeof b.data === "object" ? b.data : b;
      return obj && typeof obj === "object" ? (obj as Cuerpo) : null;
    }
    const form = await request.formData();
    return Object.fromEntries(form.entries()) as Cuerpo;
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/leads/$token")({
  server: {
    handlers: {
      OPTIONS: () => new Response(null, { status: 204, headers: CORS }),
      GET: () => json({
        ok: true,
        uso: "Envía un POST con JSON a esta misma dirección.",
        campos: {
          nombre: "obligatorio (o name, full_name, first_name + last_name)",
          telefono: "obligatorio (o phone, phone_number, whatsapp, contacto)",
          email: "opcional", mensaje: "opcional",
          campana: "opcional (o campaign_name)", anuncio: "opcional (o ad_name)",
          origen: "opcional: facebook, instagram… (o platform, utm_source)",
        },
      }),
      POST: async ({ request, params }) => {
        const token = params.token;
        if (!/^[0-9a-f]{24,64}$/i.test(token)) return json({ ok: false, error: "Llave no válida." }, 401);
        const sb = clienteServicio();
        if (!sb) return json({ ok: false, error: "Servidor sin configurar." }, 500);
        const { data: empresa } = await sb.from("empresas").select("id, estado").eq("token_leads", token).maybeSingle();
        if (!empresa) return json({ ok: false, error: "Llave no válida." }, 401);
        if (empresa.estado === "suspendida") return json({ ok: false, error: "Empresa suspendida." }, 403);

        const b = await leerCuerpo(request);
        if (!b) return json({ ok: false, error: "No entendí el cuerpo. Manda JSON." }, 400);

        const nombre = campo(b, "nombre", "name", "full_name", "nombre_completo")
          || [campo(b, "first_name", "nombres"), campo(b, "last_name", "apellidos")].filter(Boolean).join(" ");
        const fuente = campo(b, "origen", "platform", "utm_source", "source");
        const r = await registrarLead(empresa.id, null, "webhook", {
          nombre,
          contacto: campo(b, "telefono", "phone", "phone_number", "whatsapp", "celular", "contacto"),
          email: campo(b, "email", "correo"),
          mensaje: campo(b, "mensaje", "message", "comentario", "comments"),
          origen: origenDesde(fuente, "Integración"),
          campana: campo(b, "campana", "campaña", "campaign_name", "campaign"),
          anuncio: campo(b, "anuncio", "ad_name", "ad"),
          utm_source: campo(b, "utm_source") || fuente, utm_medium: campo(b, "utm_medium"),
          utm_campaign: campo(b, "utm_campaign"), utm_content: campo(b, "utm_content"),
        });
        return r.ok ? json({ ok: true, id: r.id, duplicado: r.duplicado }, 201) : json({ ok: false, error: r.error }, 422);
      },
    },
  },
});

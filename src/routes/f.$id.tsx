import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { enviarFormulario } from "@/lib/captacion";
import { inputCls } from "@/components/app-ui";

// =====================================================================
// Formulario público de captación: /f/<id>?utm_source=…&utm_campaign=…
// Es lo que ve el cliente final cuando toca la pauta. Liviano y directo:
// 3 campos, un botón, y el lead cae en el CRM del asesor que le toca.
// =====================================================================

type Utm = { utm_source?: string | undefined; utm_medium?: string | undefined; utm_campaign?: string | undefined; utm_content?: string | undefined };
type Publico = { titulo: string; descripcion: string | null; pregunta: string | null; pide_email: boolean; boton: string; gracias: string; empresa: string; logo_url: string | null; color_primario: string };

export const Route = createFileRoute("/f/$id")({
  head: () => ({ meta: [{ title: "Déjanos tus datos" }, { name: "robots", content: "noindex" }] }),
  validateSearch: (s: Record<string, unknown>): Utm => {
    const t = (k: string) => (typeof s[k] === "string" ? (s[k] as string).slice(0, 120) : undefined);
    return { utm_source: t("utm_source"), utm_medium: t("utm_medium"), utm_campaign: t("utm_campaign"), utm_content: t("utm_content") };
  },
  component: FormularioPublico,
});

function FormularioPublico() {
  const { id } = Route.useParams();
  const utm = Route.useSearch();
  const [f, setF] = useState<Publico | null | undefined>(undefined);
  const [datos, setDatos] = useState({ nombre: "", contacto: "", email: "", mensaje: "", trampa: "" });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    supabase.rpc("formulario_publico", { p_id: id }).then(({ data }) => {
      const fila = Array.isArray(data) ? data[0] : data;
      setF((fila as Publico) ?? null);
    });
  }, [id]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (datos.nombre.trim().length < 2) return setError("Escribe tu nombre.");
    if (datos.contacto.replace(/\D/g, "").length < 7) return setError("Escribe tu WhatsApp o teléfono.");
    setEnviando(true);
    try {
      const r = await enviarFormulario({ data: { formularioId: id, ...datos, ...utm } });
      if (r.ok) setListo(true); else setError(r.error ?? "No se pudo enviar. Intenta de nuevo.");
    } catch {
      setError("No se pudo enviar. Revisa tu conexión e intenta de nuevo.");
    }
    setEnviando(false);
  }

  const color = f?.color_primario ?? "#12355B";
  if (f === undefined) return <Centro><Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Cargando" /></Centro>;
  if (f === null) return <Centro><p className="text-center text-lg font-bold">Este formulario ya no está disponible.</p></Centro>;

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-md px-5 pb-16 pt-8">
        <div className="flex items-center gap-3">
          {f.logo_url && <img src={f.logo_url} alt="" className="size-10 rounded-xl bg-white object-contain p-1 shadow-card" />}
          <p className="font-bold" style={{ color }}>{f.empresa}</p>
        </div>
        {listo ? (
          <div className="mt-10 rounded-3xl bg-card p-8 text-center shadow-card">
            <CheckCircle2 className="mx-auto size-14" style={{ color }} />
            <p className="mt-4 text-2xl font-extrabold">¡Gracias, {datos.nombre.trim().split(" ")[0]}!</p>
            <p className="mt-2 text-muted-foreground">{f.gracias}</p>
          </div>
        ) : (
          <>
            <h1 className="mt-6 text-3xl font-extrabold leading-tight">{f.titulo}</h1>
            {f.descripcion && <p className="mt-3 text-muted-foreground">{f.descripcion}</p>}
            <form onSubmit={enviar} className="mt-6 space-y-4" noValidate>
              <Campo etiqueta="Tu nombre">
                <input className={inputCls} autoComplete="name" value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} placeholder="Nombre y apellido" />
              </Campo>
              <Campo etiqueta="Tu WhatsApp">
                <input className={inputCls} type="tel" inputMode="tel" autoComplete="tel" value={datos.contacto} onChange={(e) => setDatos({ ...datos, contacto: e.target.value })} placeholder="300 123 4567" />
              </Campo>
              {f.pide_email && (
                <Campo etiqueta="Tu correo (opcional)">
                  <input className={inputCls} type="email" autoComplete="email" value={datos.email} onChange={(e) => setDatos({ ...datos, email: e.target.value })} placeholder="tu@correo.com" />
                </Campo>
              )}
              {f.pregunta && (
                <Campo etiqueta={f.pregunta}>
                  <textarea className={inputCls + " h-24 py-3"} value={datos.mensaje} onChange={(e) => setDatos({ ...datos, mensaje: e.target.value })} maxLength={300} />
                </Campo>
              )}
              {/* Trampa para robots: invisible para las personas. */}
              <input tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" value={datos.trampa} onChange={(e) => setDatos({ ...datos, trampa: e.target.value })} name="sitio_web" />
              {error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">{error}</p>}
              <button disabled={enviando} style={{ background: color }} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-base font-bold text-white shadow-card transition active:scale-[0.98] disabled:opacity-60">
                {enviando ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />} {f.boton}
              </button>
              <p className="text-center text-xs text-muted-foreground">
                Al enviar autorizas a {f.empresa} a contactarte por WhatsApp o llamada sobre tu solicitud (Ley 1581 de 2012).
              </p>
            </form>
          </>
        )}
        <p className="mt-10 text-center text-xs text-muted-foreground">Con la tecnología de CierreClaro</p>
      </div>
    </div>
  );
}

function Campo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-2 block text-sm font-semibold">{etiqueta}</span>{children}</label>;
}
function Centro({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center bg-background px-6">{children}</div>;
}

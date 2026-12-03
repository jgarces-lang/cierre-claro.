import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Copy, ExternalLink, Eye, EyeOff, FileText, Pause, Pencil, Play, Plus, RefreshCw, Webhook, Zap } from "lucide-react";
import { toast } from "sonner";
import { Shell, Card, inputCls } from "@/components/app-ui";
import { supabase } from "@/lib/supabase";
import { useMiCuenta, estiloMarca } from "@/lib/empresa";
import { useProspectos } from "@/lib/prospects";

export const Route = createFileRoute("/captacion")({
  head: () => ({ meta: [{ title: "Captación — CierreClaro" }, { name: "description", content: "Formularios y conexiones para que los leads lleguen solos." }] }),
  component: () => <Shell roles={["admin"]}><Captacion /></Shell>,
});

type Formulario = { id: string; nombre: string; titulo: string; descripcion: string | null; pregunta: string | null; pide_email: boolean; boton: string; gracias: string; origen: string; activo: boolean; created_at: string };

// Parámetros dinámicos de Meta Ads: Meta los reemplaza por la campaña y el anuncio reales en cada clic.
const PARAMS_META = "utm_source={{site_source_name}}&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}";

const copiar = (t: string, msg = "Copiado") => navigator.clipboard.writeText(t).then(() => toast.success(msg), () => toast.error("No se pudo copiar"));

function Captacion() {
  const cuenta = useMiCuenta();
  const lista = useProspectos();
  const [formularios, setFormularios] = useState<Formulario[] | null>(null);
  const [editando, setEditando] = useState<Formulario | "nuevo" | null>(null);
  const origen = typeof window !== "undefined" ? window.location.origin : "";

  async function cargar() {
    const { data } = await supabase.from("formularios").select("*").order("created_at", { ascending: false });
    setFormularios((data as Formulario[]) ?? []);
  }
  useEffect(() => { cargar(); }, []);

  // Leads por formulario y los últimos que llegaron solos (salen de los prospectos ya cargados: cero consultas extra).
  const solos = useMemo(() => (lista ?? []).filter((p) => p.entrada && p.entrada !== "manual").sort((a, b) => (b.creado ?? "").localeCompare(a.creado ?? "")), [lista]);

  async function alternar(f: Formulario) {
    const { error } = await supabase.from("formularios").update({ activo: !f.activo }).eq("id", f.id);
    if (error) { toast.error("No se pudo cambiar el formulario."); return; }
    toast.success(f.activo ? "Formulario pausado" : "Formulario activo");
    cargar();
  }

  return (
    <>
      <header style={estiloMarca(cuenta?.empresa)} className="bg-hero rounded-b-3xl px-5 pb-6 pt-6 text-primary-foreground lg:mt-6 lg:rounded-3xl lg:px-8">
        <Link to="/" className="inline-flex items-center gap-1 text-sm opacity-80 lg:hidden"><ArrowLeft className="size-4" /> Volver</Link>
        <h1 className="mt-2 text-2xl font-extrabold lg:text-3xl">Captación de leads</h1>
        <p className="mt-1 text-sm opacity-80">Que los clientes lleguen solos a tu CRM: sin digitar, con su campaña y repartidos a tu equipo.</p>
        <div className="mt-5 grid grid-cols-2 gap-3 lg:w-[28rem]">
          <div className="rounded-2xl bg-primary-foreground/10 p-4"><p className="text-3xl font-extrabold">{lista ? solos.length : "–"}</p><p className="text-xs opacity-80">Leads que llegaron solos</p></div>
          <div className="rounded-2xl bg-accent p-4 text-accent-foreground"><p className="text-3xl font-extrabold">{formularios ? formularios.filter((f) => f.activo).length : "–"}</p><p className="text-xs opacity-90">Formularios activos</p></div>
        </div>
      </header>

      <div className="space-y-4 px-5 pt-5 lg:grid lg:grid-cols-5 lg:items-start lg:gap-6 lg:space-y-0 lg:px-0">
        <div className="space-y-4 lg:col-span-3">
          <Card>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2"><FileText className="size-5 text-accent" /><h2 className="font-bold">Tus formularios</h2></div>
              <button onClick={() => setEditando("nuevo")} className="flex items-center gap-1 rounded-xl bg-cta px-3 py-2 text-sm font-bold text-cta-foreground"><Plus className="size-4" /> Nuevo</button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Una página de 3 campos con tu marca. Ponla como destino de tu pauta, en la bio de Instagram o en un QR.</p>
            {editando && <EditorFormulario inicial={editando === "nuevo" ? null : editando} alTerminar={() => { setEditando(null); cargar(); }} />}
            <ul className="mt-4 space-y-3">
              {formularios?.map((f) => {
                const enlace = `${origen}/f/${f.id}`;
                const leads = (lista ?? []).filter((p) => p.formularioId === f.id).length;
                return (
                  <li key={f.id} className="rounded-2xl border border-border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold">{f.nombre} {!f.activo && <span className="ml-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-muted-foreground">pausado</span>}</p>
                        <p className="truncate text-sm text-muted-foreground">{f.titulo}</p>
                        <p className="mt-1 text-xs font-semibold text-primary">{leads} {leads === 1 ? "lead activo" : "leads activos"}</p>
                      </div>
                      <div className="flex gap-1">
                        <a href={enlace} target="_blank" rel="noopener" aria-label="Abrir" className="rounded-lg border border-input p-2"><ExternalLink className="size-4" /></a>
                        <button onClick={() => setEditando(f)} aria-label="Editar" className="rounded-lg border border-input p-2"><Pencil className="size-4" /></button>
                        <button onClick={() => alternar(f)} aria-label={f.activo ? "Pausar" : "Activar"} className="rounded-lg border border-input p-2">{f.activo ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
                      </div>
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <button onClick={() => copiar(enlace, "Enlace copiado")} className="flex items-center justify-center gap-2 rounded-xl border border-input px-3 py-2 text-sm font-semibold"><Copy className="size-4" /> Copiar enlace</button>
                      <button onClick={() => copiar(`${enlace}?${PARAMS_META}`, "Enlace para Meta Ads copiado")} className="flex items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"><Copy className="size-4" /> Enlace para Meta Ads</button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {formularios?.length === 0 && !editando && <p className="mt-4 rounded-xl bg-secondary p-4 text-sm">Aún no tienes formularios. Crea el primero: toma 1 minuto.</p>}
          </Card>

          <Card>
            <h2 className="font-bold">Cómo usarlo con tu pauta de Meta (Facebook e Instagram)</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
              <li>En el Administrador de anuncios crea la campaña con destino <b>Sitio web</b>.</li>
              <li>En <b>URL del sitio web</b> pega el enlace de tu formulario.</li>
              <li>Toca el botón <b>Enlace para Meta Ads</b> y pégalo completo en la URL, o pon solo esta parte en <b>Parámetros de URL</b>:
                <code className="mt-1 block break-all rounded-lg bg-secondary p-2 text-xs">{PARAMS_META}</code></li>
              <li>Listo: cada lead entra con su <b>campaña</b>, su <b>anuncio</b> y si vino de Facebook o Instagram. En <Link to="/reportes" className="font-semibold text-primary underline">Reportes</Link> ves qué campaña vende de verdad.</li>
            </ol>
            <p className="mt-3 text-xs text-muted-foreground">¿Usas los formularios instantáneos de Meta (Lead Ads)? Conéctalos con tu llave de entrada, aquí al lado.</p>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <LlaveEntrada origen={origen} />
          <Card>
            <div className="flex items-center gap-2"><Zap className="size-5 text-accent" /><h2 className="font-bold">Últimos que llegaron solos</h2></div>
            <ul className="mt-3 divide-y divide-border">
              {solos.slice(0, 6).map((p) => (
                <li key={p.id}>
                  <Link to="/prospecto/$id" params={{ id: p.id }} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0"><span className="block truncate font-semibold">{p.nombre}</span><span className="block truncate text-xs text-muted-foreground">{p.origen}{p.campana ? ` · ${p.campana}` : ""}</span></span>
                    <span className="shrink-0 text-xs text-muted-foreground">{p.creado ? new Date(p.creado).toLocaleDateString("es-CO", { day: "numeric", month: "short" }) : ""}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {lista && solos.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Todavía no ha llegado ninguno. Comparte tu formulario y aparecerán aquí.</p>}
            <p className="mt-3 text-xs text-muted-foreground">Se reparten solos entre tus asesores (al que menos leads nuevos tenga). Si el mismo número vuelve a escribir, no se duplica: se suma a su historial.</p>
          </Card>
        </div>
      </div>
    </>
  );
}

function EditorFormulario({ inicial, alTerminar }: { inicial: Formulario | null; alTerminar: () => void }) {
  const [f, setF] = useState({
    nombre: inicial?.nombre ?? "", titulo: inicial?.titulo ?? "¿Quieres más información? Déjanos tus datos",
    descripcion: inicial?.descripcion ?? "", pregunta: inicial?.pregunta ?? "¿Qué te interesa?",
    pide_email: inicial?.pide_email ?? false, boton: inicial?.boton ?? "Quiero que me contacten",
    gracias: inicial?.gracias ?? "¡Listo! Te escribimos muy pronto por WhatsApp.", origen: inicial?.origen ?? "Formulario web",
  });
  const [guardando, setGuardando] = useState(false);
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (f.nombre.trim().length < 2) { toast.error("Ponle un nombre interno, por ejemplo: Pauta diciembre."); return; }
    if (f.titulo.trim().length < 2) { toast.error("Escribe el título que verá el cliente."); return; }
    setGuardando(true);
    const fila = { ...f, descripcion: f.descripcion.trim() || null, pregunta: f.pregunta.trim() || null };
    const { error } = inicial
      ? await supabase.from("formularios").update(fila).eq("id", inicial.id)
      : await supabase.from("formularios").insert(fila);
    setGuardando(false);
    if (error) { toast.error("No se pudo guardar el formulario."); return; }
    toast.success(inicial ? "Formulario actualizado" : "Formulario creado. Copia su enlace y compártelo.");
    alTerminar();
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={guardar} className="mt-4 space-y-3 rounded-2xl bg-secondary p-4">
      <p className="text-sm font-bold">{inicial ? "Editar formulario" : "Nuevo formulario"}</p>
      <input className={inputCls} placeholder="Nombre interno (ej: Pauta diciembre)" value={f.nombre} onChange={set("nombre")} maxLength={60} />
      <input className={inputCls} placeholder="Título que ve el cliente" value={f.titulo} onChange={set("titulo")} maxLength={90} />
      <textarea className={inputCls + " h-20 py-3"} placeholder="Descripción corta (opcional)" value={f.descripcion} onChange={set("descripcion")} maxLength={300} />
      <input className={inputCls} placeholder="Pregunta abierta (opcional)" value={f.pregunta} onChange={set("pregunta")} maxLength={120} />
      <div className="grid gap-3 sm:grid-cols-2">
        <input className={inputCls} placeholder="Texto del botón" value={f.boton} onChange={set("boton")} maxLength={40} />
        <select className={inputCls} value={f.origen} onChange={set("origen")} aria-label="Origen si no trae campaña">
          {["Formulario web", "Facebook", "Instagram", "Google", "TikTok", "WhatsApp", "Otro"].map((o) => <option key={o}>{o}</option>)}
        </select>
      </div>
      <input className={inputCls} placeholder="Mensaje de gracias" value={f.gracias} onChange={set("gracias")} maxLength={200} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.pide_email} onChange={(e) => setF({ ...f, pide_email: e.target.checked })} className="size-4" /> Pedir también el correo</label>
      <div className="flex gap-2">
        <button disabled={guardando} className="h-11 flex-1 rounded-xl bg-cta text-sm font-bold text-cta-foreground disabled:opacity-50">{guardando ? "Guardando…" : "Guardar"}</button>
        <button type="button" onClick={alTerminar} className="h-11 rounded-xl border border-input px-4 text-sm font-semibold">Cancelar</button>
      </div>
    </form>
  );
}

function LlaveEntrada({ origen }: { origen: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [ver, setVer] = useState(false);
  useEffect(() => { supabase.rpc("mi_token_leads").then(({ data }) => setToken((data as string) ?? null)); }, []);
  const url = token ? `${origen}/api/leads/${token}` : "";
  async function renovar() {
    if (!confirm("La llave anterior deja de funcionar de inmediato. ¿Cambiarla?")) return;
    const { data, error } = await supabase.rpc("renovar_token_leads");
    if (error) { toast.error("No se pudo cambiar la llave."); return; }
    setToken(data as string);
    toast.success("Llave nueva. Actualízala en Make o Zapier.");
  }
  return (
    <Card>
      <div className="flex items-center gap-2"><Webhook className="size-5 text-accent" /><h2 className="font-bold">Llave de entrada de leads</h2></div>
      <p className="mt-1 text-xs text-muted-foreground">Para conectar los formularios instantáneos de Meta Lead Ads (o cualquier sistema) por medio de Make o Zapier. Trátala como una contraseña.</p>
      <div className="mt-3 flex items-center gap-2 rounded-xl bg-secondary p-2">
        <code className="min-w-0 flex-1 truncate text-xs">{token ? (ver ? url : `${origen}/api/leads/••••••••••••`) : "Cargando…"}</code>
        <button onClick={() => setVer(!ver)} aria-label={ver ? "Ocultar" : "Ver"} className="rounded-lg p-1.5">{ver ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
        <button onClick={() => url && copiar(url, "Dirección copiada")} aria-label="Copiar" className="rounded-lg p-1.5"><Copy className="size-4" /></button>
      </div>
      <button onClick={renovar} className="mt-2 flex items-center gap-1 text-xs font-semibold text-muted-foreground"><RefreshCw className="size-3.5" /> Cambiar llave</button>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold">Conectar Meta Lead Ads con Make (paso a paso)</summary>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs">
          <li>En make.com crea un escenario con <b>Facebook Lead Ads → Watch New Leads</b> y elige tu página y tu formulario.</li>
          <li>Agrega el módulo <b>HTTP → Make a request</b>: método <b>POST</b>, URL = la dirección de arriba, cuerpo <b>JSON</b>.</li>
          <li>Arma el JSON con los campos del lead: <code>nombre</code>, <code>telefono</code>, <code>email</code>, <code>campana</code> (campaign name), <code>anuncio</code> (ad name) y <code>origen</code> (platform).</li>
          <li>Actívalo. Cada lead nuevo entra en segundos y queda repartido a tu equipo.</li>
        </ol>
        <p className="mt-2 text-xs text-muted-foreground">En Zapier es igual: “Facebook Lead Ads → New Lead” y “Webhooks → POST”.</p>
      </details>
    </Card>
  );
}

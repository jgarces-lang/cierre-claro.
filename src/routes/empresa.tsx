import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Download, Palette, UserPlus, Users, Gauge, Link2, ImageUp, Trash2, Workflow, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Shell, Card, EstadoBadge, estadoClass, inputCls } from "@/components/app-ui";
import { supabase } from "@/lib/supabase";
import { tokenActual } from "@/lib/auth";
import { crearAsesor } from "@/lib/admin";
import { refrescarCuenta, useEquipo, useMiCuenta, type Empresa } from "@/lib/empresa";
import { useProspectos } from "@/lib/prospects";
import { formatCOP } from "@/lib/prospects-core";
import { subirLogo, quitarLogo } from "@/lib/logo";
import { ETAPAS_BASE, etapasDe } from "@/lib/etapas";
import { ESTADOS } from "@/lib/prospects-core";
import { exportarExcel } from "@/lib/exportar";

export const Route = createFileRoute("/empresa")({
  head: () => ({ meta: [{ title: "Mi empresa — CierreClaro" }, { name: "description", content: "Panel del administrador: equipo, marca, parámetros y plan." }] }),
  component: PanelEmpresa,
});

// Panel de la EMPRESA: lo usa el administrador (el dueño que compró CierreClaro).
function PanelEmpresa() {
  return (
    <Shell roles={["admin"]}>
      <Contenido />
    </Shell>
  );
}

function Contenido() {
  const cuenta = useMiCuenta();
  const empresa = cuenta?.empresa;
  const { equipo, recargar } = useEquipo(true);
  if (!empresa || !cuenta?.perfil) return null;
  return (
    <>
      <header className="bg-hero rounded-b-3xl px-5 pb-6 pt-6 text-primary-foreground lg:mt-6 lg:rounded-3xl lg:px-8">
        <Link to="/" aria-label="Volver" className="flex size-11 items-center justify-center rounded-full bg-primary-foreground/10 lg:hidden"><ArrowLeft className="size-5" /></Link>
        <p className="mt-3 text-sm opacity-80 lg:mt-0">Panel del administrador</p>
        <h1 className="text-2xl font-extrabold lg:text-3xl">{empresa.nombre}</h1>
      </header>
      <div className="space-y-4 px-5 pt-5 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0 lg:px-0">
        <div className="space-y-4">
          <PlanYUso empresa={empresa} usuarios={equipo.filter((p) => p.activo).length} />
          <Equipo equipo={equipo} yo={cuenta.perfil.id} recargar={recargar} />
          <AgregarAsesor recargar={recargar} />
        </div>
        <div className="space-y-4">
          <LogoEmpresa empresa={empresa} />
          <MarcaYParametros empresa={empresa} />
          <EtapasEmbudo empresa={empresa} />
          <EnlaceMarca slug={empresa.slug} />
          <Exportar />
        </div>
      </div>
    </>
  );
}

function PlanYUso({ empresa, usuarios }: { empresa: Empresa; usuarios: number }) {
  const [usoIA, setUsoIA] = useState<number | null>(null);
  useEffect(() => {
    const inicio = new Date(); inicio.setDate(1); inicio.setHours(0, 0, 0, 0);
    supabase.from("uso_ia").select("id", { count: "exact", head: true }).gte("created_at", inicio.toISOString())
      .then(({ count }) => setUsoIA(count ?? 0));
  }, []);
  const plan = empresa.planes;
  return (
    <Card>
      <div className="flex items-center gap-2"><Gauge className="size-5 text-accent" /><h2 className="font-bold">Plan y uso</h2></div>
      <p className="mt-2 text-sm">Plan <b>{plan?.nombre ?? empresa.plan}</b> · {plan ? formatCOP(plan.precio) : "–"} al mes · Estado: <b>{empresa.estado === "prueba" ? "en prueba" : empresa.estado}</b></p>
      <div className="mt-3 grid grid-cols-2 gap-3 text-center">
        <div className="rounded-xl bg-secondary p-3"><p className="text-2xl font-extrabold">{usuarios}/{plan?.max_usuarios ?? "–"}</p><p className="text-xs text-muted-foreground">Usuarios activos</p></div>
        <div className="rounded-xl bg-secondary p-3"><p className="text-2xl font-extrabold">{usoIA ?? "–"}/{plan?.cupo_ia_mes ?? "–"}</p><p className="text-xs text-muted-foreground">Consultas de IA este mes</p></div>
      </div>
    </Card>
  );
}

function Equipo({ equipo, yo, recargar }: { equipo: { id: string; nombre: string; email: string; rol: string; activo: boolean }[]; yo: string; recargar: () => void }) {
  const [cambiando, setCambiando] = useState<string | null>(null);
  async function alternar(id: string, activo: boolean) {
    setCambiando(id);
    const { error } = await supabase.rpc("cambiar_estado_usuario", { p_usuario: id, p_activo: !activo });
    setCambiando(null);
    if (error) { toast.error(error.message); return; }
    toast.success(activo ? "Usuario desactivado" : "Usuario activado");
    recargar();
  }
  return (
    <Card>
      <div className="flex items-center gap-2"><Users className="size-5 text-accent" /><h2 className="font-bold">Mi equipo</h2></div>
      <ul className="mt-3 divide-y divide-border">
        {equipo.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{p.nombre} {p.id === yo && <span className="text-xs text-muted-foreground">(tú)</span>}</p>
              <p className="truncate text-xs text-muted-foreground">{p.email} · {p.rol === "admin" ? "Administrador" : "Asesor"}</p>
            </div>
            {p.id !== yo ? (
              <button onClick={() => alternar(p.id, p.activo)} disabled={cambiando === p.id}
                className={"rounded-lg px-3 py-1.5 text-xs font-semibold " + (p.activo ? "border border-input" : "bg-accent text-accent-foreground")}>
                {cambiando === p.id ? "…" : p.activo ? "Desactivar" : "Activar"}
              </button>
            ) : <span className="text-xs font-semibold text-accent">Activo</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function AgregarAsesor({ recargar }: { recargar: () => void }) {
  const [f, setF] = useState({ nombre: "", email: "", password: "" });
  const [enviando, setEnviando] = useState(false);
  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    const token = await tokenActual();
    if (!token) { toast.error("Tu sesión expiró."); setEnviando(false); return; }
    try {
      const r = await crearAsesor({ data: { token, ...f } });
      if (!r.ok) toast.error(r.error ?? "No se pudo crear el usuario.");
      else { toast.success("Asesor agregado. Ya puede entrar con su correo y contraseña."); setF({ nombre: "", email: "", password: "" }); recargar(); }
    } catch { toast.error("No se pudo crear el usuario. Intenta de nuevo."); }
    setEnviando(false);
  }
  return (
    <Card>
      <div className="flex items-center gap-2"><UserPlus className="size-5 text-accent" /><h2 className="font-bold">Agregar asesor</h2></div>
      <p className="mt-1 text-xs text-muted-foreground">El asesor solo ve los prospectos que tiene a cargo. Tú ves los de todo el equipo.</p>
      <form onSubmit={crear} className="mt-3 space-y-3">
        <input className={inputCls} placeholder="Nombre" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
        <input className={inputCls} type="email" placeholder="Correo" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <input className={inputCls} type="text" placeholder="Contraseña temporal (mín. 8)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <button disabled={enviando} className="h-12 w-full rounded-xl bg-cta text-sm font-bold text-cta-foreground disabled:opacity-50">{enviando ? "Creando…" : "Agregar al equipo"}</button>
      </form>
    </Card>
  );
}

function MarcaYParametros({ empresa }: { empresa: Empresa }) {
  const [f, setF] = useState({ nombre: empresa.nombre, dias: String(empresa.dias_alerta), tono: empresa.tono_ia });
  const [guardando, setGuardando] = useState(false);
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const dias = Number(f.dias);
    if (f.nombre.trim().length < 2) { toast.error("Escribe el nombre de la empresa."); return; }
    if (!Number.isInteger(dias) || dias < 1 || dias > 30) { toast.error("Los días de alerta van de 1 a 30."); return; }
    setGuardando(true);
    const { error } = await supabase.rpc("actualizar_empresa", { p_nombre: f.nombre, p_logo_url: empresa.logo_url ?? "", p_color: empresa.color_primario, p_dias_alerta: dias, p_tono_ia: f.tono });
    setGuardando(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Configuración guardada");
    await refrescarCuenta();
  }
  return (
    <Card>
      <div className="flex items-center gap-2"><Palette className="size-5 text-accent" /><h2 className="font-bold">Nombre y parámetros</h2></div>
      <form onSubmit={guardar} className="mt-3 space-y-3">
        <Campo label="Nombre de la empresa (se ve en la app)"><input className={inputCls} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Campo>
        <div>
          <Campo label="Días para marcar atrasado"><input className={inputCls} inputMode="numeric" value={f.dias} onChange={(e) => setF({ ...f, dias: e.target.value.replace(/\D/g, "") })} /></Campo>
        </div>
        <Campo label="La IA le habla al cliente de…">
          <select className={inputCls} value={f.tono} onChange={(e) => setF({ ...f, tono: e.target.value as "tu" | "usted" })}>
            <option value="tu">Tú (cercano)</option><option value="usted">Usted (formal)</option>
          </select>
        </Campo>
        <button disabled={guardando} className="h-12 w-full rounded-xl bg-cta text-sm font-bold text-cta-foreground disabled:opacity-50">{guardando ? "Guardando…" : "Guardar configuración"}</button>
      </form>
    </Card>
  );
}

function LogoEmpresa({ empresa }: { empresa: Empresa }) {
  const [subiendo, setSubiendo] = useState(false);
  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setSubiendo(true);
    try { await subirLogo(empresa, archivo); toast.success("Logo actualizado"); await refrescarCuenta(); }
    catch (err) { toast.error(err instanceof Error ? err.message : "No se pudo subir el logo."); }
    finally { setSubiendo(false); }
  }
  async function quitar() {
    setSubiendo(true);
    try { await quitarLogo(empresa); toast.success("Logo quitado"); await refrescarCuenta(); }
    catch (err) { toast.error(err instanceof Error ? err.message : "No se pudo quitar el logo."); }
    finally { setSubiendo(false); }
  }
  return (
    <Card>
      <div className="flex items-center gap-2"><ImageUp className="size-5 text-accent" /><h2 className="font-bold">Logo de tu empresa</h2></div>
      <p className="mt-1 text-xs text-muted-foreground">Sale junto al nombre de tu empresa en el encabezado, el inicio de sesión de tu equipo y tus formularios. PNG, JPG o WEBP; lo ajustamos solo.</p>
      <div className="mt-3 flex items-center gap-4">
        <div className={"flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border " + (empresa.logo_url ? "bg-white" : "bg-secondary")}>
          {empresa.logo_url
            ? <img src={empresa.logo_url} alt={"Logo de " + empresa.nombre} className="size-full object-contain p-1" />
            : <span className="text-2xl font-extrabold text-primary">{empresa.nombre.slice(0, 1).toUpperCase()}</span>}
        </div>
        <div className="flex flex-1 flex-col gap-2">
          <label className={"flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-cta text-sm font-bold text-cta-foreground " + (subiendo ? "pointer-events-none opacity-50" : "")}>
            <ImageUp className="size-4" /> {subiendo ? "Subiendo…" : empresa.logo_url ? "Cambiar logo" : "Subir logo"}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={elegir} disabled={subiendo} />
          </label>
          {empresa.logo_url && <button onClick={quitar} disabled={subiendo} className="flex h-9 items-center justify-center gap-1 rounded-xl border border-input text-xs font-semibold text-muted-foreground disabled:opacity-50"><Trash2 className="size-3.5" /> Quitar</button>}
        </div>
      </div>
    </Card>
  );
}

function EtapasEmbudo({ empresa }: { empresa: Empresa }) {
  const [et, setEt] = useState(() => etapasDe(empresa));
  const [guardando, setGuardando] = useState(false);
  async function guardar() {
    setGuardando(true);
    const { error } = await supabase.rpc("actualizar_etapas", { p_etapas: et });
    setGuardando(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Etapas guardadas");
    await refrescarCuenta();
  }
  return (
    <Card>
      <div className="flex items-center gap-2"><Workflow className="size-5 text-accent" /><h2 className="font-bold">Nombres de tus etapas</h2></div>
      <p className="mt-1 text-xs text-muted-foreground">Llámalas como las llama tu equipo. Los colores, el orden y los reportes se mantienen.</p>
      <ol className="mt-3 space-y-2">
        {ESTADOS.map((k, i) => (
          <li key={k} className="flex items-center gap-3">
            <span className={"flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold " + estadoClass[k]}>{i + 1}</span>
            <input aria-label={"Nombre de la etapa " + (i + 1)} maxLength={24} className={inputCls + " h-11 flex-1"} value={et[k].nombre} onChange={(e) => setEt({ ...et, [k]: { nombre: e.target.value } })} />
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-muted p-3">
        <span className="text-xs text-muted-foreground">Así se ven:</span>
        {ESTADOS.map((k) => <EstadoBadge key={k} estado={k} nombre={et[k].nombre || "—"} />)}
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => setEt(ETAPAS_BASE)} className="flex h-12 items-center gap-1 rounded-xl border border-input px-4 text-xs font-semibold text-muted-foreground"><RotateCcw className="size-3.5" /> Originales</button>
        <button type="button" onClick={guardar} disabled={guardando} className="h-12 flex-1 rounded-xl bg-cta text-sm font-bold text-cta-foreground disabled:opacity-50">{guardando ? "Guardando…" : "Guardar nombres"}</button>
      </div>
    </Card>
  );
}

function EnlaceMarca({ slug }: { slug: string }) {
  const enlace = typeof window !== "undefined" ? `${window.location.origin}/login?e=${slug}` : `/login?e=${slug}`;
  return (
    <Card>
      <div className="flex items-center gap-2"><Link2 className="size-5 text-accent" /><h2 className="font-bold">Enlace de acceso de tu equipo</h2></div>
      <p className="mt-1 text-xs text-muted-foreground">Tu equipo entra por aquí y ve tu nombre y tu logo desde el inicio de sesión.</p>
      <div className="mt-3 flex gap-2">
        <input readOnly className={inputCls + " text-sm"} value={enlace} />
        <button type="button" onClick={() => navigator.clipboard.writeText(enlace).then(() => toast.success("Enlace copiado"))} className="shrink-0 rounded-xl border border-input px-3 text-sm font-semibold">Copiar</button>
      </div>
    </Card>
  );
}

function Exportar() {
  const cuenta = useMiCuenta();
  const [cargando, setCargando] = useState(false);
  async function descargar() {
    setCargando(true);
    try { await exportarExcel(null, cuenta?.empresa?.nombre ?? "cierreclaro", etapasDe(cuenta?.empresa)); toast.success("Excel descargado"); }
    catch { toast.error("No se pudo generar el Excel."); }
    setCargando(false);
  }
  return (
    <Card>
      <div className="flex items-center gap-2"><Download className="size-5 text-accent" /><h2 className="font-bold">Banco de datos</h2></div>
      <p className="mt-1 text-xs text-muted-foreground">Descarga en Excel todos los prospectos de tu empresa (también los archivados y cerrados), con su campaña, su responsable y todo su historial.</p>
      <button onClick={descargar} disabled={cargando} className="mt-3 h-11 w-full rounded-xl border border-input text-sm font-semibold disabled:opacity-50">{cargando ? "Generando…" : "Descargar banco de datos (Excel)"}</button>
      <Link to="/reportes" className="mt-2 block text-center text-xs font-semibold text-primary underline">Ver el reporte mensual</Link>
    </Card>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-sm font-semibold">{label}</span>{children}</label>;
}

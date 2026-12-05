import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Search, Plus, ChevronRight, LogOut, Sparkles, Loader2, Users, BarChart3, Zap } from "lucide-react";
import { useEtapas } from "@/lib/empresa";
import { Shell, BotonTema, Card, EstadoBadge, inputCls, btnPrimary } from "@/components/app-ui";
import { useProspectos } from "@/lib/prospects";
import { cerrarSesion, tokenActual } from "@/lib/auth";
import { aQuienEscribir } from "@/lib/ia";
import { useMiCuenta, useEquipo, diasAlerta } from "@/lib/empresa";
import { activos, diasDesde, formatCOP, llegoSolo, ordenarPorAtraso, pendientes, ESTADOS, type Estado, type Prospecto } from "@/lib/prospects-core";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "CierreClaro — Tus prospectos al día" },
      { name: "description", content: "Mira qué clientes necesitan seguimiento hoy y no pierdas más ventas por WhatsApp o Instagram." },
      { property: "og:title", content: "CierreClaro — Tus prospectos al día" },
      { property: "og:description", content: "Mira qué clientes necesitan seguimiento hoy y no pierdas más ventas." },
    ],
  }),
  component: Inicio,
});

function diasTexto(d: number) { return d === 0 ? "Hoy" : d === 1 ? "Hace 1 día" : `Hace ${d} días`; }

function Inicio() {
  const lista = useProspectos();
  const cuenta = useMiCuenta();
  const esAdmin = cuenta?.perfil?.rol === "admin";
  const dias = diasAlerta(cuenta);
  const { equipo } = useEquipo(esAdmin);
  const [q, setQ] = useState("");
  const etapas = useEtapas();
  const [filtroEstado, setFiltroEstado] = useState<Estado | "Todos">("Todos");
  const filtrados = useMemo(() => {
    if (!lista) return [];
    const t = q.trim().toLowerCase();
    // Los leads que llegaron solos y nadie ha contactado van primero: son los más calientes.
    const orden = ordenarPorAtraso(lista);
    return [...orden.filter(llegoSolo), ...orden.filter((p) => !llegoSolo(p))]
      .filter((p) => p.nombre.toLowerCase().includes(t))
      .filter((p) => filtroEstado === "Todos" || p.estado === filtroEstado);
  }, [lista, q, filtroEstado]);

  return (
    <Shell>
      <header className="bg-hero rounded-b-3xl px-5 pb-6 pt-8 text-primary-foreground lg:mt-6 lg:rounded-3xl lg:px-8">
        <div className="flex items-center justify-between lg:hidden">
          <div className="flex items-center gap-2">
            {cuenta?.empresa?.logo_url && <img src={cuenta.empresa.logo_url} alt="" className="size-8 rounded-lg bg-white object-contain p-0.5" />}
            <p className="text-sm font-medium opacity-80">{cuenta?.empresa?.nombre ?? "CierreClaro"}</p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Link to="/reportes" aria-label="Reportes" className="flex items-center gap-1 rounded-full bg-primary-foreground/10 px-3 py-1.5 text-xs font-semibold"><BarChart3 className="size-3.5" /> Reporte</Link>
            {esAdmin && <Link to="/captacion" aria-label="Captación" className="flex items-center gap-1 rounded-full bg-primary-foreground/10 px-3 py-1.5 text-xs font-semibold"><Zap className="size-3.5" /></Link>}
            {esAdmin && <Link to="/empresa" aria-label="Mi empresa" className="flex items-center gap-1 rounded-full bg-primary-foreground/10 px-3 py-1.5 text-xs font-semibold"><Users className="size-3.5" /></Link>}
            <BotonTema />
            <button onClick={() => cerrarSesion()} className="flex items-center gap-1 rounded-full bg-primary-foreground/10 px-3 py-1.5 text-xs font-semibold">
              <LogOut className="size-3.5" />
            </button>
          </div>
        </div>
        <div className="lg:flex lg:items-end lg:justify-between lg:gap-8">
          <div>
            <h1 className="mt-1 text-2xl font-extrabold lg:text-3xl">¿A quién le escribes hoy?</h1>
            <p className="mt-1 hidden text-sm opacity-80 lg:block">{esAdmin ? "Estás viendo los prospectos de todo tu equipo." : "Estos son los prospectos que tienes a cargo."}</p>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 lg:mt-0 lg:w-[28rem]">
            <div className="rounded-2xl bg-primary-foreground/10 p-4">
              <p className="text-3xl font-extrabold">{lista ? activos(lista).length : "–"}</p>
              <p className="text-xs opacity-80">Prospectos activos</p>
            </div>
            <div className="rounded-2xl bg-accent p-4 text-accent-foreground">
              <p className="text-3xl font-extrabold">{lista ? pendientes(lista, Date.now(), dias).length : "–"}</p>
              <p className="text-xs opacity-90">Seguimiento pendiente <span className="whitespace-nowrap">({dias}+ días)</span></p>
            </div>
          </div>
        </div>
      </header>
      <div className="px-5 lg:mt-6 lg:grid lg:grid-cols-3 lg:gap-6 lg:px-0">
        <aside className="lg:col-span-1">
          <AsistenteDelDia />
          <label className="relative mt-5 block">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre" aria-label="Buscar por nombre" className={inputCls + " pl-12"} />
          </label>
          <div className="mt-4 flex gap-2 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible">
            {(["Todos", ...ESTADOS] as const).map((e) => (
              <button key={e} type="button" onClick={() => setFiltroEstado(e)}
                className={"h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition " + (filtroEstado === e ? "chip-on" : "border-input bg-card")}>{e === "Todos" ? e : etapas[e].nombre}</button>
            ))}
          </div>
          <div className="mt-5 hidden lg:block">
            <Link to="/nuevo" className={btnPrimary + " whitespace-nowrap px-6"}><Plus className="size-5 shrink-0" /> Nuevo prospecto</Link>
          </div>
        </aside>
        <section className="lg:col-span-2">
          <ul className="mt-5 space-y-3 lg:mt-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
            {filtrados.map((p) => {
              const d = diasDesde(p.ultimoContacto);
              const atrasado = p.estado !== "Cerrado" && d >= dias;
              const responsable = esAdmin ? equipo.find((x) => x.id === p.responsableId)?.nombre : undefined;
              const caliente = llegoSolo(p);
              return (
                <li key={p.id}>
                  <Link to="/prospecto/$id" params={{ id: p.id }} className="block h-full">
                    <Card className="flex h-full items-center gap-3 p-4 transition hover:shadow-md active:scale-[0.99]">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-base font-bold">{p.nombre}</p>
                        {caliente && <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-cta px-2.5 py-0.5 text-xs font-bold text-cta-foreground"><Zap className="size-3" /> Lead nuevo · {p.origen}{p.campana ? ` · ${p.campana}` : ""}</p>}
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <EstadoBadge estado={p.estado} />
                          <span className="text-sm font-semibold text-primary">{formatCOP(p.monto)}</span>
                        </div>
                        <p className={"mt-2 text-xs font-medium " + (atrasado ? "text-warning" : "text-muted-foreground")}>
                          {caliente ? `Llegó ${diasTexto(diasDesde(p.creado ?? p.ultimoContacto)).toLowerCase()} · escríbele ya` : <>{atrasado ? "⚠ " : ""}Último contacto: {diasTexto(d)}</>}
                        </p>
                        {responsable && equipo.length > 1 && <p className="mt-1 text-xs text-muted-foreground">A cargo de: {responsable}</p>}
                      </div>
                      <ChevronRight className="size-5 text-muted-foreground" />
                    </Card>
                  </Link>
                </li>
              );
            })}
          </ul>
          {lista && filtrados.length === 0 && <p className="py-10 text-center text-muted-foreground">No encontramos prospectos con ese filtro.</p>}
          {lista && filtroEstado === "Todos" && !q && filtrados.length <= 6 && <ResumenEmbudo lista={lista} dias={dias} />}
          <div className="mt-6 mb-10 lg:hidden">
            <Link to="/nuevo" className={btnPrimary + " whitespace-nowrap px-6"}><Plus className="size-5 shrink-0" /> Nuevo prospecto</Link>
          </div>
        </section>
      </div>
    </Shell>
  );
}

/** Ocupa el espacio libre del computador con un vistazo del embudo. */
function ResumenEmbudo({ lista, dias }: { lista: Prospecto[]; dias: number }) {
  const etapas = useEtapas();
  const enJuego = lista.filter((p) => p.estado !== "Cerrado").reduce((t, p) => t + Number(p.monto || 0), 0);
  const atrasados = lista.filter((p) => p.estado !== "Cerrado" && diasDesde(p.ultimoContacto) >= dias).length;
  return (
    <Card className="mt-4 hidden p-5 lg:block">
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-bold">Tu embudo hoy</p>
        <p className="text-sm text-muted-foreground">En juego: <b className="text-foreground">{formatCOP(enJuego)}</b></p>
      </div>
      <div className="mt-4 grid grid-cols-4 gap-3">
        {ESTADOS.map((e) => {
          const de = lista.filter((p) => p.estado === e);
          return (
            <div key={e} className="rounded-2xl bg-muted p-3">
              <EstadoBadge estado={e} />
              <p className="mt-2 text-2xl font-extrabold">{de.length}</p>
              <p className="truncate text-xs text-muted-foreground" title={etapas[e].nombre}>{formatCOP(de.reduce((t, p) => t + Number(p.monto || 0), 0))}</p>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        {atrasados === 0 ? `Vas al día 👌 Nadie lleva ${dias} días o más sin respuesta.` : `Tienes ${atrasados} ${atrasados === 1 ? "cliente que lleva" : "clientes que llevan"} ${dias} días o más sin respuesta: empieza por ahí.`}
      </p>
    </Card>
  );
}

/** Función IA con RAG: consulta solo los prospectos atrasados y le pide a Gemini a quién escribir primero. */
function AsistenteDelDia() {
  const [estado, setEstado] = useState<"inicial" | "cargando" | "listo">("inicial");
  const [texto, setTexto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lista, setLista] = useState<{ id: string; nombre: string; dias: number }[]>([]);

  async function preguntar() {
    setEstado("cargando");
    setError(null);
    const token = await tokenActual();
    if (!token) { setError("Tu sesión expiró. Vuelve a entrar."); setEstado("inicial"); return; }
    try {
      const r = await aQuienEscribir({ data: { token } });
      setTexto(r.texto);
      setError(r.error);
      setLista(r.prospectos ?? []);
    } catch {
      setError("No pudimos hablar con la IA. Intenta de nuevo.");
    }
    setEstado("listo");
  }

  return (
    <Card className="mt-5 border-accent/40 p-4">
      <div className="flex items-center gap-2">
        <Sparkles className="size-5 text-accent" />
        <p className="font-bold">Tu plan de seguimiento de hoy</p>
      </div>
      {estado === "inicial" && (
        <>
          <p className="mt-1 text-sm text-muted-foreground">La IA revisa tus prospectos atrasados y te dice a quién escribirle primero.</p>
          <button onClick={preguntar} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-accent bg-accent-soft text-sm font-bold text-primary">
            <Sparkles className="size-4" /> ¿A quién le escribo hoy?
          </button>
        </>
      )}
      {estado === "cargando" && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Revisando tus prospectos…</p>
      )}
      {estado === "listo" && (
        <div className="mt-3 space-y-3">
          {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          {texto && <p className="whitespace-pre-line text-sm leading-relaxed">{texto}</p>}
          {lista.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {elegidos(texto, lista).map((p) => (
                <Link key={p.id} to="/prospecto/$id" params={{ id: p.id }} className="rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-primary">
                  {p.nombre.split(" ")[0]} · {p.dias} días →
                </Link>
              ))}
            </div>
          )}
          <button onClick={preguntar} className="text-xs font-semibold text-accent">Volver a preguntar</button>
        </div>
      )}
    </Card>
  );
}

/** Accesos directos a los prospectos que la IA eligió (en el orden en que los nombró). */
function elegidos(texto: string | null, lista: { id: string; nombre: string; dias: number }[]) {
  if (!texto) return lista.slice(0, 3);
  const t = texto.toLowerCase();
  const nombrados = lista
    .filter((p) => t.includes(p.nombre.toLowerCase()) || t.includes(p.nombre.split(" ")[0]!.toLowerCase()))
    .sort((a, b) => t.indexOf(a.nombre.split(" ")[0]!.toLowerCase()) - t.indexOf(b.nombre.split(" ")[0]!.toLowerCase()));
  return (nombrados.length ? nombrados : lista).slice(0, 3);
}

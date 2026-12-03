import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Loader2, Printer, Snowflake, TrendingDown, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Shell, Card } from "@/components/app-ui";
import { supabase } from "@/lib/supabase";
import { useMiCuenta, estiloMarca } from "@/lib/empresa";
import { formatCOP } from "@/lib/prospects-core";
import { exportarExcel, type Fila, type Reporte } from "@/lib/exportar";

export const Route = createFileRoute("/reportes")({
  head: () => ({ meta: [{ title: "Reporte mensual — CierreClaro" }, { name: "description", content: "Leads, embudo, ventas y campañas del mes." }] }),
  component: () => <Shell roles={["admin", "asesor"]}><Reportes /></Shell>,
});

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const primerDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;

function Reportes() {
  const cuenta = useMiCuenta();
  const esAdmin = cuenta?.perfil?.rol === "admin";
  const [mes, setMes] = useState(() => primerDia(new Date()));
  const [r, setR] = useState<Reporte | null | undefined>(undefined);
  const [exportando, setExportando] = useState(false);
  const esteMes = iso(mes) === iso(primerDia(new Date()));

  useEffect(() => {
    setR(undefined);
    supabase.rpc("reporte_mensual", { p_mes: iso(mes) }).then(({ data, error }) => {
      if (error) { toast.error("No se pudo cargar el reporte."); setR(null); return; }
      setR(data as Reporte);
    });
  }, [mes]);

  const mover = (n: number) => setMes(new Date(mes.getFullYear(), mes.getMonth() + n, 1));
  async function excel() {
    setExportando(true);
    try { await exportarExcel(r ?? null, cuenta?.empresa?.nombre ?? "cierreclaro"); toast.success("Excel descargado"); }
    catch { toast.error("No se pudo generar el Excel."); }
    setExportando(false);
  }

  return (
    <>
      <header style={estiloMarca(cuenta?.empresa)} className="bg-hero rounded-b-3xl px-5 pb-6 pt-6 text-primary-foreground lg:mt-6 lg:rounded-3xl lg:px-8 print:rounded-none">
        <Link to="/" className="inline-flex items-center gap-1 text-sm opacity-80 lg:hidden print:hidden"><ArrowLeft className="size-4" /> Volver</Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm opacity-80">{cuenta?.empresa?.nombre} · {esAdmin ? "todo el equipo" : "tus prospectos"}</p>
            <div className="mt-1 flex items-center gap-2">
              <button onClick={() => mover(-1)} aria-label="Mes anterior" className="rounded-full bg-primary-foreground/10 p-1.5 print:hidden"><ChevronLeft className="size-5" /></button>
              <h1 className="text-2xl font-extrabold capitalize lg:text-3xl">{MESES[mes.getMonth()]} {mes.getFullYear()}</h1>
              <button onClick={() => mover(1)} disabled={esteMes} aria-label="Mes siguiente" className="rounded-full bg-primary-foreground/10 p-1.5 disabled:opacity-30 print:hidden"><ChevronRight className="size-5" /></button>
            </div>
          </div>
          <div className="flex gap-2 print:hidden">
            <button onClick={excel} disabled={exportando || r === undefined} className="flex items-center gap-2 rounded-xl bg-cta px-4 py-2.5 text-sm font-bold text-cta-foreground disabled:opacity-50">
              {exportando ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Excel
            </button>
            <button onClick={() => window.print()} className="flex items-center gap-2 rounded-xl bg-primary-foreground/10 px-4 py-2.5 text-sm font-bold"><Printer className="size-4" /> PDF</button>
          </div>
        </div>
      </header>

      {r === undefined && <div className="flex justify-center py-20"><Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Cargando" /></div>}
      {r === null && <p className="px-5 py-10 text-center text-muted-foreground">No pudimos cargar el reporte. Intenta de nuevo.</p>}
      {r && <Contenido r={r} esAdmin={esAdmin} />}
    </>
  );
}

function Contenido({ r, esAdmin }: { r: Reporte; esAdmin: boolean }) {
  const e = r.embudo;
  const maxDia = Math.max(1, ...r.por_dia.map((d) => d.leads));
  return (
    <div className="space-y-4 px-5 pt-5 lg:px-0">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi titulo="Leads nuevos" valor={String(r.nuevos)} antes={r.nuevos_mes_anterior} ahora={r.nuevos} />
        <Kpi titulo="Ventas cerradas" valor={formatCOP(r.ventas_monto)} detalle={`${r.ventas} ${r.ventas === 1 ? "venta" : "ventas"}`} antes={r.ventas_monto_mes_anterior} ahora={r.ventas_monto} />
        <Kpi titulo="Tasa de cierre" valor={`${pct(e.cerraron, e.llegaron)}%`} detalle="de los leads del mes" />
        <Kpi titulo="Días hasta cerrar" valor={r.dias_promedio_cierre === null ? "–" : String(r.dias_promedio_cierre)} detalle="promedio de las ventas del mes" />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <h2 className="font-bold">Leads que llegaron cada día</h2>
          <div className="mt-4 flex h-32 items-end gap-[3px]" role="img" aria-label={`Leads por día: ${r.nuevos} en total`}>
            {r.por_dia.map((d) => (
              <div key={d.dia} className="group relative flex-1">
                <div className="w-full rounded-t bg-accent/80 transition group-hover:bg-accent" style={{ height: `${(d.leads / maxDia) * 128}px`, minHeight: d.leads ? 4 : 1 }} />
                <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-foreground px-1.5 py-0.5 text-[10px] text-background group-hover:block">{Number(d.dia.slice(8))}: {d.leads}</span>
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-muted-foreground"><span>1</span><span>{r.por_dia.length}</span></div>
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="font-bold">Embudo del mes</h2>
          <p className="text-xs text-muted-foreground">Qué pasó con los {e.llegaron} leads que llegaron</p>
          <div className="mt-4 space-y-3">
            {([["Llegaron", e.llegaron], ["Les escribieron / avanzaron", e.avanzaron], ["Cotizaron", e.cotizaron], ["Cerraron", e.cerraron]] as const).map(([t, n], i) => (
              <div key={t}>
                <div className="flex justify-between text-sm"><span>{t}</span><span className="font-bold">{n} <span className="font-normal text-muted-foreground">· {pct(n, e.llegaron)}%</span></span></div>
                <div className="mt-1 h-3 rounded-full bg-secondary"><div className="h-3 rounded-full" style={{ width: `${Math.max(pct(n, e.llegaron), n ? 3 : 0)}%`, background: ["#12355B", "#2563A8", "#0E9F6E", "#056b49"][i] }} /></div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Tabla titulo="De dónde llegan" etiqueta="Origen" filas={r.por_origen} vacio="Sin leads este mes." />
        <Tabla titulo="Qué campaña vende" etiqueta="Campaña" filas={r.por_campana}
          vacio={<>Aún no hay leads con campaña. Usa el <b>Enlace para Meta Ads</b> de {esAdmin ? <Link to="/captacion" className="font-semibold text-primary underline">Captación</Link> : "Captación"} y aquí verás cuál trae ventas de verdad.</>} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {esAdmin && (
          <Card className="p-0">
            <h2 className="p-5 pb-3 font-bold">Tu equipo este mes</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary text-left text-xs uppercase text-muted-foreground"><tr><th className="px-5 py-2">Asesor</th><th className="px-2 py-2 text-right">Leads</th><th className="px-2 py-2 text-right">Cierres</th><th className="px-2 py-2 text-right">Vendido</th><th className="px-5 py-2 text-right">Atrasados</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {r.por_asesor.map((a) => (
                    <tr key={a.nombre}><td className="px-5 py-2.5 font-semibold">{a.nombre}</td><td className="px-2 text-right">{a.leads}</td><td className="px-2 text-right">{a.cerrados}</td><td className="px-2 text-right">{formatCOP(a.monto)}</td>
                      <td className={"px-5 text-right " + (a.atrasados ? "font-bold text-warning" : "")}>{a.atrasados}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
        <Card className={esAdmin ? "" : "lg:col-span-2"}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2"><Snowflake className="size-5 text-warning" /><h2 className="font-bold">Se están enfriando hoy</h2></div>
            <span className="text-sm font-bold">{r.enfriados_total}</span>
          </div>
          <p className="text-xs text-muted-foreground">Plata en juego en prospectos abiertos: <b>{formatCOP(r.en_juego)}</b></p>
          <ul className="mt-3 divide-y divide-border">
            {r.enfriados.map((p) => (
              <li key={p.id}>
                <Link to="/prospecto/$id" params={{ id: p.id }} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 truncate font-semibold">{p.nombre}</span>
                  <span className="shrink-0 text-xs"><span className="font-semibold text-primary">{formatCOP(p.monto)}</span> · <span className="text-warning">{p.dias} días</span></span>
                </Link>
              </li>
            ))}
          </ul>
          {r.enfriados_total === 0 && <p className="mt-2 text-sm text-muted-foreground">Nadie se está enfriando. ¡Así se trabaja!</p>}
        </Card>
      </div>
      <p className="pb-10 text-center text-xs text-muted-foreground">El embudo, las ventas y los leads se calculan con las fechas reales de cada prospecto. El Excel trae este resumen y todo tu banco de datos.</p>
    </div>
  );
}

function Kpi({ titulo, valor, detalle, antes, ahora }: { titulo: string; valor: string; detalle?: string; antes?: number; ahora?: number }) {
  const cambio = antes !== undefined && ahora !== undefined && antes > 0 ? Math.round(((ahora - antes) / antes) * 100) : null;
  return (
    <Card className="p-4">
      <p className="text-xs font-semibold text-muted-foreground">{titulo}</p>
      <p className="mt-1 text-2xl font-extrabold lg:text-3xl">{valor}</p>
      {detalle && <p className="text-xs text-muted-foreground">{detalle}</p>}
      {cambio !== null && (
        <p className={"mt-1 inline-flex items-center gap-1 text-xs font-semibold " + (cambio >= 0 ? "text-accent" : "text-destructive")}>
          {cambio >= 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />} {cambio >= 0 ? "+" : ""}{cambio}% vs. mes anterior
        </p>
      )}
    </Card>
  );
}

function Tabla({ titulo, etiqueta, filas, vacio }: { titulo: string; etiqueta: string; filas: Fila[]; vacio: React.ReactNode }) {
  return (
    <Card className="p-0">
      <h2 className="p-5 pb-3 font-bold">{titulo}</h2>
      {filas.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">{vacio}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary text-left text-xs uppercase text-muted-foreground"><tr><th className="px-5 py-2">{etiqueta}</th><th className="px-2 py-2 text-right">Leads</th><th className="px-2 py-2 text-right">Cerraron</th><th className="px-5 py-2 text-right">Vendido</th></tr></thead>
            <tbody className="divide-y divide-border">
              {filas.map((f) => (
                <tr key={f.nombre ?? "-"}><td className="max-w-[12rem] truncate px-5 py-2.5 font-semibold">{f.nombre ?? "Sin dato"}</td><td className="px-2 text-right">{f.leads}</td>
                  <td className="px-2 text-right">{f.cerrados} <span className="text-xs text-muted-foreground">({pct(f.cerrados, f.leads)}%)</span></td><td className="px-5 text-right">{formatCOP(f.monto)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

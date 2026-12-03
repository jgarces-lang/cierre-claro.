import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Building2, Plus, LogOut } from "lucide-react";
import { toast } from "sonner";
import { Shell, Card, inputCls } from "@/components/app-ui";
import { supabase } from "@/lib/supabase";
import { cerrarSesion, tokenActual } from "@/lib/auth";
import { crearEmpresa } from "@/lib/admin";
import { formatCOP } from "@/lib/prospects-core";

export const Route = createFileRoute("/super")({
  head: () => ({ meta: [{ title: "Superadmin — CierreClaro" }, { name: "description", content: "Panel del dueño del producto." }] }),
  component: PanelSuper,
});

type FilaEmpresa = { id: string; nombre: string; slug: string; plan: string; estado: string; created_at: string; usuarios: number; prospectos: number; ia_mes: number };
const PRECIOS: Record<string, number> = { basico: 49900, pro: 89900, equipo: 189900 };

// Panel del SUPERADMIN (el dueño de CierreClaro): ve todas las empresas desde arriba,
// las crea, las suspende y cambia su plan. No ve el detalle de los clientes de cada una.
function PanelSuper() {
  return (
    <Shell roles={["superadmin"]}>
      <Contenido />
    </Shell>
  );
}

function Contenido() {
  const [filas, setFilas] = useState<FilaEmpresa[] | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    supabase.rpc("resumen_empresas").then(({ data, error }) => {
      if (error) { toast.error(error.message); setFilas([]); return; }
      setFilas((data as FilaEmpresa[]) ?? []);
    });
  }, [version]);
  const recargar = () => setVersion((v) => v + 1);

  const activas = filas?.filter((f) => f.estado === "activa") ?? [];
  const mrr = activas.reduce((s, f) => s + (PRECIOS[f.plan] ?? 0), 0);

  async function cambiar(id: string, estado: string | null, plan: string | null) {
    const { error } = await supabase.rpc("cambiar_empresa", { p_empresa: id, p_estado: estado, p_plan: plan });
    if (error) { toast.error(error.message); return; }
    toast.success("Empresa actualizada");
    recargar();
  }

  return (
    <>
      <header className="bg-hero rounded-b-3xl px-5 pb-6 pt-8 text-primary-foreground lg:mt-6 lg:rounded-3xl lg:px-8">
        <div className="flex items-center justify-between lg:hidden">
          <p className="text-sm opacity-80">CierreClaro · Superadmin</p>
          <button onClick={() => cerrarSesion()} className="flex items-center gap-1 rounded-full bg-primary-foreground/10 px-3 py-1.5 text-xs font-semibold"><LogOut className="size-3.5" /> Salir</button>
        </div>
        <h1 className="mt-1 text-2xl font-extrabold lg:text-3xl">Mis empresas clientes</h1>
        <div className="mt-5 grid grid-cols-3 gap-3 lg:w-[36rem]">
          <Kpi valor={String(filas?.length ?? "–")} texto="Empresas" />
          <Kpi valor={String(activas.length)} texto="Activas (pagando)" />
          <Kpi valor={formatCOP(mrr)} texto="Ingreso mensual (MRR)" />
        </div>
      </header>
      <div className="space-y-4 px-5 pt-5 lg:space-y-6 lg:px-0">
        <div>
          <Card className="p-0">
            <div className="flex items-center gap-2 p-5 pb-3"><Building2 className="size-5 text-accent" /><h2 className="font-bold">Empresas</h2></div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-secondary text-left text-xs uppercase text-muted-foreground">
                  <tr><th className="px-5 py-2">Empresa</th><th className="px-3 py-2">Plan</th><th className="px-3 py-2">Estado</th><th className="px-3 py-2 text-right">Usuarios</th><th className="px-3 py-2 text-right">Prospectos</th><th className="px-3 py-2 text-right">IA mes</th><th className="px-5 py-2"></th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filas?.map((f) => (
                    <tr key={f.id}>
                      <td className="px-5 py-3"><p className="font-semibold">{f.nombre}</p><p className="text-xs text-muted-foreground">/{f.slug}</p></td>
                      <td className="px-3 py-3">
                        <select value={f.plan} onChange={(e) => cambiar(f.id, null, e.target.value)} className="rounded-lg border border-input bg-card px-2 py-1">
                          <option value="basico">Básico</option><option value="pro">Pro</option><option value="equipo">Equipo</option>
                        </select>
                      </td>
                      <td className="px-3 py-3"><span className={"rounded-full px-2 py-1 text-xs font-semibold " + (f.estado === "activa" ? "bg-accent-soft text-primary" : f.estado === "suspendida" ? "bg-destructive/10 text-destructive" : "bg-warning-soft")}>{f.estado}</span></td>
                      <td className="px-3 py-3 text-right">{f.usuarios}</td>
                      <td className="px-3 py-3 text-right">{f.prospectos}</td>
                      <td className="px-3 py-3 text-right">{f.ia_mes}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-right">
                        {f.estado === "suspendida"
                          ? <button onClick={() => cambiar(f.id, "activa", null)} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-foreground">Reactivar</button>
                          : <div className="flex justify-end gap-2">
                              {f.estado === "prueba" && <button onClick={() => cambiar(f.id, "activa", null)} className="rounded-lg border border-input px-3 py-1.5 text-xs font-semibold">Activar</button>}
                              <button onClick={() => cambiar(f.id, "suspendida", null)} className="rounded-lg border border-destructive/40 px-3 py-1.5 text-xs font-semibold text-destructive">Suspender</button>
                            </div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filas?.length === 0 && <p className="p-5 text-sm text-muted-foreground">Aún no hay empresas.</p>}
          </Card>
        </div>
        <NuevaEmpresa recargar={recargar} />
      </div>
    </>
  );
}

function Kpi({ valor, texto }: { valor: string; texto: string }) {
  return <div className="rounded-2xl bg-primary-foreground/10 p-3"><p className="text-xl font-extrabold lg:text-2xl">{valor}</p><p className="text-xs opacity-80">{texto}</p></div>;
}

function NuevaEmpresa({ recargar }: { recargar: () => void }) {
  const vacio = { nombre: "", slug: "", plan: "pro", adminNombre: "", adminEmail: "", adminPassword: "" };
  const [f, setF] = useState(vacio);
  const [enviando, setEnviando] = useState(false);
  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    const token = await tokenActual();
    if (!token) { toast.error("Tu sesión expiró."); setEnviando(false); return; }
    try {
      const r = await crearEmpresa({ data: { token, ...f } });
      if (!r.ok) toast.error(r.error ?? "No se pudo crear la empresa.");
      else { toast.success("Empresa creada en prueba. Su administrador ya puede entrar."); setF(vacio); recargar(); }
    } catch { toast.error("No se pudo crear la empresa. Intenta de nuevo."); }
    setEnviando(false);
  }
  const slugDe = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return (
    <Card>
      <div className="flex items-center gap-2"><Plus className="size-5 text-accent" /><h2 className="font-bold">Nueva empresa</h2></div>
      <form onSubmit={crear} className="mt-3 space-y-3 lg:grid lg:grid-cols-3 lg:gap-3 lg:space-y-0">
        <input className={inputCls} placeholder="Nombre de la empresa" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value, slug: slugDe(e.target.value) })} />
        <input className={inputCls} placeholder="identificador-de-la-empresa" value={f.slug} onChange={(e) => setF({ ...f, slug: slugDe(e.target.value) })} />
        <select className={inputCls} value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })}>
          <option value="basico">Básico · $49.900</option><option value="pro">Pro · $89.900</option><option value="equipo">Equipo · $189.900</option>
        </select>
        <p className="pt-1 text-xs font-semibold text-muted-foreground lg:col-span-3">Su administrador</p>
        <input className={inputCls} placeholder="Nombre del administrador" value={f.adminNombre} onChange={(e) => setF({ ...f, adminNombre: e.target.value })} />
        <input className={inputCls} type="email" placeholder="Correo del administrador" value={f.adminEmail} onChange={(e) => setF({ ...f, adminEmail: e.target.value })} />
        <input className={inputCls} placeholder="Contraseña temporal (mín. 8)" value={f.adminPassword} onChange={(e) => setF({ ...f, adminPassword: e.target.value })} />
        <button disabled={enviando} className="h-12 w-full lg:col-span-3 rounded-xl bg-cta text-sm font-bold text-cta-foreground disabled:opacity-50">{enviando ? "Creando…" : "Crear empresa"}</button>
      </form>
    </Card>
  );
}

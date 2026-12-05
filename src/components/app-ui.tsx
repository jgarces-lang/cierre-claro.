import { useEffect, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Loader2, LogOut, Moon, Sun } from "lucide-react";
import { ponerTema, useTema } from "@/lib/tema";
import { cerrarSesion, useSesion } from "@/lib/auth";
import { useMiCuenta, type Rol } from "@/lib/empresa";
import type { Estado } from "@/lib/prospects-core";
import { useEtapas } from "@/lib/empresa";
import { cn } from "@/lib/utils";

/** Colores fijos por etapa (paleta de CierreClaro, claros y oscuros). */
export const estadoClass: Record<Estado, string> = {
  Nuevo: "bg-etapa-nuevo text-etapa-nuevo-fg",
  Cotizado: "bg-etapa-cotizado text-etapa-cotizado-fg",
  "En Seguimiento": "bg-etapa-seguimiento text-etapa-seguimiento-fg",
  Cerrado: "bg-etapa-cerrado text-etapa-cerrado-fg",
};
/** Etiqueta de etapa con el nombre que eligió la empresa. */
export function EstadoBadge({ estado, nombre }: { estado: Estado; nombre?: string }) {
  const n = useEtapas()[estado].nombre;
  return <span className={cn("inline-block max-w-full truncate whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold", estadoClass[estado])}>{nombre ?? n}</span>;
}

/** Botón sol/luna para cambiar entre modo claro y oscuro. */
export function BotonTema({ className }: { className?: string }) {
  const tema = useTema();
  const oscuro = tema === "oscuro";
  return (
    <button type="button" onClick={() => ponerTema(oscuro ? "claro" : "oscuro")}
      aria-label={oscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro"} title={oscuro ? "Modo claro" : "Modo oscuro"}
      className={cn("flex size-8 items-center justify-center rounded-full bg-primary-foreground/10 text-primary-foreground transition hover:bg-primary-foreground/20", className)}>
      {oscuro ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}
/** Contenedor de las pantallas privadas: exige sesión, perfil activo y empresa activa. */
export function Shell({ children, roles }: { children: ReactNode; roles?: Rol[] }) {
  const sesion = useSesion();
  const cuenta = useMiCuenta();
  const navigate = useNavigate();
  const rol = cuenta?.perfil?.rol;
  useEffect(() => { if (sesion === null) navigate({ to: "/login" }); }, [sesion, navigate]);
  // El superadmin no tiene empresa: su casa es su panel.
  useEffect(() => { if (rol === "superadmin" && !roles?.includes("superadmin")) navigate({ to: "/super" }); }, [rol, roles, navigate]);

  if (!sesion || cuenta === undefined) return <Pantalla><Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Cargando" /></Pantalla>;
  const { perfil, empresa } = cuenta;
  if (!perfil) return <Aviso titulo="Tu usuario no tiene empresa asignada" texto="Pídele al administrador de tu empresa que te agregue, o escríbenos." />;
  if (!perfil.activo) return <Aviso titulo="Tu usuario está desactivado" texto="Habla con el administrador de tu empresa para volver a entrar." />;
  if (perfil.rol !== "superadmin" && !empresa) return <Aviso titulo="Tu empresa está suspendida" texto="Para reactivarla, ponte al día con el pago o escríbenos por WhatsApp. Tus datos están guardados." />;
  if (roles && !roles.includes(perfil.rol)) return <Aviso titulo="No tienes permiso para ver esta página" texto="Esta sección es solo para administradores." volver />;

  return (
    <div className="min-h-screen bg-background">
      <BarraEscritorio />
      <div className="mx-auto min-h-screen w-full max-w-md bg-background pb-32 lg:max-w-6xl lg:px-6 lg:pb-16">{children}</div>
    </div>
  );
}

/** Barra superior que solo aparece en computador (lg): marca de la empresa, navegación por rol y salir. */
function BarraEscritorio() {
  const cuenta = useMiCuenta();
  const perfil = cuenta?.perfil;
  const empresa = cuenta?.empresa;
  const link = "rounded-lg px-3 py-2 text-sm font-semibold text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground";
  return (
    <nav className="bg-hero hidden text-primary-foreground lg:block print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-6">
        <div className="mr-4 flex items-center gap-2">
          {empresa?.logo_url ? <img src={empresa.logo_url} alt="" className="size-8 rounded-lg bg-white object-contain" /> : null}
          <span className="text-lg font-extrabold">{empresa?.nombre ?? "CierreClaro"}</span>
        </div>
        {perfil?.rol !== "superadmin" && <>
          <Link to="/" className={link} activeOptions={{ exact: true }} activeProps={{ className: "bg-primary-foreground/15 !text-primary-foreground" }}>Prospectos</Link>
          <Link to="/nuevo" className={link} activeProps={{ className: "bg-primary-foreground/15 !text-primary-foreground" }}>Nuevo prospecto</Link>
        </>}
        {perfil?.rol !== "superadmin" && <Link to="/reportes" className={link} activeProps={{ className: "bg-primary-foreground/15 !text-primary-foreground" }}>Reportes</Link>}
        {perfil?.rol === "admin" && <Link to="/captacion" className={link} activeProps={{ className: "bg-primary-foreground/15 !text-primary-foreground" }}>Captación</Link>}
        {perfil?.rol === "admin" && <Link to="/empresa" className={link} activeProps={{ className: "bg-primary-foreground/15 !text-primary-foreground" }}>Mi empresa</Link>}
        {perfil?.rol === "superadmin" && <Link to="/super" className={link}>Panel superadmin</Link>}
        <div className="ml-auto flex items-center gap-3 text-sm">
          <BotonTema />
          <span className="opacity-80">{perfil?.nombre} · {perfil?.rol === "admin" ? "Administrador" : perfil?.rol === "asesor" ? "Asesor" : "Superadmin"}</span>
          <button onClick={() => cerrarSesion()} className="flex items-center gap-1 rounded-full bg-primary-foreground/10 px-3 py-1.5 text-xs font-semibold"><LogOut className="size-3.5" /> Salir</button>
        </div>
      </div>
    </nav>
  );
}

function Pantalla({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-background px-6">{children}</div>;
}
function Aviso({ titulo, texto, volver }: { titulo: string; texto: string; volver?: boolean }) {
  return (
    <Pantalla>
      <div className="text-center">
        <p className="text-xl font-extrabold">{titulo}</p>
        <p className="mt-2 text-sm text-muted-foreground">{texto}</p>
        <div className="mt-6 flex justify-center gap-3">
          {volver && <Link to="/" className="rounded-xl border border-input px-4 py-2 text-sm font-semibold">Volver</Link>}
          <button onClick={() => cerrarSesion()} className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Salir</button>
        </div>
      </div>
    </Pantalla>
  );
}
export function Card({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return <div className={cn("rounded-2xl border border-border bg-card p-5 shadow-card", className)}>{children}</div>;
}
export const inputCls = "h-12 w-full rounded-xl border border-input bg-card px-4 text-base outline-none focus:ring-2 focus:ring-ring";
export const btnPrimary = "flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-cta text-base font-bold text-cta-foreground shadow-card transition active:scale-[0.98] disabled:opacity-50";

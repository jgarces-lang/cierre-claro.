import { ETAPAS_BASE, type Etapas } from "./etapas";
import type { Estado } from "./prospects-core";
import { supabase } from "./supabase";
import { crearXlsx, descargar, type Hoja } from "./xlsx";

// Banco de datos en Excel: todo lo que el usuario puede ver (RLS decide: el admin, su empresa;
// el asesor, lo suyo). Se arma en el navegador solo cuando lo piden, así la app no se pone lenta.

export type Reporte = {
  mes: string; nuevos: number; nuevos_mes_anterior: number; ventas: number; ventas_monto: number;
  ventas_mes_anterior: number; ventas_monto_mes_anterior: number; dias_promedio_cierre: number | null; en_juego: number;
  embudo: { llegaron: number; avanzaron: number; cotizaron: number; cerraron: number };
  por_origen: Fila[]; por_campana: Fila[];
  por_asesor: (Fila & { atrasados: number })[];
  por_dia: { dia: string; leads: number }[];
  enfriados: { id: string; nombre: string; monto: number; estado: string; dias: number }[];
  enfriados_total: number;
};
export type Fila = { nombre: string | null; leads: number; cerrados: number; monto: number };

const fecha = (s: string | null) => (s ? new Date(s) : null);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

export async function exportarExcel(reporte: Reporte | null, nombreEmpresa: string, etapas: Etapas = ETAPAS_BASE) {
  const [{ data: pros, error }, { data: inter }, { data: equipo }] = await Promise.all([
    supabase.from("prospectos").select("id, created_at, nombre, contacto, email, origen, estado, monto, ultimo_contacto, cerrado_at, activo, entrada, campana, anuncio, utm_source, utm_medium, utm_campaign, utm_content, user_id").order("created_at", { ascending: false }),
    supabase.from("interacciones").select("created_at, canal, nota, prospecto_id, user_id").order("created_at", { ascending: false }),
    supabase.from("perfiles").select("id, nombre"),
  ]);
  if (error || !pros) throw new Error("No se pudieron leer los datos.");
  const quien = new Map((equipo ?? []).map((u) => [u.id as string, u.nombre as string]));
  const nombreDe = new Map(pros.map((p) => [p.id as string, p.nombre as string]));

  const hojas: Hoja[] = [];
  if (reporte) {
    const e = reporte.embudo;
    hojas.push({
      nombre: `Resumen ${reporte.mes}`, anchos: [38, 18, 18],
      filas: [
        ["Indicador", "Este mes", "Mes anterior"],
        ["Leads nuevos", reporte.nuevos, reporte.nuevos_mes_anterior],
        ["Ventas cerradas", reporte.ventas, reporte.ventas_mes_anterior],
        ["Ventas cerradas ($)", reporte.ventas_monto, reporte.ventas_monto_mes_anterior],
        ["Días promedio hasta el cierre", reporte.dias_promedio_cierre ?? "", ""],
        ["Plata en juego hoy ($, prospectos abiertos)", reporte.en_juego, ""],
        ["Clientes enfriándose hoy", reporte.enfriados_total, ""],
        [],
        ["Embudo de los leads del mes", "Cantidad", "% de los que llegaron"],
        ["Llegaron", e.llegaron, 100],
        ["Avanzaron de Nuevo", e.avanzaron, pct(e.avanzaron, e.llegaron)],
        ["Cotizaron", e.cotizaron, pct(e.cotizaron, e.llegaron)],
        ["Cerraron", e.cerraron, pct(e.cerraron, e.llegaron)],
      ],
    });
    const tabla = (nombre: string, filas: Fila[], etiqueta: string): Hoja => ({
      nombre, anchos: [32, 12, 12, 14, 18],
      filas: [[etiqueta, "Leads", "Cerrados", "% de cierre", "Vendido ($)"],
        ...filas.map((f) => [f.nombre ?? "Sin dato", f.leads, f.cerrados, pct(f.cerrados, f.leads), f.monto])],
    });
    hojas.push(tabla("Por origen", reporte.por_origen, "Origen"));
    hojas.push(tabla("Por campaña", reporte.por_campana, "Campaña"));
    hojas.push({
      nombre: "Por asesor", anchos: [28, 14, 16, 18, 16],
      filas: [["Asesor", "Leads del mes", "Cierres del mes", "Vendido ($)", "Atrasados hoy"],
        ...reporte.por_asesor.map((a) => [a.nombre ?? "", a.leads, a.cerrados, a.monto, a.atrasados])],
    });
  }
  hojas.push({
    nombre: "Prospectos", anchos: [18, 26, 18, 26, 14, 15, 14, 18, 18, 10, 22, 12, 24, 24, 14, 12, 22, 22],
    filas: [
      ["Creado", "Nombre", "Contacto", "Correo", "Origen", "Estado", "Monto ($)", "Último contacto", "Cerrado el", "Activo", "Responsable", "Entrada", "Campaña", "Anuncio", "utm_source", "utm_medium", "utm_campaign", "utm_content"],
      ...pros.map((p) => [fecha(p.created_at), p.nombre, p.contacto, p.email, p.origen, etapas[p.estado as Estado]?.nombre ?? p.estado, Number(p.monto), fecha(p.ultimo_contacto), fecha(p.cerrado_at),
        p.activo ? "Sí" : "Archivado", quien.get(p.user_id) ?? "", p.entrada, p.campana, p.anuncio, p.utm_source, p.utm_medium, p.utm_campaign, p.utm_content]),
    ],
  });
  hojas.push({
    nombre: "Interacciones", anchos: [18, 26, 14, 70, 22],
    filas: [["Fecha", "Prospecto", "Canal", "Nota", "Registró"],
      ...(inter ?? []).map((i) => [fecha(i.created_at), nombreDe.get(i.prospecto_id) ?? "", i.canal, i.nota, quien.get(i.user_id) ?? ""])],
  });

  const limpio = nombreEmpresa.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  descargar(crearXlsx(hojas), `${limpio || "cierreclaro"}-${reporte ? `reporte-${reporte.mes}` : "banco-de-datos"}.xlsx`);
}

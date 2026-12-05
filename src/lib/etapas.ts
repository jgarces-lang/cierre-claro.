import { ESTADOS, type Estado } from "./prospects-core";
import type { Empresa } from "./empresa";

// Etapas del embudo con el nombre que cada empresa eligió.
// Por dentro siguen siendo las 4 de siempre; los colores son fijos (paleta de CierreClaro).
export type Etapa = { nombre: string };
export type Etapas = Record<Estado, Etapa>;

export const ETAPAS_BASE: Etapas = {
  Nuevo: { nombre: "Nuevo" },
  Cotizado: { nombre: "Cotizado" },
  "En Seguimiento": { nombre: "En Seguimiento" },
  Cerrado: { nombre: "Cerrado" },
};

export function etapasDe(e: Pick<Empresa, "etapas"> | null | undefined): Etapas {
  const propias = (e?.etapas ?? {}) as Partial<Record<Estado, { nombre?: string }>>;
  const r = { ...ETAPAS_BASE };
  for (const k of ESTADOS) { const n = propias[k]?.nombre?.trim(); if (n) r[k] = { nombre: n }; }
  return r;
}

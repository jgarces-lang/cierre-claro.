import { describe, expect, it } from "vitest";
import { origenDesde } from "./captacion";
import { crearXlsx } from "./xlsx";
import { llegoSolo, type Prospecto } from "./prospects-core";

describe("captación", () => {
  it("clasifica el origen según la fuente de Meta y las UTM", () => {
    expect(origenDesde("ig", "Formulario web")).toBe("Instagram");
    expect(origenDesde("fb", "Formulario web")).toBe("Facebook");
    expect(origenDesde("facebook", "Otro")).toBe("Facebook");
    expect(origenDesde("google", "Otro")).toBe("Google");
    expect(origenDesde(undefined, "Formulario web")).toBe("Formulario web");
    expect(origenDesde("{{site_source_name}}", "Formulario web")).toBe("Formulario web");
  });
  it("marca como lead nuevo solo lo que llegó solo y nadie ha contactado", () => {
    const base: Prospecto = { id: "1", nombre: "A", contacto: "300", origen: "Instagram", estado: "Nuevo", monto: 0, ultimoContacto: "", interacciones: [{ id: "i", fecha: "", canal: "Formulario", nota: "Llegó" }], entrada: "formulario" };
    expect(llegoSolo(base)).toBe(true);
    expect(llegoSolo({ ...base, entrada: "manual" })).toBe(false);
    expect(llegoSolo({ ...base, interacciones: [...base.interacciones, { id: "j", fecha: "", canal: "WhatsApp", nota: "Le escribí" }] })).toBe(false);
  });
  it("genera el archivo de Excel (.xlsx)", () => {
    const blob = crearXlsx([{ nombre: "Prospectos", filas: [["Nombre", "Monto"], ["Camila", 450000]] }]);
    expect(blob.type).toContain("spreadsheetml");
    expect(blob.size).toBeGreaterThan(500);
  });
});

import { etapasDe, ETAPAS_BASE } from "./etapas";
describe("etapas por empresa", () => {
  it("usa los nombres propios y completa con los de siempre", () => {
    const e = etapasDe({ etapas: { Cotizado: { nombre: "Propuesta enviada" }, Cerrado: { nombre: "  " } } });
    expect(e.Cotizado.nombre).toBe("Propuesta enviada");
    expect(e.Cerrado.nombre).toBe("Cerrado");
    expect(e.Nuevo).toEqual(ETAPAS_BASE.Nuevo);
    expect(etapasDe(null)).toEqual(ETAPAS_BASE);
  });
});

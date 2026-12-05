import { supabase } from "./supabase";
import type { Empresa } from "./empresa";

// Logo de la empresa en Supabase Storage (bucket público "logos", carpeta = id de la empresa).
// Se achica en el navegador a 512 px y se guarda como WEBP: pesa pocos KB, carga rápido
// y no gasta almacenamiento.
const BUCKET = "logos";
const LADO_MAX = 512;
const TIPOS = ["image/png", "image/jpeg", "image/webp"];

async function achicar(archivo: File): Promise<Blob> {
  const bmp = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * escala), h = Math.round(bmp.height * escala);
  const lienzo = document.createElement("canvas");
  lienzo.width = w; lienzo.height = h;
  lienzo.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/webp", 0.9));
  if (!blob) throw new Error("No se pudo procesar la imagen.");
  return blob;
}

/** Ruta dentro del bucket si el logo actual es nuestro (para borrarlo al cambiarlo). */
function rutaPropia(url: string | null, empresaId: string): string | null {
  const marca = `/storage/v1/object/public/${BUCKET}/`;
  const i = url?.indexOf(marca) ?? -1;
  if (!url || i < 0) return null;
  const ruta = decodeURIComponent(url.slice(i + marca.length).split("?")[0] ?? "");
  return ruta.startsWith(empresaId + "/") ? ruta : null;
}

async function guardarUrl(e: Empresa, url: string) {
  const { error } = await supabase.rpc("actualizar_empresa", {
    p_nombre: e.nombre, p_logo_url: url, p_color: e.color_primario, p_dias_alerta: e.dias_alerta, p_tono_ia: e.tono_ia,
  });
  if (error) throw new Error(error.message);
}

export async function subirLogo(e: Empresa, archivo: File) {
  if (!TIPOS.includes(archivo.type)) throw new Error("Sube una imagen PNG, JPG o WEBP.");
  if (archivo.size > 8 * 1024 * 1024) throw new Error("La imagen pesa más de 8 MB. Usa una más liviana.");
  const blob = await achicar(archivo);
  const ruta = `${e.id}/logo-${Date.now()}.webp`;
  const { error } = await supabase.storage.from(BUCKET).upload(ruta, blob, { contentType: "image/webp", cacheControl: "31536000" });
  if (error) throw new Error("No se pudo subir el logo: " + error.message);
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(ruta);
  const anterior = rutaPropia(e.logo_url, e.id);
  await guardarUrl(e, data.publicUrl);
  if (anterior) await supabase.storage.from(BUCKET).remove([anterior]);
}

export async function quitarLogo(e: Empresa) {
  const anterior = rutaPropia(e.logo_url, e.id);
  await guardarUrl(e, "");
  if (anterior) await supabase.storage.from(BUCKET).remove([anterior]);
}

import { useSyncExternalStore } from "react";

// Modo claro / oscuro. La primera vez sigue lo que tenga el celular o el computador;
// si la persona lo cambia, se recuerda en este dispositivo.
export type Tema = "claro" | "oscuro";
const CLAVE = "cc-tema";
const subs = new Set<() => void>();

/** Script que corre antes de pintar la página, para que no "parpadee" en blanco en modo oscuro. */
export const SCRIPT_TEMA = `(function(){try{var t=localStorage.getItem("${CLAVE}");if(t!=="claro"&&t!=="oscuro"){t=matchMedia("(prefers-color-scheme: dark)").matches?"oscuro":"claro"}if(t==="oscuro")document.documentElement.classList.add("dark")}catch(e){}})();`;

function leer(): Tema {
  if (typeof document === "undefined") return "claro";
  return document.documentElement.classList.contains("dark") ? "oscuro" : "claro";
}

export function ponerTema(t: Tema) {
  const html = document.documentElement;
  html.classList.add("cambiando-tema");
  html.classList.toggle("dark", t === "oscuro");
  try { localStorage.setItem(CLAVE, t); } catch { /* modo privado: solo dura la sesión */ }
  setTimeout(() => html.classList.remove("cambiando-tema"), 300);
  subs.forEach((f) => f());
}

export function useTema(): Tema {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, leer, () => "claro");
}

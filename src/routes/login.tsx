import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, LogIn } from "lucide-react";
import { inputCls, btnPrimary } from "@/components/app-ui";
import { iniciarSesion, useSesion } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

type Marca = { nombre: string; logo_url: string | null; color_primario: string };

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Iniciar sesión — CierreClaro" },
      { name: "description", content: "Entra a CierreClaro para ver a quién le tienes que escribir hoy." },
    ],
  }),
  // ?e=slug-de-la-empresa → la pantalla de entrada sale con la marca de esa empresa (línea blanca).
  validateSearch: (s: Record<string, unknown>): { e?: string } => (typeof s["e"] === "string" ? { e: s["e"] } : {}),
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const sesion = useSesion();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const { e: slug } = Route.useSearch();
  const [marca, setMarca] = useState<Marca | null>(null);
  useEffect(() => {
    if (!slug) return;
    supabase.rpc("marca_por_slug", { p_slug: slug }).then(({ data }) => {
      const fila = Array.isArray(data) ? data[0] : data;
      if (fila) setMarca(fila as Marca);
    });
  }, [slug]);
  const estiloHero = marca && marca.color_primario !== "#12355B" ? { background: `linear-gradient(135deg, ${marca.color_primario}, #0b1f36)` } : undefined;

  // Si ya hay sesión, directo al inicio.
  useEffect(() => { if (sesion) navigate({ to: "/" }); }, [sesion, navigate]);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) { setError("Escribe tu correo y tu contraseña."); return; }
    setEnviando(true);
    setError(null);
    const fallo = await iniciarSesion(email, password);
    setEnviando(false);
    if (fallo) setError(fallo);
    else navigate({ to: "/" });
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-background lg:max-w-none lg:flex-row">
      <header style={estiloHero} className="bg-hero rounded-b-3xl px-6 pb-10 pt-14 text-primary-foreground lg:flex lg:w-1/2 lg:flex-col lg:justify-center lg:rounded-none lg:px-16">
        <div className="flex items-center gap-3">
          {marca?.logo_url && <img src={marca.logo_url} alt="" className="size-10 rounded-xl bg-white object-contain p-1" />}
          <p className="text-sm font-medium opacity-80">{marca ? marca.nombre : "CierreClaro"}</p>
        </div>
        <h1 className="mt-2 text-3xl font-extrabold leading-tight lg:max-w-lg lg:text-5xl">Que ningún cliente se te enfríe.</h1>
        <p className="mt-3 text-sm opacity-80 lg:text-base">Entra para ver a quién le tienes que escribir hoy.</p>
        {marca && <p className="mt-6 text-xs opacity-60">Con la tecnología de CierreClaro</p>}
      </header>
      <form onSubmit={entrar} className="space-y-4 px-6 pt-8 lg:flex lg:w-1/2 lg:flex-col lg:justify-center lg:px-24 lg:pt-0">
        <div className="lg:mx-auto lg:w-full lg:max-w-sm lg:space-y-4">
        <h2 className="hidden text-2xl font-extrabold lg:block">Iniciar sesión</h2>
        <label className="block">
          <span className="mb-2 block text-sm font-semibold">Correo</span>
          <input className={inputCls} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" />
        </label>
        <label className="mt-4 block lg:mt-0">
          <span className="mb-2 block text-sm font-semibold">Contraseña</span>
          <input className={inputCls} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
        </label>
        {error && <p role="alert" className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive lg:mt-0">{error}</p>}
        <button className={btnPrimary + " mt-4 lg:mt-0"} disabled={enviando}>
          {enviando ? <Loader2 className="size-5 animate-spin" /> : <LogIn className="size-5" />} Entrar
        </button>
        <p className="pt-4 text-center text-xs text-muted-foreground">Tu cuenta se crea al contratar CierreClaro. ¿Aún no tienes una? Escríbenos.</p>
        </div>
      </form>
    </div>
  );
}

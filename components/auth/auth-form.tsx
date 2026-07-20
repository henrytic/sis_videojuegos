"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

import { createClient } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/auth/errors";

type AuthFormProps = {
  mode: "login" | "register" | "recover";
  nextPath?: string;
};

export function AuthForm({ mode, nextPath }: AuthFormProps) {
  const router = useRouter();
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [canResend, setCanResend] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage(null);

    const origin = window.location.origin;

    try {
      if (mode === "login") {
        const response=await fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password,next:nextPath})});
        const result=await response.json() as {error?:string;next?:string};
        if(!response.ok){setCanResend(result.error==="email_not_confirmed");setMessage(authErrorMessage(result.error));return;}
        router.push(result.next??"/recomendaciones");
        router.refresh();
        return;
      }

      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${origin}/auth/callback?next=/onboarding`,
            data: {
              display_name: displayName,
              country_code: "PE",
              language_code: "es",
              currency_code: "PEN",
              birth_date: birthDate || null,
              terms_accepted: termsAccepted,
            },
          },
        });
        if (error) throw error;
        if (data.session) { router.push("/onboarding"); router.refresh(); return; }
        setMessage("Cuenta creada. Si Supabase pide confirmacion, revisa tu correo; si no, continua iniciando sesion.");
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${origin}/auth/callback?next=/actualizar-password`,
      });
      if (error) throw error;
      setMessage("Te enviamos un enlace para recuperar tu contrasena.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Ocurrio un error inesperado.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {mode === "register" ? (
        <><label className="grid gap-2 text-sm font-medium text-slate-700">
          Nombre visible
          <input
            required
            minLength={2}
            maxLength={60}
            autoComplete="name"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-cyan-600"
            placeholder="Tu nombre gamer"
          />
        </label><label className="grid gap-2 text-sm font-medium text-slate-700">Fecha de nacimiento (opcional)<input type="date" value={birthDate} max={new Date().toISOString().slice(0,10)} onChange={e=>setBirthDate(e.target.value)} className="rounded-md border border-slate-300 px-3 py-2"/></label></>
      ) : null}
      <label className="grid gap-2 text-sm font-medium text-slate-700">
        Correo
        <input
          required
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-cyan-600"
          placeholder="jugador@correo.com"
        />
      </label>
      {mode !== "recover" ? (
        <label className="grid gap-2 text-sm font-medium text-slate-700">
          Contrasena
          <input
            required
            type="password"
          minLength={8}
          maxLength={128}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-cyan-600"
          placeholder="Mínimo 8 caracteres"
          />
        </label>
      ) : null}
      {mode === "register" ? <label className="flex gap-2 text-sm text-slate-700"><input required type="checkbox" checked={termsAccepted} onChange={e=>setTermsAccepted(e.target.checked)}/> Acepto los términos y la política de privacidad de esta demostración académica.</label> : null}
      <button
        disabled={loading}
        className="rounded-md bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60"
      >
        {loading ? "Procesando..." : mode === "login" ? "Entrar" : mode === "register" ? "Crear cuenta" : "Enviar enlace"}
      </button>
      {message ? <div className="rounded-md bg-slate-100 p-3 text-sm text-slate-700"><p>{message}</p>{canResend?<button type="button" onClick={async()=>{setLoading(true);const response=await fetch("/api/auth/resend-confirmation",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email})});const result=await response.json();setMessage(result.message);setCanResend(false);setLoading(false);}} className="mt-2 font-semibold text-cyan-700 hover:underline">Reenviar confirmación</button>:null}</div> : null}
    </form>
  );
}

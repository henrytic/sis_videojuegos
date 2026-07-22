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
  const [registrationComplete, setRegistrationComplete] = useState(false);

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
        const response = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password, displayName, birthDate, termsAccepted }),
        });
        const result = await response.json() as { error?: string };
        if (!response.ok) { setMessage(registrationErrorMessage(result.error)); return; }
        setRegistrationComplete(true);
        window.setTimeout(() => router.push("/login?registered=1"), 5000);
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
    <>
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
      {message ? <div className="rounded-md bg-slate-100 p-3 text-sm text-slate-700"><p>{message}</p>{canResend?<button type="button" onClick={async()=>{setLoading(true);const response=await fetch("/api/auth/resend-confirmation",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email})});const result=await response.json() as {message?:string};setMessage(result.message??"No se pudo reenviar la confirmación.");setCanResend(false);setLoading(false);}} className="mt-2 font-semibold text-cyan-700 hover:underline">Reenviar confirmación</button>:null}</div> : null}
    </form>
    {registrationComplete ? (
      <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="registration-title">
        <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
          <h2 id="registration-title" className="text-xl font-semibold text-slate-950">Cuenta creada</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">Revisa tu correo y abre el enlace de confirmación antes de iniciar sesión. También verifica la carpeta de spam.</p>
          <button type="button" autoFocus onClick={() => router.push("/login?registered=1")} className="mt-5 w-full rounded-md bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800">
            Ir a iniciar sesión
          </button>
          <p className="mt-3 text-center text-xs text-slate-500">Serás redirigido automáticamente.</p>
        </div>
      </div>
    ) : null}
    </>
  );
}

function registrationErrorMessage(code?: string) {
  switch (code) {
    case "email_in_use": return "Este correo ya está registrado. Inicia sesión o recupera tu contraseña.";
    case "invalid_email": return "Escribe un correo válido.";
    case "invalid_password": return "La contraseña debe tener entre 8 y 128 caracteres.";
    case "invalid_display_name": return "El nombre debe tener entre 2 y 60 caracteres.";
    case "invalid_birth_date": return "La fecha de nacimiento no es válida.";
    case "terms_required": return "Debes aceptar los términos y la política de privacidad.";
    case "confirmation_email_unavailable": return "No se pudo enviar la confirmación. El administrador debe configurar el servidor SMTP de Supabase.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit": return "Se alcanzó el límite temporal de correos. Espera unos minutos e inténtalo otra vez.";
    case "registration_unavailable": return "El registro no está disponible por el momento. Inténtalo nuevamente.";
    default: return "No se pudo crear la cuenta. Verifica tus datos e inténtalo nuevamente.";
  }
}

import Link from "next/link";

import { AuthForm } from "@/components/auth/auth-form";

export default function RegisterPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Crear cuenta</h1>
      <p className="mt-2 text-sm text-slate-600">Con una cuenta podemos aprender preferencias y evitar cold start.</p>
      <div className="mt-6">
        <AuthForm mode="register" />
      </div>
      <p className="mt-5 text-sm text-slate-600">
        Ya tienes cuenta? <Link className="font-semibold text-cyan-700" href="/login">Inicia sesion</Link>
      </p>
    </>
  );
}

import { AuthForm } from "@/components/auth/auth-form";

export default function RecoverPasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Recuperar contrasena</h1>
      <p className="mt-2 text-sm text-slate-600">Te enviaremos un enlace de recuperacion al correo registrado.</p>
      <div className="mt-6">
        <AuthForm mode="recover" />
      </div>
    </>
  );
}

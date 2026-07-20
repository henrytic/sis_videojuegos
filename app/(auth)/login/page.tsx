import Link from "next/link";

import { AuthForm } from "@/components/auth/auth-form";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export default async function LoginPage({searchParams}:{searchParams:Promise<{next?:string;error?:string}>}) {
  const params=await searchParams;
  const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();if(user)redirect("/recomendaciones");
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Entrar</h1>
      <p className="mt-2 text-sm text-slate-600">Continua hacia tus recomendaciones y biblioteca.</p>
      <div className="mt-6">
        <AuthForm mode="login" nextPath={params.next} />
      </div>
      {params.error ? <p className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">La sesión no está disponible. Inicia sesión nuevamente.</p> : null}
      <p className="mt-5 text-sm text-slate-600">
        Sin cuenta? <Link className="font-semibold text-cyan-700" href="/registro">Registrate</Link>
      </p>
    </>
  );
}

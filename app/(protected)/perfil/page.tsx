import { SignOutButton } from "@/components/auth/sign-out-button";
import Link from "next/link";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export default async function ProfilePage() {
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);
  const { data } = await supabase.from("profiles").select("display_name,username").eq("id", user!.id).single();
  const profile = data as unknown as { display_name: string | null; username: string | null } | null;

  return (
    <section className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Perfil</h1>
      <div className="mt-6 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <dl className="grid gap-4 text-sm">
          <div>
            <dt className="font-semibold text-slate-700">Nombre</dt>
            <dd className="mt-1 text-slate-600">{profile?.display_name ?? "Jugador"}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Correo</dt>
            <dd className="mt-1 text-slate-600">{user?.email}</dd>
          </div>
        </dl>
        <div className="mt-6">
          <div className="mb-5 grid gap-3 sm:grid-cols-3"><Link href="/onboarding" className="rounded-lg border p-3 text-center text-sm font-semibold hover:bg-slate-50">Editar preferencias</Link><Link href="/pedidos" className="rounded-lg border p-3 text-center text-sm font-semibold hover:bg-slate-50">Mis pedidos</Link><Link href="/biblioteca" className="rounded-lg border p-3 text-center text-sm font-semibold hover:bg-slate-50">Biblioteca</Link></div>
          <SignOutButton />
        </div>
      </div>
    </section>
  );
}

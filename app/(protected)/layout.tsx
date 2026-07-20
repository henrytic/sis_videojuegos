import { redirect } from "next/navigation";

import { MainNav } from "@/components/layout/main-nav";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);

  if (!user) redirect("/login");

  return (
    <main className="min-h-screen bg-slate-50">
      <MainNav userName={String(user.user_metadata?.display_name || "Mi cuenta")} />
      {children}
    </main>
  );
}

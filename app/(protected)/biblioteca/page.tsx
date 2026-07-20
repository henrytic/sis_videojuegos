import { GameCard } from "@/components/games/game-card";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import type { GameSummary } from "@/types/database.types";

type LibraryRow = {
  games: GameSummary | GameSummary[] | null;
  metadata?: { simulated_license?: string } | null;
};

export default async function LibraryPage() {
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);
  const { data } = await supabase
    .from("entitlements")
    .select("game_id,metadata,games(id,slug,default_title,short_description,cover_path,average_rating)")
    .eq("user_id", user!.id)
    .eq("status", "active");

  const rows = (data ?? []) as unknown as LibraryRow[];

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Biblioteca</h1>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {rows.flatMap((row) => { const games=(Array.isArray(row.games)?row.games:[row.games]).filter(Boolean) as GameSummary[]; return games.map((game) => <div key={game.id}><GameCard slug={game.slug} title={game.default_title} description={game.short_description} coverPath={game.cover_path} rating={game.average_rating}/>{row.metadata?.simulated_license ? <p className="mt-2 break-all rounded-md bg-slate-100 p-2 text-xs font-mono">{row.metadata.simulated_license}</p> : null}</div>); })}
      </div>
      {rows.length === 0 ? <p className="mt-6 rounded-lg border border-slate-200 bg-white p-8 text-slate-600">Tu biblioteca está vacía por ahora.</p> : null}
    </section>
  );
}

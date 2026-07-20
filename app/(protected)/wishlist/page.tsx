import { GameCard } from "@/components/games/game-card";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import type { GameSummary } from "@/types/database.types";

type WishlistRow = {
  games: GameSummary | GameSummary[] | null;
};

export default async function WishlistPage() {
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);
  const { data } = await supabase
    .from("wishlist_items")
    .select("game_id,games(id,slug,default_title,short_description,cover_path,average_rating)")
    .eq("user_id", user!.id);

  const games = ((data ?? []) as unknown as WishlistRow[]).map((item) => item.games).filter(Boolean).flat() as GameSummary[];

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Wishlist</h1>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {games.map((game) => (
          <GameCard
            key={game.id}
            slug={game.slug}
            title={game.default_title}
            description={game.short_description}
            coverPath={game.cover_path}
            rating={game.average_rating}
          />
        ))}
      </div>
      {games.length === 0 ? <p className="mt-6 rounded-lg border border-slate-200 bg-white p-8 text-slate-600">Aun no agregaste juegos.</p> : null}
    </section>
  );
}

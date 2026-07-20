import { Search } from "lucide-react";

import { GameCard } from "@/components/games/game-card";
import { MainNav } from "@/components/layout/main-nav";
import { searchGames } from "@/lib/catalog/queries";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

type Props = {
  searchParams: Promise<{ q?: string; page?: string; free?: string; sort?: string }>;
};

export default async function CatalogPage({ searchParams }: Props) {
  const params = await searchParams;
  const query = params.q ?? "";
  const page=Math.max(1,Number(params.page??1));const freeOnly=params.free==="1";const sort=params.sort==="new"?"new":"popular";
  const [games, supabase] = await Promise.all([searchGames(query,24,(page-1)*24,freeOnly,sort), createClient()]);
  const user = await getCurrentUser(supabase);

  return (
    <main className="min-h-screen bg-slate-50">
      <MainNav userName={user ? String(user.user_metadata?.display_name || "Mi cuenta") : null} />
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Catalogo</h1>
            <p className="mt-1 text-sm text-slate-600">Busca juegos publicados y alimenta el recomendador con tus interacciones.</p>
          </div>
          <form className="flex w-full max-w-md items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2">
            <Search size={18} className="text-slate-500" />
            <input
              name="q"
              defaultValue={query}
              placeholder="Buscar por titulo"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </form>
        </div>
        <form className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm"><input type="hidden" name="q" value={query}/><label className="flex items-center gap-2"><input type="checkbox" name="free" value="1" defaultChecked={freeOnly}/> Solo gratuitos</label><label>Orden <select name="sort" defaultValue={sort} className="ml-2 rounded-md border px-2 py-1"><option value="popular">Popularidad</option><option value="new">Más recientes</option></select></label><button className="rounded-md bg-slate-950 px-3 py-1.5 font-semibold text-white">Aplicar filtros</button></form>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {games.map((game) => (
            <GameCard
              key={game.id}
              slug={game.slug}
              title={game.default_title}
              description={game.short_description}
              coverPath={game.cover_path}
              rating={game.average_rating}
              priceMinor={game.price_minor}
              compareAtPriceMinor={game.compare_at_price_minor}
            />
          ))}
        </div>
        {games.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-white p-8 text-center text-slate-600">No encontramos juegos publicados para esa busqueda.</p>
        ) : null}
        <div className="mt-8 flex justify-between"><a aria-disabled={page===1} href={`/catalogo?q=${encodeURIComponent(query)}&sort=${sort}&free=${freeOnly?1:0}&page=${Math.max(1,page-1)}`} className="rounded-md border bg-white px-4 py-2 text-sm font-semibold aria-disabled:pointer-events-none aria-disabled:opacity-40">Anterior</a><span className="py-2 text-sm text-slate-500">Página {page}</span><a href={`/catalogo?q=${encodeURIComponent(query)}&sort=${sort}&free=${freeOnly?1:0}&page=${page+1}`} className="rounded-md border bg-white px-4 py-2 text-sm font-semibold">Siguiente</a></div>
      </section>
    </main>
  );
}

import { Search, Filter, Gamepad2 } from "lucide-react";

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
  const page = Math.max(1, Number(params.page ?? 1));
  const freeOnly = params.free === "1";
  const sort = params.sort === "new" ? "new" : "popular";
  const [games, supabase] = await Promise.all([
    searchGames(query, 24, (page - 1) * 24, freeOnly, sort),
    createClient(),
  ]);
  const user = await getCurrentUser(supabase);

  return (
    <main className="min-h-screen bg-[#080c14] text-slate-100 font-sans pb-16">
      <MainNav userName={user ? String(user.user_metadata?.display_name || "Mi cuenta") : null} />

      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {/* Header Title & Search Input */}
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-cyan-400">
              <Gamepad2 className="size-5" />
              <span className="text-xs font-bold uppercase tracking-wider">Catálogo Digital</span>
            </div>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Explorar Videojuegos
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Filtra por título, precio u ordenamiento. Cada interacción refina tu recomendación.
            </p>
          </div>

          <form className="flex w-full max-w-md items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5 shadow-lg backdrop-blur-md">
            <Search className="size-4 text-slate-400" />
            <input
              name="q"
              defaultValue={query}
              placeholder="Buscar juegos por título..."
              className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder-slate-500 outline-none"
            />
            {freeOnly ? <input type="hidden" name="free" value="1" /> : null}
            {sort !== "popular" ? <input type="hidden" name="sort" value={sort} /> : null}
          </form>
        </div>

        {/* Filter Controls Bar */}
        <form className="mb-6 flex flex-wrap items-center gap-4 rounded-xl border border-slate-800/80 bg-slate-900/60 p-4 text-xs">
          <input type="hidden" name="q" value={query} />
          <div className="flex items-center gap-2 text-slate-300 font-semibold">
            <Filter className="size-3.5 text-cyan-400" />
            <span>Filtros:</span>
          </div>
          <label className="flex items-center gap-2 text-slate-300 cursor-pointer hover:text-white">
            <input
              type="checkbox"
              name="free"
              value="1"
              defaultChecked={freeOnly}
              className="rounded border-slate-700 bg-slate-800 text-cyan-500 focus:ring-cyan-500"
            />
            Solo juegos gratuitos
          </label>
          <label className="flex items-center gap-2 text-slate-300">
            <span>Ordenar por:</span>
            <select
              name="sort"
              defaultValue={sort}
              className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 outline-none focus:border-cyan-500"
            >
              <option value="popular">Popularidad en tienda</option>
              <option value="new">Más recientes</option>
            </select>
          </label>
          <button className="ml-auto rounded-lg bg-cyan-500 px-4 py-1.5 font-bold text-slate-950 hover:bg-cyan-400 transition-colors shadow-sm shadow-cyan-500/20">
            Aplicar filtros
          </button>
        </form>

        {/* Games Grid */}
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

        {/* Empty Search Result */}
        {games.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-12 text-center text-sm text-slate-400">
            No encontramos juegos que coincidan con la búsqueda solicitada.
          </div>
        ) : null}

        {/* Pagination Bar */}
        <div className="mt-8 flex items-center justify-between border-t border-slate-800/60 pt-4">
          <a
            aria-disabled={page === 1}
            href={`/catalogo?q=${encodeURIComponent(query)}&sort=${sort}&free=${freeOnly ? 1 : 0}&page=${Math.max(1, page - 1)}`}
            className="rounded-lg border border-slate-800 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 hover:border-slate-700 hover:text-white aria-disabled:pointer-events-none aria-disabled:opacity-40"
          >
            Anterior
          </a>
          <span className="text-xs font-medium text-slate-400">Página {page}</span>
          <a
            href={`/catalogo?q=${encodeURIComponent(query)}&sort=${sort}&free=${freeOnly ? 1 : 0}&page=${page + 1}`}
            className="rounded-lg border border-slate-800 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 hover:border-slate-700 hover:text-white"
          >
            Siguiente
          </a>
        </div>
      </section>
    </main>
  );
}


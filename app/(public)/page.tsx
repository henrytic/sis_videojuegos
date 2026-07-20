import Link from "next/link";
import { ArrowRight, Search, ShieldCheck, Sparkles } from "lucide-react";

import { GameCard } from "@/components/games/game-card";
import { MainNav } from "@/components/layout/main-nav";
import { RecommendationStrip } from "@/components/recommendations/recommendation-strip";
import { getPublishedGames } from "@/lib/catalog/queries";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export default async function HomePage() {
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);
  const games = await getPublishedGames(8);

  return (
    <main className="min-h-screen bg-slate-50">
      <MainNav userName={user ? String(user.user_metadata?.display_name || "Mi cuenta") : null} />
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:py-16">
          <div className="flex flex-col justify-center">
            <p className="mb-3 inline-flex w-fit items-center gap-2 rounded-md bg-cyan-50 px-3 py-1 text-sm font-semibold text-cyan-800">
              <Sparkles size={16} />
              Recomendaciones explicables desde el primer inicio
            </p>
            <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
              HENRYTIC STORE GAME
            </h1>
            <p className="mt-4 max-w-2xl text-lg leading-8 text-slate-600">
              Descubre tu próximo juego con preferencias declaradas, similitud de contenido,
              señales colaborativas y popularidad en una experiencia académica completa.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/catalogo" className="inline-flex items-center gap-2 rounded-md bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800">
                <Search size={17} />
                Explorar catalogo
              </Link>
              <Link href={user ? "/onboarding" : "/registro"} className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
                Afinar recomendaciones
                <ArrowRight size={17} />
              </Link>
            </div>
            <p className="mt-5 inline-flex items-center gap-2 text-xs text-slate-500"><ShieldCheck size={15}/> Pagos y licencias totalmente simulados para fines académicos.</p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {games.slice(0, 4).map((game) => (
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
        </div>
      </section>
      <RecommendationStrip title={user ? "Elegidos para ti" : "Tendencias de la tienda"} />
      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6"><h2 className="mb-5 text-2xl font-semibold">Populares y nuevos</h2><div className="game-row">{games.slice(4).map(game=><GameCard key={game.id} slug={game.slug} title={game.default_title} description={game.short_description} coverPath={game.cover_path} rating={game.average_rating} priceMinor={game.price_minor} compareAtPriceMinor={game.compare_at_price_minor}/>)}</div></section>
    </main>
  );
}

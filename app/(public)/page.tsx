import Link from "next/link";
import { ArrowRight, Search, ShieldCheck, Sparkles, Flame, SlidersHorizontal, Gamepad2, Zap, Trophy } from "lucide-react";

import { GameCard } from "@/components/games/game-card";
import { HeroCarousel } from "@/components/games/hero-carousel";
import { MainNav } from "@/components/layout/main-nav";
import { RecommendationStrip } from "@/components/recommendations/recommendation-strip";
import { getPublishedGames } from "@/lib/catalog/queries";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const categoryHighlights = [
  { name: "Acción & Aventuras", slug: "accion", icon: Zap, color: "from-cyan-500/20 to-blue-600/20 border-cyan-500/30 text-cyan-400" },
  { name: "RPG & Rol", slug: "rpg", icon: Trophy, color: "from-violet-500/20 to-purple-600/20 border-violet-500/30 text-violet-400" },
  { name: "Estrategia", slug: "estrategia", icon: Gamepad2, color: "from-emerald-500/20 to-teal-600/20 border-emerald-500/30 text-emerald-400" },
  { name: "Multijugador", slug: "multijugador", icon: Flame, color: "from-amber-500/20 to-orange-600/20 border-amber-500/30 text-amber-400" },
];

export default async function HomePage() {
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);
  const games = await getPublishedGames(12);

  const heroGames = games.slice(0, 5);
  const catalogGames = games.slice(5);

  return (
    <main className="min-h-screen bg-[#080c14] text-slate-100 font-sans pb-16">
      {/* Navigation Header */}
      <MainNav userName={user ? String(user.user_metadata?.display_name || "Mi cuenta") : null} />

      {/* Featured Hero Carousel Banner */}
      {heroGames.length > 0 ? <HeroCarousel games={heroGames} /> : null}

      {/* Authenticated User Quick Action Banner */}
      {user ? (
        <section className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
          <div className="flex flex-col gap-4 rounded-2xl border border-cyan-500/30 bg-gradient-to-r from-cyan-950/40 via-slate-900/80 to-slate-950 p-6 backdrop-blur-md md:flex-row md:items-center md:justify-between shadow-xl shadow-cyan-500/5">
            <div className="flex items-center gap-4">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40">
                <Sparkles className="size-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">
                  ¡Hola, <span className="text-cyan-400">{String(user.user_metadata?.display_name || "Jugador")}</span>!
                </h2>
                <p className="mt-0.5 text-xs text-slate-300">
                  Tus recomendaciones se están adaptando activamente a tu historial y preferencias.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/onboarding"
                className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/20"
              >
                <SlidersHorizontal className="size-3.5" />
                Afinar preferencias
              </Link>
              <Link
                href="/recomendaciones"
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 shadow-md shadow-cyan-500/20"
              >
                Ver todo mi Feed AI
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {/* Main Interactive Recommendation Strip */}
      <RecommendationStrip
        surface="home"
        strategy="hybrid"
        title={user ? "Elegidos especialmente para ti" : "Descubre recomendaciones inteligentes"}
        description="Explora con el selector de motores: Híbrido, Conocimiento, Contenido, Colaborativo o Popularidad."
        showTabs={true}
      />

      {/* Category Highlights Grid */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            Explora por Categoría Popular
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Filtra rápidamente por tus estilos de juego favoritos
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {categoryHighlights.map((cat) => {
            const Icon = cat.icon;
            return (
              <Link
                key={cat.slug}
                href={`/catalogo?genre=${cat.slug}`}
                className={`group flex items-center justify-between rounded-xl border p-5 bg-gradient-to-br transition-all duration-300 hover:-translate-y-1 hover:shadow-lg ${cat.color}`}
              >
                <div className="flex items-center gap-3">
                  <div className="flex size-10 items-center justify-center rounded-lg bg-slate-900/60 backdrop-blur-md">
                    <Icon className="size-5" />
                  </div>
                  <span className="text-sm font-bold text-white group-hover:text-cyan-300">
                    {cat.name}
                  </span>
                </div>
                <ArrowRight className="size-4 opacity-60 transition-transform group-hover:translate-x-1 group-hover:opacity-100" />
              </Link>
            );
          })}
        </div>
      </section>

      {/* Store Catalog Preview Section */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              Populares y Nuevos Lanzamientos
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Juegos activos listos para adquirir en la tienda digital
            </p>
          </div>
          <Link
            href="/catalogo"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-400 hover:text-cyan-300"
          >
            Ver todo el catálogo
            <ArrowRight className="size-3.5" />
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {catalogGames.map((game) => (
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
      </section>

      {/* Guest Call To Action Banner */}
      {!user ? (
        <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="relative overflow-hidden rounded-2xl border border-cyan-500/30 bg-gradient-to-r from-slate-900 via-slate-850 to-slate-950 p-8 shadow-2xl md:p-12">
            <div className="relative z-10 max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-bold text-cyan-400">
                <Sparkles className="size-3.5" />
                Sistema de Recomendación Académico Híbrido
              </span>
              <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-white sm:text-3xl lg:text-4xl">
                Recomendaciones personalizadas desde el primer inicio
              </h2>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed">
                Regístrate y completa tu perfil de onboarding para recibir sugerencias respaldadas por filtrado colaborativo, vectores de contenido semántico y tus propias preferencias declaradas.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href="/registro"
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-cyan-500/25 transition-transform hover:scale-105"
                >
                  Crear cuenta gratis
                  <ArrowRight className="size-4" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-6 py-3 text-sm font-semibold text-slate-200 hover:bg-slate-700"
                >
                  Ya tengo cuenta
                </Link>
              </div>
              <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-slate-400">
                <ShieldCheck className="size-4 text-cyan-400" />
                Simulación académica con datos y caché de Steam API.
              </p>
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}


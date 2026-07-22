"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Flame, Sparkles, Star } from "lucide-react";
import { formatMoney } from "@/lib/commerce/format";

export type HeroGame = {
  id: string;
  slug: string;
  default_title: string;
  short_description?: string | null;
  cover_path?: string | null;
  average_rating?: number | null;
  price_minor?: number | null;
  compare_at_price_minor?: number | null;
};

function imageSrc(path?: string | null) {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/game-media/${path}`;
}

export function HeroCarousel({ games }: { games: HeroGame[] }) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!games.length) return;
    const interval = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % games.length);
    }, 6000);
    return () => clearInterval(interval);
  }, [games.length]);

  if (!games || games.length === 0) return null;

  const activeGame = games[activeIndex];
  const coverUrl = imageSrc(activeGame.cover_path);

  const discountPercent =
    activeGame.compare_at_price_minor && activeGame.price_minor
      ? Math.round(
          ((activeGame.compare_at_price_minor - activeGame.price_minor) /
            activeGame.compare_at_price_minor) *
            100
        )
      : null;

  return (
    <section className="relative mx-auto max-w-7xl px-4 pt-6 pb-4 sm:px-6">
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        {/* Main Hero Featured Slide */}
        <div className="group relative min-h-[420px] overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900 shadow-2xl lg:min-h-[480px]">
          {/* Background Image with Dark Vignette Overlay */}
          {coverUrl ? (
            <Image
              src={coverUrl}
              alt={activeGame.default_title}
              fill
              priority
              className="object-cover object-center transition-transform duration-700 group-hover:scale-105"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-850 to-slate-950" />
          )}

          {/* Gradient Overlays for High Legibility */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#080c14] via-[#080c14]/75 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#080c14]/90 via-transparent to-transparent" />

          {/* Hero Content */}
          <div className="relative z-10 flex h-full flex-col justify-end p-6 sm:p-10">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/20 px-3 py-1 text-xs font-bold text-cyan-300 backdrop-blur-md">
                <Flame className="size-3.5 text-cyan-400 fill-cyan-400" />
                DESTACADO DE LA TIENDA
              </span>
              {activeGame.average_rating ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-300 backdrop-blur-md">
                  <Star className="size-3.5 fill-amber-400 text-amber-400" />
                  {activeGame.average_rating.toFixed(1)} / 5.0
                </span>
              ) : null}
            </div>

            <h1 className="max-w-2xl text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
              {activeGame.default_title}
            </h1>

            <p className="mt-3 line-clamp-2 max-w-xl text-sm text-slate-300 leading-relaxed sm:text-base">
              {activeGame.short_description ||
                "Sumérgete en este increíble juego. Descubre metadatos completos, requisitos de sistema y sugerencias adaptadas a tus gustos."}
            </p>

            {/* Price & Call To Action */}
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2 rounded-xl border border-slate-700/60 bg-slate-900/80 px-4 py-2 backdrop-blur-md">
                {discountPercent && discountPercent > 0 ? (
                  <span className="rounded-md bg-emerald-500 px-2 py-0.5 text-xs font-bold text-slate-950">
                    -{discountPercent}%
                  </span>
                ) : null}
                <div className="flex flex-col">
                  <span className="text-lg font-bold text-white leading-none">
                    {formatMoney(activeGame.price_minor)}
                  </span>
                  {activeGame.compare_at_price_minor ? (
                    <span className="text-xs text-slate-400 line-through">
                      {formatMoney(activeGame.compare_at_price_minor)}
                    </span>
                  ) : null}
                </div>
              </div>

              <Link
                href={`/juegos/${activeGame.slug}`}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-cyan-500/25 transition-all hover:scale-105 hover:brightness-110 active:scale-95"
              >
                Ver juego ahora
                <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </div>

        {/* Thumbnail Selector Side Column */}
        <div className="hidden flex-col gap-2 lg:flex">
          <div className="flex items-center gap-2 pb-1 text-xs font-bold tracking-wider text-slate-400 uppercase">
            <Sparkles className="size-3.5 text-cyan-400" />
            Juegos Destacados ({games.length})
          </div>
          <div className="flex flex-col gap-2 overflow-y-auto pr-1">
            {games.map((game, idx) => {
              const isActive = idx === activeIndex;
              const thumbUrl = imageSrc(game.cover_path);
              return (
                <button
                  key={game.id}
                  onClick={() => setActiveIndex(idx)}
                  className={`group relative flex items-center gap-3 rounded-xl border p-2.5 text-left transition-all ${
                    isActive
                      ? "border-cyan-500/60 bg-slate-800/90 shadow-md shadow-cyan-500/10"
                      : "border-slate-800/60 bg-slate-900/50 hover:border-slate-700 hover:bg-slate-850"
                  }`}
                >
                  {/* Thumbnail */}
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-slate-800">
                    {thumbUrl ? (
                      <Image
                        src={thumbUrl}
                        alt={game.default_title}
                        fill
                        className="object-cover"
                      />
                    ) : (
                      <div className="grid h-full place-items-center text-[10px] text-slate-500">
                        No pic
                      </div>
                    )}
                  </div>
                  {/* Info */}
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span
                      className={`line-clamp-1 text-xs font-semibold ${
                        isActive ? "text-cyan-300" : "text-slate-200 group-hover:text-white"
                      }`}
                    >
                      {game.default_title}
                    </span>
                    <span className="mt-1 text-[11px] font-bold text-slate-400">
                      {formatMoney(game.price_minor)}
                    </span>
                  </div>
                  {/* Active Indicator bar */}
                  {isActive ? (
                    <div className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-cyan-400" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

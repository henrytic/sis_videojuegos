"use client";

import { useEffect, useState } from "react";
import { Sparkles, Dna, Target, Users, Flame, RefreshCw } from "lucide-react";
import { GameCard } from "@/components/games/game-card";
import { fetchRecommendations } from "@/lib/recommendations/client";
import type { RecommendationItem } from "@/types/recommendations.types";

type StrategyType = "hybrid" | "knowledge" | "content" | "collaborative" | "popular";

type Props = {
  surface?: string;
  title: string;
  strategy?: StrategyType;
  description?: string;
  showTabs?: boolean;
};

const strategyConfig: Record<StrategyType, { label: string; icon: typeof Sparkles; color: string; desc: string }> = {
  hybrid: {
    label: "Híbrido",
    icon: Sparkles,
    color: "text-cyan-400 border-cyan-500/50 bg-cyan-500/10",
    desc: "Combina 35% Conocimiento, 30% Contenido, 25% Colaborativo y 10% Popularidad.",
  },
  knowledge: {
    label: "Conocimiento",
    icon: Target,
    color: "text-blue-400 border-blue-500/50 bg-blue-500/10",
    desc: "Basado en tus géneros, etiquetas, modos e idiomas declarados en el onboarding.",
  },
  content: {
    label: "Contenido",
    icon: Dna,
    color: "text-violet-400 border-violet-500/50 bg-violet-500/10",
    desc: "Basado en la similitud semántica de vectores (GTE-Small 384D) en pgvector.",
  },
  collaborative: {
    label: "Colaborativo",
    icon: Users,
    color: "text-emerald-400 border-emerald-500/50 bg-emerald-500/10",
    desc: "Modelado mediante Implicit ALS sobre patrones de múltiples usuarios.",
  },
  popular: {
    label: "Popularidad",
    icon: Flame,
    color: "text-amber-400 border-amber-500/50 bg-amber-500/10",
    desc: "Los juegos con mayores interacciones y calificaciones globales en la tienda.",
  },
};

export function RecommendationStrip({
  surface = "home",
  title,
  strategy = "hybrid",
  description,
  showTabs = false,
}: Props) {
  const [activeStrategy, setActiveStrategy] = useState<StrategyType>(strategy);
  const [items, setItems] = useState<RecommendationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchRecommendations(surface, 8, activeStrategy)
      .then((data) => {
        setItems(data.items);
        setLoading(false);
      })
      .catch((reason: Error) => {
        setError(reason.message);
        setLoading(false);
      });
  }, [surface, activeStrategy]);

  const currentConfig = strategyConfig[activeStrategy];
  const ActiveIcon = currentConfig.icon;

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      {/* Header section */}
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-bold ${currentConfig.color}`}>
              <ActiveIcon className="size-3.5" />
              Motor {currentConfig.label}
            </span>
          </div>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {title}
          </h2>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            {description ?? currentConfig.desc}
          </p>
        </div>

        {/* Strategy Selector Tabs */}
        {showTabs ? (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 p-1.5">
            {(Object.keys(strategyConfig) as StrategyType[]).map((st) => {
              const cfg = strategyConfig[st];
              const StIcon = cfg.icon;
              const isSelected = activeStrategy === st;
              return (
                <button
                  key={st}
                  onClick={() => setActiveStrategy(st)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                    isSelected
                      ? "bg-slate-800 text-cyan-300 shadow-sm border border-slate-700/80"
                      : "text-slate-400 hover:bg-slate-850 hover:text-slate-200"
                  }`}
                >
                  <StIcon className="size-3.5" />
                  {cfg.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Error state */}
      {error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-4 text-sm text-red-400">
          {error}
        </div>
      ) : null}

      {/* Loading state skeleton */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-[280px] animate-pulse rounded-xl border border-slate-800 bg-slate-900/60"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
          No hay recomendaciones disponibles para la estrategia seleccionada.
        </div>
      ) : (
        /* Items Grid */
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item) => (
            <GameCard
              key={item.gameId}
              slug={item.slug}
              title={item.title}
              description={item.shortDescription || item.reason}
              coverPath={item.coverPath}
              rating={item.averageRating}
              badge={item.reason}
              reasonCode={item.reasonCode}
              source={item.source}
              recommendationRequestId={item.requestId}
              position={item.position}
              surface={surface}
              trackingGameId={item.gameId}
            />
          ))}
        </div>
      )}
    </section>
  );
}


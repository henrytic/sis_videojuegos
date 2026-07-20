"use client";

import { useEffect, useState } from "react";

import { GameCard } from "@/components/games/game-card";
import { fetchRecommendations } from "@/lib/recommendations/client";
import type { RecommendationItem } from "@/types/recommendations.types";

type Props = {
  surface?: string;
  title: string;
  strategy?: "hybrid" | "knowledge" | "content" | "collaborative" | "popular";
  description?: string;
};

export function RecommendationStrip({ surface = "home", title, strategy = "hybrid", description }: Props) {
  const [items, setItems] = useState<RecommendationItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchRecommendations(surface, 8, strategy)
      .then((data) => setItems(data.items))
      .catch((reason: Error) => setError(reason.message));
  }, [surface, strategy]);

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-950">{title}</h2>
          <p className="mt-1 text-sm text-slate-600">{description ?? "Mezclamos preferencias, actividad y popularidad con razones visibles."}</p>
        </div>
      </div>
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p> : null}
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
            recommendationRequestId={item.requestId}
            position={item.position}
            surface={surface}
            trackingGameId={item.gameId}
          />
        ))}
      </div>
    </section>
  );
}

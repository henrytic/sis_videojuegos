"use client";

import Image from "next/image";
import Link from "next/link";
import { Star, Sparkles, Flame, Users, Dna, Target } from "lucide-react";
import { formatMoney } from "@/lib/commerce/format";

type GameCardProps = {
  slug: string;
  title: string;
  description?: string | null;
  coverPath?: string | null;
  rating?: number | null;
  badge?: string;
  reasonCode?: string;
  source?: string;
  priceMinor?: number | null;
  compareAtPriceMinor?: number | null;
  recommendationRequestId?: string | null;
  position?: number;
  surface?: string;
  trackingGameId?: string;
};

function imageSrc(path?: string | null) {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/game-media/${path}`;
}

function getReasonIconAndStyle(code?: string, source?: string) {
  if (code?.includes("GENRE") || code?.includes("MATCH") || source === "knowledge_based") {
    return { icon: Target, text: "Gusto Personal", badgeClass: "bg-cyan-950/90 text-cyan-300 border-cyan-500/50" };
  }
  if (code?.includes("CONTENT") || source === "content") {
    return { icon: Dna, text: "Contenido Similar", badgeClass: "bg-violet-950/90 text-violet-300 border-violet-500/50" };
  }
  if (code?.includes("COLLABORATIVE") || source === "collaborative") {
    return { icon: Users, text: "Jugadores Similares", badgeClass: "bg-emerald-950/90 text-emerald-300 border-emerald-500/50" };
  }
  return { icon: Flame, text: "Populares", badgeClass: "bg-amber-950/90 text-amber-300 border-amber-500/50" };
}

export function GameCard({
  slug,
  title,
  description,
  coverPath,
  rating,
  badge,
  reasonCode,
  source,
  priceMinor,
  compareAtPriceMinor,
  recommendationRequestId,
  position,
  surface,
  trackingGameId,
}: GameCardProps) {
  const src = imageSrc(coverPath);
  const { icon: ReasonIcon, text: reasonText, badgeClass } = getReasonIconAndStyle(reasonCode, source);

  const discountPercent =
    compareAtPriceMinor && priceMinor
      ? Math.round(((compareAtPriceMinor - priceMinor) / compareAtPriceMinor) * 100)
      : null;

  return (
    <Link
      href={`/juegos/${slug}`}
      onClick={() => {
        if (recommendationRequestId && trackingGameId) {
          void fetch("/api/interactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              interaction: "search_click",
              gameId: trackingGameId,
              surface: surface ?? "home",
              position,
              recommendationRequestId,
              context: { slug },
            }),
          });
        }
      }}
      className="group relative flex flex-col overflow-hidden rounded-xl border border-slate-800/80 bg-slate-900/80 transition-all duration-300 hover:-translate-y-1.5 hover:border-cyan-500/50 hover:bg-slate-850 hover:shadow-xl hover:shadow-cyan-500/10"
    >
      {/* Cover Image Container */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-950">
        {src ? (
          <Image
            src={src}
            alt={title}
            fill
            sizes="(min-width: 1024px) 25vw, 50vw"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="grid h-full place-items-center p-4 text-center text-xs font-semibold text-slate-500">
            Sin portada
          </div>
        )}

        {/* Gradient Bottom Fade */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-transparent to-transparent opacity-80" />

        {/* Discount Badge */}
        {discountPercent && discountPercent > 0 ? (
          <span className="absolute right-3 top-3 rounded-md bg-emerald-500 px-2 py-0.5 text-xs font-bold text-slate-950 shadow-md">
            -{discountPercent}%
          </span>
        ) : null}

        {/* Rating Badge */}
        {typeof rating === "number" ? (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-slate-950/80 px-2 py-0.5 text-xs font-bold text-amber-400 backdrop-blur-md">
            <Star className="size-3 fill-amber-400 text-amber-400" />
            {rating.toFixed(1)}
          </span>
        ) : null}
      </div>

      {/* Card Content Body */}
      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          {/* Recommendation Reason Chip */}
          {badge || reasonCode ? (
            <div className="mb-2 flex items-center">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md ${badgeClass}`}>
                <ReasonIcon className="size-3 shrink-0" />
                <span className="truncate">{badge || reasonText}</span>
              </span>
            </div>
          ) : null}

          {/* Title */}
          <h3 className="line-clamp-1 text-sm font-bold tracking-tight text-slate-100 group-hover:text-cyan-400 transition-colors">
            {title}
          </h3>

          {/* Description */}
          <p className="mt-1 line-clamp-2 text-xs text-slate-400 leading-relaxed">
            {description || "Metadatos detallados, requisitos y juegos recomendados."}
          </p>
        </div>

        {/* Pricing */}
        <div className="mt-4 flex items-center justify-between border-t border-slate-800/60 pt-3 text-xs">
          <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Precio</span>
          <div className="flex items-center gap-2">
            {compareAtPriceMinor ? (
              <span className="text-slate-500 line-through text-[11px]">
                {formatMoney(compareAtPriceMinor)}
              </span>
            ) : null}
            <strong className="text-sm font-bold text-white">
              {formatMoney(priceMinor)}
            </strong>
          </div>
        </div>
      </div>
    </Link>
  );
}


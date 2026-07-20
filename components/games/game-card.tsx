"use client";
import Image from "next/image";
import Link from "next/link";
import { Star } from "lucide-react";
import { formatMoney } from "@/lib/commerce/format";

type GameCardProps = {
  slug: string;
  title: string;
  description?: string | null;
  coverPath?: string | null;
  rating?: number | null;
  badge?: string;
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

export function GameCard({ slug, title, description, coverPath, rating, badge, priceMinor, compareAtPriceMinor, recommendationRequestId, position, surface, trackingGameId }: GameCardProps) {
  const src = imageSrc(coverPath);

  return (
    <Link
      href={`/juegos/${slug}`}
      onClick={() => { if (recommendationRequestId && trackingGameId) void fetch("/api/interactions", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({interaction:"search_click",gameId:trackingGameId,surface:surface??"home",position,recommendationRequestId,context:{slug}}) }); }}
      className="group grid min-h-[360px] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="relative aspect-[3/4] bg-slate-100">
        {src ? (
          <Image src={src} alt={title} fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover" />
        ) : (
          <div className="grid h-full place-items-center px-6 text-center text-sm font-medium text-slate-500">
            Sin portada
          </div>
        )}
        {badge ? (
          <span className="absolute left-3 top-3 rounded-md bg-white/95 px-2 py-1 text-xs font-semibold text-slate-800 shadow-sm">
            {badge}
          </span>
        ) : null}
      </div>
      <div className="grid content-start gap-2 p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="line-clamp-2 text-sm font-semibold leading-5 text-slate-950 group-hover:text-cyan-700">
            {title}
          </h3>
          {typeof rating === "number" ? (
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-amber-700">
              <Star size={14} fill="currentColor" />
              {rating.toFixed(1)}
            </span>
          ) : null}
        </div>
        <p className="line-clamp-3 text-sm leading-6 text-slate-600">{description || "Explora detalles, requisitos y recomendaciones similares."}</p>
        <div className="mt-1 flex items-center gap-2 text-sm"><strong>{formatMoney(priceMinor)}</strong>{compareAtPriceMinor ? <span className="text-slate-400 line-through">{formatMoney(compareAtPriceMinor)}</span> : null}</div>
      </div>
    </Link>
  );
}

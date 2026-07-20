import Image from "next/image";
import { notFound } from "next/navigation";
import { Calendar, Star } from "lucide-react";

import { GameActions } from "@/components/games/game-actions";
import { AddToCartButton } from "@/components/cart/add-to-cart-button";
import { MatureWarning } from "@/components/games/mature-warning";
import { GameCard } from "@/components/games/game-card";
import { MainNav } from "@/components/layout/main-nav";
import { getGameBySlug } from "@/lib/catalog/queries";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/commerce/format";

type Props = {
  params: Promise<{ slug: string }>;
};

type SimilarGame = {
  game_id: string;
  slug: string;
  title: string;
  cover_path: string | null;
  average_rating: number | null;
  similarity: number;
};
type MediaRow={id:string;media_type:string;external_url:string|null;storage_path:string|null;thumbnail_path:string|null;title:string|null};
type NamedRelation={name:string};

function imageSrc(path?: string | null) {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/game-media/${path}`;
}

export default async function GameDetailPage({ params }: Props) {
  const { slug } = await params;
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);
  const game = await getGameBySlug(slug);
  if (!game) notFound();

  const [{ data: similarData },,mediaResult,genreResult,tagResult,companyResult,platformResult,languageResult,requirementsResult] = await Promise.all([
    supabase.rpc("similar_games", { source_game_id: game.id, match_count: 8 }),
    user
      ? supabase.rpc("record_interaction", {
          interaction: "game_view",
          target_game_id: game.id,
          interaction_surface: "game_detail",
          interaction_context: { slug },
        })
      : Promise.resolve(),
    supabase.from("game_media").select("id,media_type,external_url,storage_path,thumbnail_path,title").eq("game_id",game.id).order("sort_order"),
    supabase.from("game_genres").select("genre:genres!game_genres_genre_id_fkey(name)").eq("game_id",game.id),
    supabase.from("game_tags").select("tag:tags!game_tags_tag_id_fkey(name)").eq("game_id",game.id).order("relevance",{ascending:false}).limit(12),
    supabase.from("game_companies").select("role,company:companies!game_companies_company_id_fkey(name)").eq("game_id",game.id),
    supabase.from("game_platforms").select("platform:platforms!game_platforms_platform_id_fkey(name)").eq("game_id",game.id),
    supabase.from("game_languages").select("language_code,localization_level").eq("game_id",game.id),
    supabase.from("game_system_requirements").select("requirement_level,additional_notes").eq("game_id",game.id),
  ]);

  const src = imageSrc(game.cover_path);
  const similar = (similarData ?? []) as SimilarGame[];
  const media=(mediaResult.data??[]) as MediaRow[];const screenshots=media.filter(item=>item.media_type==="screenshot");const trailers=media.filter(item=>item.media_type==="trailer");
  const relationName=(value:unknown)=>{const relation=(Array.isArray(value)?value[0]:value) as NamedRelation|null;return relation?.name};
  const genres=(genreResult.data??[]).map(row=>relationName(row.genre)).filter(Boolean) as string[];
  const tags=(tagResult.data??[]).map(row=>relationName(row.tag)).filter(Boolean) as string[];
  const companies=(companyResult.data??[]).map(row=>({role:row.role,name:relationName(row.company)})).filter(row=>row.name);
  const platforms=(platformResult.data??[]).map(row=>relationName(row.platform)).filter(Boolean) as string[];

  return (
    <main className="min-h-screen bg-slate-50">
      {game.mature_content ? <MatureWarning /> : null}
      <MainNav userName={user ? String(user.user_metadata?.display_name || "Mi cuenta") : null} />
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[320px_1fr]">
          <div className="relative aspect-[3/4] overflow-hidden rounded-lg bg-slate-100 shadow-sm">
            {src ? <Image src={src} alt={game.default_title} fill sizes="320px" className="object-cover" /> : null}
          </div>
          <div className="flex flex-col justify-center">
            <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-slate-950">{game.default_title}</h1>
            <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600">{game.description || game.short_description}</p>
            <div className="mt-6 flex flex-wrap gap-3 text-sm text-slate-600">
              {game.release_date ? (
                <span className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2">
                  <Calendar size={16} />
                  {game.release_date}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2">
                <Star size={16} fill="currentColor" className="text-amber-600" />
                {Number(game.average_rating ?? 0).toFixed(1)} / 5
              </span>
              {game.free_to_play ? <span className="rounded-md bg-emerald-50 px-3 py-2 font-medium text-emerald-700">Free to play</span> : null}
            </div>
            <GameActions gameId={game.id} />
            <div className="mt-6 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Precio para Perú</p><p className="text-2xl font-semibold">{formatMoney(game.price_minor)}</p>{game.compare_at_price_minor ? <p className="text-sm text-slate-400 line-through">{formatMoney(game.compare_at_price_minor)}</p> : null}</div><AddToCartButton productId={game.product_id} isAuthenticated={Boolean(user)} loginReturnPath={`/juegos/${game.slug}`}/></div>
          </div>
        </div>
      </section>
      {screenshots.length>0||trailers.length>0?<section className="mx-auto max-w-7xl px-4 py-10 sm:px-6"><h2 className="text-2xl font-semibold">Multimedia</h2>{trailers.map(trailer=>trailer.external_url?<video key={trailer.id} controls preload="metadata" poster={trailer.thumbnail_path??undefined} className="mt-5 aspect-video w-full max-w-4xl rounded-xl bg-black"><source src={trailer.external_url}/></video>:null)}<div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{screenshots.map(item=>{const mediaUrl=item.external_url??(item.storage_path?imageSrc(item.storage_path):null);return mediaUrl?<div key={item.id} className="relative aspect-video overflow-hidden rounded-xl bg-slate-100"><Image src={mediaUrl} alt={item.title??`Captura de ${game.default_title}`} fill sizes="(min-width:1024px) 33vw, 100vw" className="object-cover"/></div>:null})}</div></section>:null}
      <section className="border-y border-slate-200 bg-white"><div className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-2"><div><h2 className="text-xl font-semibold">Información del juego</h2><dl className="mt-4 grid gap-3 text-sm">{companies.length?<div><dt className="font-semibold">Compañías</dt><dd className="text-slate-600">{companies.map(x=>`${x.name} (${x.role})`).join(", ")}</dd></div>:null}{platforms.length?<div><dt className="font-semibold">Plataformas</dt><dd className="text-slate-600">{platforms.join(", ")}</dd></div>:null}{languageResult.data?.length?<div><dt className="font-semibold">Idiomas</dt><dd className="text-slate-600">{languageResult.data.map(x=>`${x.language_code} (${x.localization_level})`).join(", ")}</dd></div>:null}</dl><div className="mt-5 flex flex-wrap gap-2">{genres.map(name=><span key={name} className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800">{name}</span>)}{tags.map(name=><span key={name} className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">{name}</span>)}</div></div><div><h2 className="text-xl font-semibold">Requisitos del sistema</h2>{requirementsResult.data?.length?<div className="mt-4 grid gap-4">{requirementsResult.data.map(req=><div key={req.requirement_level}><h3 className="text-sm font-semibold capitalize">{req.requirement_level}</h3><p className="mt-1 text-sm leading-6 text-slate-600">{req.additional_notes}</p></div>)}</div>:<p className="mt-4 text-sm text-slate-500">Steam no proporcionó requisitos estructurados para este título.</p>}</div></div></section>
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <h2 className="mb-5 text-2xl font-semibold tracking-tight text-slate-950">Juegos similares</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(similar ?? []).map((item) => (
            <GameCard
              key={item.game_id}
              slug={item.slug}
              title={item.title}
              coverPath={item.cover_path}
              rating={item.average_rating}
              badge={`Similitud ${Math.round(item.similarity * 100)}%`}
            />
          ))}
        </div>
      </section>
    </main>
  );
}

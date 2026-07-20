import { createClient } from "@/lib/supabase/server";
import type { GameSummary } from "@/types/database.types";

export async function getPublishedGames(limit = 24): Promise<GameSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("games")
    .select("id,slug,default_title,short_description,cover_path,release_date,average_rating,popularity_score,free_to_play")
    .eq("status", "published")
    .order("popularity_score", { ascending: false })
    .limit(limit);

  if (error) return [];
  return enrichWithPrices((data ?? []) as unknown as GameSummary[]);
}

export async function searchGames(query: string, limit = 24, offset = 0, freeOnly = false, sort: "popular"|"new" = "popular"): Promise<GameSummary[]> {
  const supabase = await createClient();
  if (!query.trim()) {
    let request=supabase.from("games").select("id,slug,default_title,short_description,cover_path,release_date,average_rating,popularity_score,free_to_play").eq("status","published");
    if(freeOnly)request=request.eq("free_to_play",true);
    request=sort==="new"?request.order("release_date",{ascending:false,nullsFirst:false}):request.order("popularity_score",{ascending:false});
    const {data,error}=await request.range(offset,offset+limit-1);if(error)return[];return enrichWithPrices((data??[]) as unknown as GameSummary[]);
  }

  const { data, error } = await supabase.rpc("search_games", {
    search_text: query,
    result_limit: limit,
    result_offset: offset,
  });

  if (error) return [];

  const games = ((data ?? []) as {
    game_id: string;
    slug: string;
    title: string;
    short_description: string | null;
    cover_path: string | null;
    release_date: string | null;
    average_rating: number | null;
  }[]).map((game) => ({
    id: game.game_id,
    slug: game.slug,
    default_title: game.title,
    short_description: game.short_description,
    cover_path: game.cover_path,
    release_date: game.release_date,
    average_rating: game.average_rating,
  })) as GameSummary[];
  return enrichWithPrices(games);
}

export async function getGameBySlug(slug: string): Promise<GameSummary | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("games")
    .select("id,slug,default_title,short_description,description,cover_path,release_date,average_rating,review_count,free_to_play,mature_content,metadata")
    .eq("slug", slug)
    .eq("status", "published")
    .single();

  if (!data) return null;
  return (await enrichWithPrices([data as unknown as GameSummary]))[0] ?? null;
}

export async function getReferenceOptions() {
  const supabase = await createClient();
  const [genres, tags, platforms, modes, features] = await Promise.all([
    supabase.from("genres").select("id,name").eq("is_active", true).order("sort_order", { ascending: true }).limit(18),
    supabase.from("tags").select("id,name").eq("is_active", true).order("name", { ascending: true }).limit(24),
    supabase.from("platforms").select("id,name").eq("is_active", true).order("name", { ascending: true }).limit(12),
    supabase.from("game_modes").select("id,name").eq("is_active", true).order("name", { ascending: true }).limit(12),
    supabase.from("game_features_catalog").select("id,name").eq("is_active", true).order("name", { ascending: true }).limit(12),
  ]);

  return {
    genres: genres.data ?? [],
    tags: tags.data ?? [],
    platforms: platforms.data ?? [],
    modes: modes.data ?? [],
    features: features.data ?? [],
  };
}

async function enrichWithPrices(games: GameSummary[]): Promise<GameSummary[]> {
  if (!games.length) return games;
  const supabase = await createClient();
  const { data } = await supabase.from("products")
    .select("id,primary_game_id,regional_prices(amount_minor,compare_at_amount_minor,country_code,currency_code,is_active)")
    .in("primary_game_id", games.map((game) => game.id)).eq("status", "active");
  const byGame = new Map<string, { id:string; amount:number; compare:number|null }>();
  for (const raw of data ?? []) {
    const prices = raw.regional_prices as unknown as {amount_minor:number;compare_at_amount_minor:number|null;country_code:string;currency_code:string;is_active:boolean}[];
    const price = prices?.find((item) => item.country_code === "PE" && item.currency_code === "PEN" && item.is_active);
    if (raw.primary_game_id && price) byGame.set(raw.primary_game_id, { id: raw.id, amount: Number(price.amount_minor), compare: price.compare_at_amount_minor == null ? null : Number(price.compare_at_amount_minor) });
  }
  return games.map((game) => { const priced=byGame.get(game.id); return priced ? {...game,product_id:priced.id,price_minor:priced.amount,compare_at_price_minor:priced.compare}:game; });
}

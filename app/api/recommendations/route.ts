import { NextResponse } from "next/server";

import { getRecommendationReason } from "@/lib/recommendations/contracts";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import type { RecommendationItem } from "@/types/recommendations.types";
import type { Json, RecommendationSource, RecommendationSurface } from "@/types/database.types";

type StoredRecommendation = {
  game_id: string;
  final_score: number | null;
  collaborative_score: number | null;
  content_score: number | null;
  popularity_score: number | null;
  source: RecommendationSource;
  reason_code: string | null;
  games:
    | {
        slug: string;
        default_title: string;
        cover_path: string | null;
        short_description: string | null;
        release_date: string | null;
        average_rating: number | null;
      }
    | {
        slug: string;
        default_title: string;
        cover_path: string | null;
        short_description: string | null;
        release_date: string | null;
        average_rating: number | null;
      }[]
    | null;
};

type KnowledgeRecommendation = {
  game_id: string;
  slug: string;
  title: string;
  short_description: string | null;
  cover_path: string | null;
  release_date: string | null;
  average_rating: number | null;
  score: number;
  source: RecommendationSource;
  reason_code: string;
  reason_text: string | null;
  reason_data: Json;
};

const surfaces: RecommendationSurface[] = ["home", "game_detail", "cart", "library", "search", "email"];
const strategies = ["hybrid", "knowledge", "content", "collaborative", "popular"] as const;
type Strategy = (typeof strategies)[number];

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestedSurface = url.searchParams.get("surface") as RecommendationSurface | null;
  const surface = surfaces.includes(requestedSurface as RecommendationSurface)
    ? (requestedSurface as RecommendationSurface)
    : "home";
  const requestedStrategy = url.searchParams.get("strategy");
  const strategy: Strategy = strategies.includes(requestedStrategy as Strategy)
    ? (requestedStrategy as Strategy)
    : "hybrid";
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 12), 1), 40);
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);

  if (!user) {
    const { data, error } = await supabase.rpc("get_recommendations", {
      requested_surface: surface,
      result_limit: limit,
    });
    if (error) return NextResponse.json({ error: "RECOMMENDATIONS_UNAVAILABLE" }, { status: 500 });
    return NextResponse.json({ requestId: null, items: (data ?? []).map(anonymousItem) });
  }

  const [storedResult, ownedResult, hiddenResult] = await Promise.all([
    supabase
      .from("user_recommendations")
      .select(
        "game_id,final_score,collaborative_score,content_score,popularity_score,source,reason_code,games(slug,default_title,cover_path,short_description,release_date,average_rating)",
      )
      .eq("user_id", user.id)
      .eq("surface", surface)
      .gt("expires_at", new Date().toISOString())
      .order("rank")
      .limit(Math.max(limit, 40)),
    supabase.from("entitlements").select("game_id").eq("user_id", user.id).eq("status", "active"),
    supabase
      .from("interaction_events")
      .select("game_id")
      .eq("user_id", user.id)
      .eq("event_type", "hide_recommendation"),
  ]);

  const excluded = new Set([
    ...(ownedResult.data ?? []).map((row) => row.game_id),
    ...(hiddenResult.data ?? []).map((row) => row.game_id).filter(Boolean) as string[],
  ]);

  if (strategy !== "knowledge" && (storedResult.data?.length ?? 0) >= limit) {
    const storedItems = mapStoredRecommendations(
      (storedResult.data ?? []) as unknown as StoredRecommendation[],
      strategy,
      excluded,
      limit,
    );
    if (storedItems.length >= limit) {
      return persistResponse(supabase, user.id, surface, storedItems, "offline-hybrid-v1", {
        strategy,
        weights: { knowledge: 0.35, content: 0.3, collaborative: 0.25, popularity: 0.1 },
      });
    }
  }

  const { data: knowledgeRows, error: knowledgeError } = await supabase.rpc("get_knowledge_recommendations", {
    target_user_id: user.id,
    result_limit: limit,
    preference_cutoff: null,
    apply_user_exclusions: true,
  });
  if (knowledgeError) {
    console.error("KNOWLEDGE_RECOMMENDATIONS_FAILED", knowledgeError.code);
    return NextResponse.json({ error: "KNOWLEDGE_RECOMMENDATIONS_UNAVAILABLE" }, { status: 500 });
  }

  const items = ((knowledgeRows ?? []) as KnowledgeRecommendation[]).map((row, index) => ({
    gameId: row.game_id,
    slug: row.slug,
    title: row.title,
    shortDescription: row.short_description,
    coverPath: row.cover_path,
    releaseDate: row.release_date,
    averageRating: row.average_rating,
    score: Number(row.score),
    source: row.source,
    reasonCode: row.reason_code,
    reason: row.reason_text || getRecommendationReason(row.reason_code),
    reasonData: row.reason_data,
    position: index + 1,
  } satisfies RecommendationItem));

  return persistResponse(supabase, user.id, surface, items, "knowledge-db-v2", {
    strategy: "knowledge",
    candidateScope: "all-published-purchasable-games",
    restrictions: ["ownership", "hidden", "region", "currency", "budget", "language", "platform", "age"],
  });
}

function mapStoredRecommendations(
  rows: StoredRecommendation[],
  strategy: Exclude<Strategy, "knowledge">,
  excluded: Set<string>,
  limit: number,
): RecommendationItem[] {
  const scoreKey =
    strategy === "content"
      ? "content_score"
      : strategy === "collaborative"
        ? "collaborative_score"
        : strategy === "popular"
          ? "popularity_score"
          : "final_score";
  return [...rows]
    .sort((a, b) => Number(b[scoreKey] ?? 0) - Number(a[scoreKey] ?? 0))
    .flatMap((row) => {
      const game = (Array.isArray(row.games) ? row.games[0] : row.games) ?? null;
      if (!game || excluded.has(row.game_id)) return [];
      const reasonCode =
        strategy === "content"
          ? "CONTENT_MATCH"
          : strategy === "collaborative"
            ? "COLLABORATIVE_SIGNAL"
            : strategy === "popular"
              ? "POPULAR_FALLBACK"
              : row.reason_code || "HYBRID_BLEND";
      const source = (strategy === "hybrid" ? row.source : strategy) as RecommendationSource;
      return [{
        gameId: row.game_id,
        slug: game.slug,
        title: game.default_title,
        coverPath: game.cover_path,
        shortDescription: game.short_description,
        releaseDate: game.release_date,
        averageRating: game.average_rating,
        score: Number(row[scoreKey] ?? 0),
        source,
        reasonCode,
        reason: getRecommendationReason(reasonCode),
      } satisfies RecommendationItem];
    })
    .slice(0, limit)
    .map((item, index) => ({ ...item, position: index + 1 }));
}

function anonymousItem(row: Record<string, unknown>, index: number): RecommendationItem {
  const reasonCode = String(row.reason_code ?? "POPULAR_FALLBACK");
  return {
    gameId: String(row.game_id),
    slug: String(row.slug),
    title: String(row.title),
    coverPath: typeof row.cover_path === "string" ? row.cover_path : null,
    score: Number(row.score ?? 0),
    source: row.source as RecommendationSource,
    reasonCode,
    reason: getRecommendationReason(reasonCode),
    requestId: null,
    position: index + 1,
  };
}

async function persistResponse(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  surface: RecommendationSurface,
  items: RecommendationItem[],
  version: string,
  context: Json,
) {
  const { data: recommendationRequest } = await supabase
    .from("recommendation_requests")
    .insert({ user_id: userId, surface, model_version: version, context })
    .select("id")
    .single();
  const requestId = recommendationRequest?.id ?? null;
  if (requestId && items.length) {
    await supabase.from("recommendation_impressions").insert(
      items.map((item, index) => ({
        request_id: requestId,
        user_id: userId,
        game_id: item.gameId,
        rank: index + 1,
        score: item.score,
        source: item.source,
        reason_code: item.reasonCode,
      })),
    );
  }
  return NextResponse.json({
    requestId,
    items: items.map((item, index) => ({ ...item, requestId, position: index + 1 })),
  });
}

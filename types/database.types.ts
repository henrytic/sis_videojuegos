export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type RecommendationSurface = "home" | "game_detail" | "cart" | "library" | "search" | "email";
export type RecommendationSource =
  | "collaborative"
  | "content"
  | "knowledge_based"
  | "popular"
  | "trending"
  | "editorial"
  | "exploration"
  | "hybrid";
export type InteractionType =
  | "impression" | "game_view" | "search" | "search_click" | "trailer_play"
  | "wishlist_add" | "wishlist_remove" | "cart_add" | "cart_remove" | "purchase"
  | "download" | "play_session" | "review_positive" | "review_negative" | "refund"
  | "hide_recommendation";

export type GameSummary = {
  id: string;
  slug: string;
  default_title: string;
  short_description?: string | null;
  description?: string | null;
  cover_path?: string | null;
  release_date?: string | null;
  average_rating?: number | null;
  review_count?: number | null;
  popularity_score?: number | null;
  free_to_play?: boolean;
  mature_content?: boolean;
  metadata?: Json;
  product_id?: string | null;
  price_minor?: number | null;
  compare_at_price_minor?: number | null;
};

import type { RecommendationSource } from "@/types/database.types";
import type { Json } from "@/types/database.types";

export type RecommendationItem = {
  gameId: string;
  slug: string;
  title: string;
  shortDescription?: string | null;
  coverPath?: string | null;
  releaseDate?: string | null;
  averageRating?: number | null;
  score: number;
  source: RecommendationSource;
  reasonCode: string;
  reason: string;
  reasonData?: Json;
  requestId?: string | null;
  position?: number;
};

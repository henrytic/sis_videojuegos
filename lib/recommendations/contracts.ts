import type { RecommendationSurface } from "@/types/database.types";

export const RECOMMENDATION_SURFACES: RecommendationSurface[] = [
  "home",
  "game_detail",
  "cart",
  "library",
  "search",
  "email",
];

export const reasonLabels: Record<string, string> = {
  KNOWLEDGE_MATCH: "Coincide con tus preferencias iniciales",
  KNOWLEDGE_GENRE: "Coincide con tus generos favoritos",
  KNOWLEDGE_BUDGET: "Esta dentro de tu presupuesto",
  CONTENT_MATCH: "Similar a lo que exploraste",
  COLLABORATIVE_SIGNAL: "Usuarios con gustos similares tambien lo disfrutaron",
  POPULAR_FALLBACK: "Popular en la tienda",
  HYBRID_BLEND: "Mezcla de afinidad, popularidad e historial",
};

export function getRecommendationReason(code: string) {
  return reasonLabels[code] ?? "Recomendación personalizada";
}

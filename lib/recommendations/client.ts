import type { RecommendationItem } from "@/types/recommendations.types";

export async function fetchRecommendations(surface = "home", limit = 12, strategy = "hybrid") {
  const response = await fetch(`/api/recommendations?surface=${surface}&limit=${limit}&strategy=${strategy}`, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("No se pudieron cargar las recomendaciones");
  }

  return (await response.json()) as { requestId: string | null; items: RecommendationItem[] };
}

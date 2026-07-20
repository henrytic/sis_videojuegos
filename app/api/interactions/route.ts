import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import type { InteractionType, Json } from "@/types/database.types";

type Payload = {
  interaction: InteractionType;
  gameId?: string | null;
  productId?: string | null;
  value?: number | null;
  surface?: string | null;
  position?: number | null;
  recommendationRequestId?: string | null;
  context?: Json;
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);

  if (!user) {
    return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  }

  const payload = (await request.json()) as Payload;
  const { data, error } = await supabase.rpc("record_interaction", {
    interaction: payload.interaction,
    target_game_id: payload.gameId ?? null,
    target_product_id: payload.productId ?? null,
    interaction_value: payload.value ?? null,
    interaction_surface: payload.surface ?? null,
    interaction_position: payload.position ?? null,
    rec_request_id: payload.recommendationRequestId ?? null,
    interaction_context: payload.context ?? {},
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ eventId: data });
}

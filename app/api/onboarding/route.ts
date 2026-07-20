import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

type Payload = {
  genreIds?: string[];
  tagIds?: string[];
  platformIds?: string[];
  modeIds?: string[];
  featureIds?: string[];
  preferredMaxMinor?: number;
  preferredLanguageCode?: string;
  prefersDiscounts?: boolean;
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);

  if (!user) {
    return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  }

  const payload = (await request.json()) as Payload;
  const genreIds = [...new Set(payload.genreIds ?? [])].slice(0, 12);
  const tagIds = [...new Set(payload.tagIds ?? [])].slice(0, 18);
  const platformIds = [...new Set(payload.platformIds ?? [])].slice(0, 8);
  const modeIds = [...new Set(payload.modeIds ?? [])].slice(0, 10);
  const featureIds = [...new Set(payload.featureIds ?? [])].slice(0, 10);
  if (genreIds.length + tagIds.length + platformIds.length + modeIds.length + featureIds.length < 3) {
    return NextResponse.json({ error: "MINIMUM_THREE_SIGNALS" }, { status: 400 });
  }

  const atomic=await supabase.rpc("save_onboarding_preferences",{genre_ids:genreIds,tag_ids:tagIds,platform_ids:platformIds,mode_ids:modeIds,feature_ids:featureIds,preferred_max_price_minor:Math.max(0,payload.preferredMaxMinor??0),preferred_language:payload.preferredLanguageCode??"es",prefers_discounted_games:payload.prefersDiscounts??true});
  if(!atomic.error)return NextResponse.json({ok:true,preferenceCount:atomic.data});
  if(atomic.error.code!=="PGRST202"&&atomic.error.code!=="42883")return NextResponse.json({error:atomic.error.message},{status:400});

  const operations = [
    supabase.from("user_preferred_genres").delete().eq("user_id", user.id),
    supabase.from("user_preferred_tags").delete().eq("user_id", user.id),
    supabase.from("user_platforms").delete().eq("user_id", user.id),
    supabase.from("user_preferred_modes").delete().eq("user_id", user.id),
    supabase.from("user_preferred_features").delete().eq("user_id", user.id),
  ];

  const cleanup = await Promise.all(operations);
  const cleanupError = cleanup.find((result) => result.error)?.error;
  if (cleanupError) {
    return NextResponse.json({ error: cleanupError.message }, { status: 400 });
  }

  const inserts = [];

  if (genreIds.length) {
    inserts.push(
      supabase.from("user_preferred_genres").insert(
        genreIds.map((genreId) => ({
          user_id: user.id,
          genre_id: genreId,
          preference_weight: 1,
        })),
      ),
    );
  }

  if (tagIds.length) {
    inserts.push(
      supabase.from("user_preferred_tags").insert(
        tagIds.map((tagId) => ({
          user_id: user.id,
          tag_id: tagId,
          preference_weight: 1,
        })),
      ),
    );
  }

  if (platformIds.length) {
    inserts.push(
      supabase.from("user_platforms").insert(
        platformIds.map((platformId, index) => ({
          user_id: user.id,
          platform_id: platformId,
          is_primary: index === 0,
        })),
      ),
    );
  }

  if (modeIds.length) inserts.push(supabase.from("user_preferred_modes").insert(modeIds.map(modeId => ({ user_id:user.id, mode_id:modeId, preference_weight:1 }))));
  if (featureIds.length) inserts.push(supabase.from("user_preferred_features").insert(featureIds.map(featureId => ({ user_id:user.id, feature_id:featureId, preference_weight:1 }))));

  inserts.push(
    supabase.from("user_price_preferences").upsert({
      user_id: user.id,
      currency_code: "PEN",
      preferred_min_minor: 0,
      preferred_max_minor: Math.max(0, payload.preferredMaxMinor ?? 0),
      prefers_discounts: payload.prefersDiscounts ?? true,
    }),
  );
  inserts.push(supabase.from("user_private_profiles").update({ preferred_language_code: payload.preferredLanguageCode ?? "es" }).eq("user_id", user.id));

  const results = await Promise.all(inserts);
  const error = results.find((result) => result.error)?.error;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}

import type { SupabaseClient, User } from "@supabase/supabase-js";

export async function getCurrentUser(supabase: SupabaseClient): Promise<User | null> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    return user;
  } catch {
    return null;
  }
}

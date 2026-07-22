import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type RegisterBody = {
  email?: string;
  password?: string;
  displayName?: string;
  birthDate?: string;
  termsAccepted?: boolean;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as RegisterBody | null;
  const email = body?.email?.trim().toLowerCase() ?? "";
  const password = body?.password ?? "";
  const displayName = body?.displayName?.trim() ?? "";
  const birthDate = body?.birthDate?.trim() || null;

  if (!EMAIL_PATTERN.test(email) || email.length > 254) return response({ error: "invalid_email" }, 400);
  if (password.length < 8 || password.length > 128) return response({ error: "invalid_password" }, 400);
  if (displayName.length < 2 || displayName.length > 60) return response({ error: "invalid_display_name" }, 400);
  if (!body?.termsAccepted) return response({ error: "terms_required" }, 400);
  if (birthDate && !isValidBirthDate(birthDate)) {
    return response({ error: "invalid_birth_date" }, 400);
  }

  try {
    if (await emailAlreadyExists(email)) return response({ error: "email_in_use" }, 409);

    const supabase = await createClient();
    const callbackUrl = new URL("/auth/callback", new URL(request.url).origin);
    callbackUrl.searchParams.set("next", "/onboarding");
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: callbackUrl.toString(),
        data: {
          display_name: displayName,
          country_code: "PE",
          language_code: "es",
          currency_code: "PEN",
          birth_date: birthDate,
          terms_accepted: true,
        },
      },
    });

    if (error) {
      const code = registrationErrorCode(error.code);
      const status = code === "email_in_use" ? 409 : code.includes("rate_limit") ? 429 : 400;
      return response({ error: code }, status);
    }
    // Un registro repetido puede llegar ofuscado y sin identidades.
    if (!data.user || data.user.identities?.length === 0) return response({ error: "email_in_use" }, 409);
    return response({ ok: true, confirmationRequired: !data.session }, 201);
  } catch (error) {
    console.error("Registration failed", error);
    return response({ error: "registration_unavailable" }, 500);
  }
}

async function emailAlreadyExists(email: string) {
  const admin = createAdminClient();
  const perPage = 1000;
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    if (data.users.some((user) => user.email?.trim().toLowerCase() === email)) return true;
    if (data.users.length < perPage) return false;
  }
}

function registrationErrorCode(code?: string) {
  switch (code) {
    case "email_address_not_authorized": return "confirmation_email_unavailable";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit": return code;
    case "user_already_exists":
    case "email_exists": return "email_in_use";
    case "weak_password": return "invalid_password";
    default: return "registration_failed";
  }
}

function isValidBirthDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value > new Date().toISOString().slice(0, 10)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function response(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff" } });
}

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const { email } = await request.json().catch(() => ({})) as { email?: string };
  if (email && email.length <= 254) {
    const supabase = await createClient();
    const callbackUrl = new URL("/auth/callback", new URL(request.url).origin);
    callbackUrl.searchParams.set("next", "/onboarding");
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: callbackUrl.toString() },
    });
    if (error?.code === "email_address_not_authorized") {
      return NextResponse.json(
        { error: "confirmation_email_unavailable", message: "El servidor SMTP no está configurado para enviar a este correo." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error?.code === "over_email_send_rate_limit" || error?.code === "over_request_rate_limit") {
      return NextResponse.json(
        { error: error.code, message: "Se alcanzó el límite temporal de correos. Espera unos minutos." },
        { status: 429, headers: { "Cache-Control": "no-store" } },
      );
    }
  }
  return NextResponse.json(
    { ok: true, message: "Si la cuenta requiere confirmación, enviaremos un nuevo enlace." },
    { headers: { "Cache-Control": "no-store" } },
  );
}

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { commerceError, UUID_PATTERN } from "@/lib/commerce/errors";

const outcomes: Record<string, "success" | "declined" | "error"> = {
  "4242424242424242": "success",
  "4000000000000002": "declined",
  "4000000000000119": "error",
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);
  if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const body = await request.json().catch(()=>({})) as { cardNumber?: string; expiry?: string; cvv?: string; billingName?: string; idempotencyKey?: string };
  const cardNumber = (body.cardNumber ?? "").replace(/\D/g, "");
  const outcome = outcomes[cardNumber];
  if (!outcome || !validFutureExpiry(body.expiry) || !/^\d{3,4}$/.test(body.cvv ?? "") || !UUID_PATTERN.test(body.idempotencyKey??"") || (body.billingName?.trim().length??0)>120) {
    return NextResponse.json({ error: "Usa una tarjeta ficticia documentada y completa los campos." }, { status: 400 });
  }
  const { data, error } = await supabase.rpc("checkout_simulated", {
    checkout_idempotency_key: body.idempotencyKey,
    billing_email: user.email ?? "demo@henrytic.local",
    billing_name: body.billingName?.trim() || "Jugador HENRYTIC",
    simulation_outcome: outcome,
  });
  if (error) return NextResponse.json({ error: commerceError(error.message) }, { status: 400 });
  return NextResponse.json(data, { status: outcome === "success" ? 200 : 402 });
}

function validFutureExpiry(value?:string){const match=/^(0[1-9]|1[0-2])\/(\d{2})$/.exec(value??"");if(!match)return false;const month=Number(match[1]),year=2000+Number(match[2]);const now=new Date();return year>now.getFullYear()||(year===now.getFullYear()&&month>=now.getMonth()+1);}

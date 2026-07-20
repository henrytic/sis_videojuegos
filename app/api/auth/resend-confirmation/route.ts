import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request:Request){const {email}=await request.json().catch(()=>({})) as {email?:string};if(email&&email.length<=254){const supabase=await createClient();await supabase.auth.resend({type:"signup",email:email.trim().toLowerCase(),options:{emailRedirectTo:`${new URL(request.url).origin}/auth/callback?next=/onboarding`}});}return NextResponse.json({ok:true,message:"Si la cuenta requiere confirmación, enviaremos un nuevo enlace."},{headers:{"Cache-Control":"no-store"}});}

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request:Request){
  const body=await request.json().catch(()=>null) as {email?:string;password?:string;next?:string}|null;
  const email=body?.email?.trim().toLowerCase();const password=body?.password??"";
  if(!email||email.length>254||password.length<6||password.length>128)return response({error:"invalid_credentials"},400);
  const supabase=await createClient();const {data,error}=await supabase.auth.signInWithPassword({email,password});
  if(error||!data.user)return response({error:error?.code==="email_not_confirmed"?"email_not_confirmed":error?.code==="over_request_rate_limit"?"over_request_rate_limit":"invalid_credentials"},401);
  const {data:context,error:contextError}=await supabase.rpc("get_my_account_context");
  let account=Array.isArray(context)?context[0]:context;
  if(contextError){
    const [status,...preferences]=await Promise.all([
      supabase.from("user_account_status").select("state").eq("user_id",data.user.id).maybeSingle(),
      ...["user_preferred_genres","user_preferred_tags","user_platforms","user_preferred_modes","user_preferred_features"].map(table=>supabase.from(table).select("*",{count:"exact",head:true}).eq("user_id",data.user.id)),
    ]);
    account={account_state:status.data?.state??"active",onboarding_completed:false,preference_count:preferences.reduce((sum,item)=>sum+(item.count??0),0)};
  }
  if(account?.account_state&&account.account_state!=="active"){await supabase.auth.signOut();return response({error:"account_inactive"},403);}
  const requestedNext=body?.next?.startsWith("/")&&!body.next.startsWith("//")?body.next:"/recomendaciones";
  return response({ok:true,next:Number(account?.preference_count)>=3?requestedNext:"/onboarding"});
}

function response(body:unknown,status=200){return NextResponse.json(body,{status,headers:{"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"}});}

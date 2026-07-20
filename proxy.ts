import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  if(request.nextUrl.pathname.startsWith("/api/")&&!['GET','HEAD','OPTIONS'].includes(request.method)){
    const origin=request.headers.get("origin");
    const requestHost=request.headers.get("x-forwarded-host")??request.headers.get("host");
    if(origin&&requestHost&&new URL(origin).host!==requestHost)return NextResponse.json({error:"INVALID_ORIGIN"},{status:403});
  }
  let response = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  try {
    const {data:{user}}=await supabase.auth.getUser();
    const protectedPaths=["/biblioteca","/carrito","/checkout","/pedidos","/perfil","/recomendaciones","/wishlist"];
    if(user&&protectedPaths.some(path=>request.nextUrl.pathname===path||request.nextUrl.pathname.startsWith(`${path}/`))){
      const {data:context,error:contextError}=await supabase.rpc("get_my_account_context");
      const account=Array.isArray(context)?context[0]:context;
      let total=Number(account?.preference_count??0);
      if(contextError){const tables=["user_preferred_genres","user_preferred_tags","user_platforms","user_preferred_modes","user_preferred_features"];const counts=await Promise.all(tables.map(table=>supabase.from(table).select("*",{count:"exact",head:true}).eq("user_id",user.id)));total=counts.reduce((sum,result)=>sum+(result.count??0),0);}
      if(account?.account_state&&account.account_state!=="active"){await supabase.auth.signOut();return NextResponse.redirect(new URL("/login?error=account_inactive",request.url));}
      if(total<3)return NextResponse.redirect(new URL("/onboarding",request.url));
    }
  } catch {
    return response;
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};

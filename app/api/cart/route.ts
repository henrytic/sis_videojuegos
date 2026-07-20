import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { commerceError, UUID_PATTERN } from "@/lib/commerce/errors";

export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);
  if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const { productId } = await request.json().catch(()=>({})) as { productId?: string };
  if (!productId||!UUID_PATTERN.test(productId)) return NextResponse.json({ error: "PRODUCT_REQUIRED" }, { status: 400 });
  const { data, error } = await supabase.rpc("add_product_to_cart", { target_product_id: productId });
  if (error) return NextResponse.json({ error: commerceError(error.message) }, { status: 400 });
  const {data:product}=await supabase.from("products").select("primary_game_id").eq("id",productId).single();
  if(product?.primary_game_id)await supabase.rpc("record_interaction",{interaction:"cart_add",target_game_id:product.primary_game_id,target_product_id:productId,interaction_surface:"cart",interaction_context:{cart_id:data}});
  return NextResponse.json({ cartId: data });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const user = await getCurrentUser(supabase);
  if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const { cartItemId } = await request.json().catch(()=>({})) as { cartItemId?: string };
  if (!cartItemId||!UUID_PATTERN.test(cartItemId)) return NextResponse.json({ error: "ITEM_REQUIRED" }, { status: 400 });
  const {data:item}=await supabase.from("cart_items").select("product_id,products(primary_game_id)").eq("id",cartItemId).maybeSingle();
  const { data, error } = await supabase.rpc("remove_cart_item", { target_cart_item_id: cartItemId });
  if (error) return NextResponse.json({ error: commerceError(error.message) }, { status: 400 });
  const productValue=item?.products as unknown;const product=(Array.isArray(productValue)?productValue[0]:productValue) as {primary_game_id?:string}|null;
  if(data&&product?.primary_game_id)await supabase.rpc("record_interaction",{interaction:"cart_remove",target_game_id:product.primary_game_id,target_product_id:item?.product_id,interaction_surface:"cart",interaction_context:{}});
  return NextResponse.json({ removed: data });
}

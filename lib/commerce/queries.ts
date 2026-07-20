import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/supabase/auth";

export type CartLine = {
  id: string;
  quantity: number;
  productId: string;
  gameId: string | null;
  name: string;
  slug: string | null;
  coverPath: string | null;
  unitPriceMinor: number;
};

export async function getActiveCart() {
  const supabase = await createClient();
  const user=await getCurrentUser(supabase);
  const empty={ id: null, currency: "PEN", lines: [] as CartLine[], totalMinor: 0, error: null as string|null };
  if(!user)return {...empty,error:"AUTH_REQUIRED"};
  const rpc=await supabase.rpc("get_my_active_cart");
  if(!rpc.error){
    const rows=(rpc.data??[]) as {cart_id:string;cart_item_id:string;product_id:string;game_id:string|null;product_name:string;game_slug:string|null;cover_path:string|null;quantity:number;unit_price_minor:number;currency_code:string}[];
    if(!rows.length)return empty;
    const lines=rows.map(row=>({id:row.cart_item_id,quantity:row.quantity,productId:row.product_id,gameId:row.game_id,name:row.product_name,slug:row.game_slug,coverPath:row.cover_path,unitPriceMinor:Number(row.unit_price_minor)}));
    return {id:rows[0].cart_id,currency:rows[0].currency_code,lines,totalMinor:lines.reduce((sum,line)=>sum+line.unitPriceMinor*line.quantity,0),error:null};
  }
  if(rpc.error.code!=="PGRST202"&&rpc.error.code!=="42883")console.error("CART_RPC_FAILED",rpc.error.code);
  const { data: cart,error:cartError } = await supabase.from("carts").select("id,currency_code").eq("user_id",user.id).eq("status", "active").maybeSingle();
  if(cartError){console.error("CART_LOOKUP_FAILED",cartError.code);return {...empty,error:"No pudimos cargar tu carrito."};}
  if (!cart) return empty;

  const { data,error:itemsError } = await supabase
    .from("cart_items")
    .select("id,quantity,product_id,product:products!cart_items_product_id_fkey(id,name,slug,primary_game_id,game:games!products_primary_game_id_fkey(slug,cover_path),prices:regional_prices!regional_prices_product_id_fkey(amount_minor,country_code,currency_code,is_active))")
    .eq("cart_id", cart.id);
  if(itemsError){console.error("CART_ITEMS_FAILED",itemsError.code);return {...empty,id:cart.id,currency:cart.currency_code,error:"No pudimos cargar los productos del carrito."};}

  const lines: CartLine[] = (data ?? []).flatMap((raw) => {
    const productValue = raw.product as unknown;
    const product = (Array.isArray(productValue) ? productValue[0] : productValue) as {
      id: string; name: string; slug: string; primary_game_id: string | null;
      game: { slug: string; cover_path: string | null } | { slug: string; cover_path: string | null }[] | null;
      prices: { amount_minor: number; country_code: string; currency_code: string; is_active: boolean }[];
    } | null;
    if (!product) return [];
    const game = Array.isArray(product.game) ? product.game[0] : product.game;
    const price = product.prices?.find((p) => p.country_code === "PE" && p.currency_code === "PEN" && p.is_active);
    if (!price) return [];
    return [{ id: raw.id, quantity: raw.quantity, productId: product.id, gameId: product.primary_game_id,
      name: product.name, slug: game?.slug ?? null, coverPath: game?.cover_path ?? null, unitPriceMinor: Number(price.amount_minor) }];
  });
  return { id: cart.id, currency: cart.currency_code, lines,
    totalMinor: lines.reduce((sum, line) => sum + line.unitPriceMinor * line.quantity, 0),error:null };
}

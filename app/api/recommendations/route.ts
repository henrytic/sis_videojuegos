import { NextResponse } from "next/server";
import { getRecommendationReason } from "@/lib/recommendations/contracts";
import { getCurrentUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import type { RecommendationItem } from "@/types/recommendations.types";
import type { RecommendationSource, RecommendationSurface } from "@/types/database.types";

type Candidate={id:string;slug:string;default_title:string;short_description:string|null;cover_path:string|null;release_date:string|null;average_rating:number|null;popularity_score:number|null};
type Weighted={game_id:string;[key:string]:unknown};
type Stored={game_id:string;slug:string;title:string;cover_path:string|null;score:number;source:RecommendationSource;reason_code:string|null};
const surfaces:RecommendationSurface[]=["home","game_detail","cart","library","search","email"];

export async function GET(request:Request){
  const url=new URL(request.url);const requested=url.searchParams.get("surface") as RecommendationSurface|null;
  const surface=surfaces.includes(requested as RecommendationSurface)?requested as RecommendationSurface:"home";
  const strategy=url.searchParams.get("strategy")??"hybrid";
  const limit=Math.min(Math.max(Number(url.searchParams.get("limit")??12),1),40);
  const supabase=await createClient();const user=await getCurrentUser(supabase);
  const {data:fallback}=await supabase.rpc("get_recommendations",{requested_surface:surface,result_limit:limit});
  if(!user)return NextResponse.json({requestId:null,items:((fallback??[]) as Stored[]).map((item,index)=>storedItem(item,index,null))});

  const [stored,genres,tags,platforms,modes,features,pricePref,privateProfile,owned,hidden,candidates]=await Promise.all([
    supabase.from("user_recommendations").select("game_id,final_score,collaborative_score,content_score,popularity_score,business_score,source,reason_code,reason_data,games(slug,default_title,cover_path,short_description,release_date,average_rating)").eq("user_id",user.id).eq("surface",surface).gt("expires_at",new Date().toISOString()).order("rank").limit(Math.max(limit,40)),
    supabase.from("user_preferred_genres").select("genre_id,preference_weight").eq("user_id",user.id),
    supabase.from("user_preferred_tags").select("tag_id,preference_weight").eq("user_id",user.id),
    supabase.from("user_platforms").select("platform_id").eq("user_id",user.id),
    supabase.from("user_preferred_modes").select("mode_id,preference_weight").eq("user_id",user.id),
    supabase.from("user_preferred_features").select("feature_id,preference_weight").eq("user_id",user.id),
    supabase.from("user_price_preferences").select("preferred_max_minor,prefers_discounts").eq("user_id",user.id).maybeSingle(),
    supabase.from("user_private_profiles").select("preferred_language_code,country_code").eq("user_id",user.id).maybeSingle(),
    supabase.from("entitlements").select("game_id").eq("user_id",user.id).eq("status","active"),
    supabase.from("interaction_events").select("game_id").eq("user_id",user.id).eq("event_type","hide_recommendation"),
    supabase.from("games").select("id,slug,default_title,short_description,cover_path,release_date,average_rating,popularity_score").eq("status","published").order("popularity_score",{ascending:false}).limit(300),
  ]);
  const excluded=new Set([...(owned.data??[]).map(x=>x.game_id),...(hidden.data??[]).map(x=>x.game_id).filter(Boolean) as string[]]);
  if((stored.data?.length??0)>=limit && strategy!=="knowledge"){
    const scoreKey=strategy==="content"?"content_score":strategy==="collaborative"?"collaborative_score":strategy==="popular"?"popularity_score":"final_score";
    const sorted=[...(stored.data??[])].sort((a,b)=>Number(b[scoreKey as keyof typeof b]??0)-Number(a[scoreKey as keyof typeof a]??0));
    const items=sorted.flatMap((raw,index)=>{const gv=raw.games as unknown;const game=(Array.isArray(gv)?gv[0]:gv) as {slug:string;default_title:string;cover_path:string|null;short_description:string|null;release_date:string|null;average_rating:number|null}|null;if(!game||excluded.has(raw.game_id))return[];const code=strategy==="content"?"CONTENT_MATCH":strategy==="collaborative"?"COLLABORATIVE_SIGNAL":strategy==="popular"?"POPULAR_FALLBACK":raw.reason_code??"HYBRID_BLEND";const source=(strategy==="content"?"content":strategy==="collaborative"?"collaborative":strategy==="popular"?"popular":raw.source) as RecommendationSource;return[{gameId:raw.game_id,slug:game.slug,title:game.default_title,coverPath:game.cover_path,shortDescription:game.short_description,releaseDate:game.release_date,averageRating:game.average_rating,score:Number(raw[scoreKey as keyof typeof raw]??0),source,reasonCode:code,reason:getRecommendationReason(code),position:index+1} satisfies RecommendationItem]});
    if(items.length>=limit)return persistResponse(supabase,user.id,surface,items.slice(0,limit),"offline-hybrid-v1");
  }

  const rows=(candidates.data??[]) as Candidate[];const ids=rows.map(x=>x.id);
  const [gameGenres,gameTags,gamePlatforms,gameModes,gameFeatures,gameLanguages,products]=await Promise.all([
    supabase.from("game_genres").select("game_id,genre_id,weight").in("game_id",ids),supabase.from("game_tags").select("game_id,tag_id,relevance").in("game_id",ids),supabase.from("game_platforms").select("game_id,platform_id").in("game_id",ids),supabase.from("game_mode_assignments").select("game_id,mode_id").in("game_id",ids),supabase.from("game_feature_assignments").select("game_id,feature_id").in("game_id",ids),supabase.from("game_languages").select("game_id,language_code").in("game_id",ids),supabase.from("products").select("primary_game_id,regional_prices(amount_minor,compare_at_amount_minor,country_code,currency_code,is_active)").in("primary_game_id",ids).eq("status","active")]);
  const prefs={genre:weights(genres.data??[],"genre_id","preference_weight"),tag:weights(tags.data??[],"tag_id","preference_weight"),platform:new Map((platforms.data??[]).map(x=>[x.platform_id,1])),mode:weights(modes.data??[],"mode_id","preference_weight"),feature:weights(features.data??[],"feature_id","preference_weight")};
  const assignments={genre:group(gameGenres.data??[],"genre_id","weight"),tag:group(gameTags.data??[],"tag_id","relevance"),platform:group(gamePlatforms.data??[],"platform_id"),mode:group(gameModes.data??[],"mode_id"),feature:group(gameFeatures.data??[],"feature_id")};
  const langByGame=group(gameLanguages.data??[],"language_code");const priceByGame=new Map<string,{amount:number;discount:boolean}>();
  for(const p of products.data??[]){const prices=p.regional_prices as unknown as {amount_minor:number;compare_at_amount_minor:number|null;country_code:string;currency_code:string;is_active:boolean}[];const price=prices?.find(x=>x.country_code==="PE"&&x.currency_code==="PEN"&&x.is_active);if(p.primary_game_id&&price)priceByGame.set(p.primary_game_id,{amount:Number(price.amount_minor),discount:Number(price.compare_at_amount_minor??0)>Number(price.amount_minor)});}
  const max=Number(pricePref.data?.preferred_max_minor??0);const language=privateProfile.data?.preferred_language_code??"es";
  const ranked=rows.filter(game=>!excluded.has(game.id)).filter(game=>{const price=priceByGame.get(game.id);return(!max||!price||price.amount<=max)&&(!(langByGame.get(game.id)?.length)||langByGame.get(game.id)!.some(x=>x.id===language));}).map(game=>{
    const match=(kind:keyof typeof prefs)=>sumMatches(assignments[kind].get(game.id)??[],prefs[kind]);const genre=match("genre"),tag=match("tag"),platform=match("platform"),mode=match("mode"),feature=match("feature");const discount=pricePref.data?.prefers_discounts&&priceByGame.get(game.id)?.discount?1:0;const knowledge=genre*2.2+tag*1.6+platform*2+mode*1.3+feature+discount;const popularity=Math.log1p(Math.max(0,Number(game.popularity_score??0)))/4;return{game,score:knowledge*.9+popularity,reasonCode:knowledge>0?genre>0?"KNOWLEDGE_GENRE":"KNOWLEDGE_MATCH":"POPULAR_FALLBACK",source:(knowledge>0?"knowledge_based":"popular") as RecommendationSource};}).sort((a,b)=>b.score-a.score).slice(0,limit);
  const items=ranked.map((x,index)=>({gameId:x.game.id,slug:x.game.slug,title:x.game.default_title,shortDescription:x.game.short_description,coverPath:x.game.cover_path,releaseDate:x.game.release_date,averageRating:x.game.average_rating,score:x.score,source:x.source,reasonCode:x.reasonCode,reason:getRecommendationReason(x.reasonCode),position:index+1}));
  return persistResponse(supabase,user.id,surface,items,"knowledge-online-v1");
}

function weights(rows:Record<string,unknown>[],id:string,w:string){return new Map(rows.map(x=>[String(x[id]),Number(x[w]??1)]));}
function group(rows:Weighted[],id:string,w?:string){const out=new Map<string,{id:string;weight:number}[]>();for(const row of rows){const list=out.get(row.game_id)??[];list.push({id:String(row[id]),weight:Number(w?row[w]??1:1)});out.set(row.game_id,list);}return out;}
function sumMatches(items:{id:string;weight:number}[],prefs:Map<string,number>){return items.reduce((sum,x)=>sum+(prefs.get(x.id)??0)*x.weight,0);}
function storedItem(item:Stored,index:number,requestId:string|null):RecommendationItem{const code=item.reason_code??"POPULAR_FALLBACK";return{gameId:item.game_id,slug:item.slug,title:item.title,coverPath:item.cover_path,score:Number(item.score??0),source:item.source,reasonCode:code,reason:getRecommendationReason(code),requestId,position:index+1};}
async function persistResponse(supabase:Awaited<ReturnType<typeof createClient>>,userId:string,surface:RecommendationSurface,items:RecommendationItem[],version:string){const {data:req}=await supabase.from("recommendation_requests").insert({user_id:userId,surface,model_version:version,context:{weights:{knowledge:.35,content:.30,collaborative:.25,popularity:.10}}}).select("id").single();const requestId=req?.id??null;if(requestId&&items.length)await supabase.from("recommendation_impressions").insert(items.map((x,i)=>({request_id:requestId,user_id:userId,game_id:x.gameId,rank:i+1,score:x.score,source:x.source,reason_code:x.reasonCode})));return NextResponse.json({requestId,items:items.map((x,i)=>({...x,requestId,position:i+1}))});}

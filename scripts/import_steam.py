"""Resumable Steam catalog importer for the academic demo.

Uses the documented IStoreService list endpoint and the public store detail
response for enrichment. Run a small sample first; do not expose the key.
"""
from __future__ import annotations
from pathlib import Path
from dotenv import load_dotenv
load_dotenv(dotenv_path=Path(__file__).resolve().parent.parent / ".env.local")

import argparse, hashlib, json, os, re, time
from datetime import datetime, timezone

from typing import Any
import requests
from common import rest

STEAM_LIST = "https://api.steampowered.com/IStoreService/GetAppList/v1/"
STEAM_DETAIL = "https://store.steampowered.com/api/appdetails"
CACHE = Path(".cache/steam")

def slugify(value: str) -> str:
    clean = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return clean[:90] or "steam-game"

def get_json(url: str, params: dict[str, Any], attempts: int = 5) -> Any:
    delay = 1.0
    for attempt in range(attempts):
        response = requests.get(url, params=params, timeout=45, headers={"User-Agent":"HENRYTIC-STORE-GAME/academic"})
        if response.status_code == 429 or response.status_code >= 500:
            time.sleep(delay); delay *= 2; continue
        response.raise_for_status(); return response.json()
    raise RuntimeError(f"Steam no respondió después de {attempts} intentos")

def discover(key: str, scan_limit: int, cursor: int = 0) -> list[dict[str, Any]]:
    found=[]
    while len(found)<scan_limit:
        payload=get_json(STEAM_LIST,{"key":key,"include_games":"true","include_dlc":"false","include_software":"false","include_videos":"false","include_hardware":"false","last_appid":cursor,"max_results":min(50000,scan_limit-len(found))})
        apps=payload.get("response",{}).get("apps",[])
        if not apps: break
        found.extend(apps);cursor=int(apps[-1]["appid"])
        if not payload.get("response",{}).get("have_more_results"):break
    return found[:scan_limit]

def details(appid: int, delay: float) -> dict[str, Any] | None:
    CACHE.mkdir(parents=True,exist_ok=True);path=CACHE/f"{appid}.json"
    if path.exists(): payload=json.loads(path.read_text(encoding="utf-8"))
    else:
        payload=get_json(STEAM_DETAIL,{"appids":appid,"cc":"pe","l":"spanish"});path.write_text(json.dumps(payload,ensure_ascii=False),encoding="utf-8");time.sleep(delay)
    entry=payload.get(str(appid),{});return entry.get("data") if entry.get("success") else None

def reference(table: str, name: str) -> str:
    slug=slugify(name);existing=rest("GET",table,params={"slug":f"eq.{slug}","select":"id","limit":"1"})
    if existing:return existing[0]["id"]
    return rest("POST",table,payload={"slug":slug,"name":name,"is_active":True},prefer="return=representation")[0]["id"]

def upsert_named(table: str, key: str, value: str, payload: dict[str, Any]) -> dict[str, Any]:
    existing=rest("GET",table,params={key:f"eq.{value}","select":"id","limit":"1"})
    if existing:
        return rest("PATCH",table,params={"id":f"eq.{existing[0]['id']}"},payload=payload)[0]
    return rest("POST",table,payload=payload)[0]

def relevance(data: dict[str, Any]) -> int:
    rec=int(data.get("recommendations",{}).get("total",0));achievements=int(data.get("achievements",{}).get("total",0));
    return rec*10+achievements+(1000 if data.get("is_free") else 0)

def import_game(appid: int, data: dict[str, Any]) -> None:
    title=(data.get("name") or "").strip();description=re.sub("<[^>]+>"," ",data.get("detailed_description") or "")
    if data.get("type")!="game" or not title or not data.get("header_image") or len(description)<40: raise ValueError("INCOMPLETE_OR_NOT_GAME")
    slug=f"{slugify(title)}-{appid}";raw_hash=hashlib.sha256(json.dumps(data,sort_keys=True).encode()).hexdigest();release=data.get("release_date",{}).get("date") or None
    if release and not re.fullmatch(r"\d{4}-\d{2}-\d{2}",release):release=None
    game_payload={"slug":slug,"default_title":title,"short_description":data.get("short_description"),"description":description,"status":"published","release_date":release,"free_to_play":bool(data.get("is_free")),"mature_content":str(data.get("required_age","0")) not in ("0",""),"cover_path":data.get("header_image"),"popularity_score":relevance(data),"metadata":{"steam_appid":appid,"steam":True,"website":data.get("website")}}
    game=upsert_named("games","slug",slug,game_payload);game_id=game["id"]
    rest("POST","game_regions",params={"on_conflict":"game_id,country_code"},payload={"game_id":game_id,"country_code":"PE","is_available":True},prefer="resolution=merge-duplicates,return=minimal")
    for genre in data.get("genres",[]):
        genre_id=reference("genres",genre["description"]);rest("POST","game_genres",payload={"game_id":game_id,"genre_id":genre_id,"weight":1},prefer="resolution=merge-duplicates,return=minimal")
    for category in data.get("categories",[])[:20]:
        tag_id=reference("tags",category["description"]);rest("POST","game_tags",payload={"game_id":game_id,"tag_id":tag_id,"relevance":1},prefer="resolution=merge-duplicates,return=minimal")
    mode_by_id={1:"Multijugador",2:"Un jugador",9:"Cooperativo",24:"Pantalla compartida",36:"PvP en línea",37:"PvP en pantalla compartida",38:"Cooperativo en línea",39:"Cooperativo en pantalla compartida",49:"PvP"}
    for category in data.get("categories",[])[:30]:
        raw_name=category.get("description","").strip();category_id=int(category["id"]) if str(category.get("id","")).isdigit() else None;mode_name=mode_by_id.get(category_id)
        if mode_name:
            mode_id=reference("game_modes",mode_name);rest("POST","game_mode_assignments",payload={"game_id":game_id,"mode_id":mode_id},prefer="resolution=merge-duplicates,return=minimal")
        elif raw_name:
            feature_id=reference("game_features_catalog",raw_name);rest("POST","game_feature_assignments",payload={"game_id":game_id,"feature_id":feature_id},prefer="resolution=merge-duplicates,return=minimal")
    for role,field in (("developer","developers"),("publisher","publishers")):
        for company_name in data.get(field,[])[:10]:
            company_id=reference("companies",company_name);rest("POST","game_companies",payload={"game_id":game_id,"company_id":company_id,"role":role,"is_primary":True},prefer="resolution=merge-duplicates,return=minimal")
    platform_ids=[]
    for platform_slug,enabled in (data.get("platforms") or {}).items():
        if enabled:
            platform_name={"windows":"Windows","mac":"macOS","linux":"Linux"}.get(platform_slug,platform_slug.title());platform_id=reference("platforms",platform_name);platform_ids.append(platform_id)
            rest("POST","game_platforms",payload={"game_id":game_id,"platform_id":platform_id},prefer="resolution=merge-duplicates,return=minimal")
    language_map={"spanish":"es","español":"es","english":"en","inglés":"en","french":"fr","francés":"fr","german":"de","alemán":"de","italian":"it","italiano":"it","portuguese":"pt","portugués":"pt"}
    supported=re.sub("<[^>]+>","",data.get("supported_languages") or "")
    for raw_language in supported.split(","):
        name=raw_language.replace("*","").strip();code=language_map.get(name.lower())
        if not code:continue
        rest("POST","languages",params={"on_conflict":"code"},payload={"code":code,"name":name,"native_name":name,"is_active":True},prefer="resolution=merge-duplicates,return=minimal")
        rest("POST","game_languages",payload={"game_id":game_id,"language_code":code,"localization_level":"interface"},prefer="resolution=merge-duplicates,return=minimal")
    media=[{"game_id":game_id,"media_type":"screenshot","external_url":x["path_full"],"sort_order":i} for i,x in enumerate(data.get("screenshots",[])[:8])]
    media += [{"game_id":game_id,"media_type":"trailer","external_url":x.get("webm",{}).get("max") or x.get("mp4",{}).get("max"),"thumbnail_path":x.get("thumbnail"),"sort_order":i} for i,x in enumerate(data.get("movies",[])[:2])]
    media=[x for x in media if x["external_url"]]
    rest("DELETE","game_media",params={"game_id":f"eq.{game_id}"},prefer="return=minimal")
    if media:rest("POST","game_media",payload=media,prefer="return=minimal")
    sku=f"STEAM-DEMO-{appid}";product=upsert_named("products","sku",sku,{"sku":sku,"slug":slug,"name":title,"primary_game_id":game_id,"product_type":"base_game","status":"active","fulfillment_type":"entitlement","metadata":{"academic_simulation":True,"steam_appid":appid}})
    rest("POST","product_games",payload={"product_id":product["id"],"game_id":game_id,"quantity":1,"is_primary":True},prefer="resolution=merge-duplicates,return=minimal")
    rest("POST","product_regions",params={"on_conflict":"product_id,country_code"},payload={"product_id":product["id"],"country_code":"PE","is_available":True,"purchase_limit":1},prefer="resolution=merge-duplicates,return=minimal")
    for platform_id in platform_ids:rest("POST","product_platforms",payload={"product_id":product["id"],"platform_id":platform_id},prefer="resolution=merge-duplicates,return=minimal")
    requirements=data.get("pc_requirements") if isinstance(data.get("pc_requirements"),dict) else {}
    windows_id=next((x for x in platform_ids if x==reference("platforms","Windows")),None) if data.get("platforms",{}).get("windows") else None
    if windows_id:
        for level in ("minimum","recommended"):
            notes=re.sub("<[^>]+>"," ",requirements.get(level) or "").strip()
            if notes:rest("POST","game_system_requirements",params={"on_conflict":"game_id,platform_id,requirement_level"},payload={"game_id":game_id,"platform_id":windows_id,"requirement_level":level,"additional_notes":notes},prefer="resolution=merge-duplicates,return=minimal")
    price=data.get("price_overview",{});amount=int(price.get("final") or (0 if data.get("is_free") else 4999+(appid%20)*500));compare=int(price.get("initial") or amount)
    rest("POST","regional_prices",params={"on_conflict":"product_id,country_code,currency_code"},payload={"product_id":product["id"],"country_code":"PE","currency_code":"PEN","amount_minor":amount,"compare_at_amount_minor":max(amount,compare),"tax_included":True,"is_active":True},prefer="resolution=merge-duplicates,return=minimal")
    rest("POST","steam_game_sources",params={"on_conflict":"steam_appid"},payload={"steam_appid":appid,"game_id":game_id,"app_type":"game","sync_status":"synced","last_synced_at":datetime.now(timezone.utc).isoformat(),"raw_hash":raw_hash,"metadata":{"relevance":relevance(data)}},prefer="resolution=merge-duplicates,return=minimal")

def main() -> None:
    parser=argparse.ArgumentParser();parser.add_argument("--limit",type=int,default=500);parser.add_argument("--scan-limit",type=int,default=1500);parser.add_argument("--delay",type=float,default=.25);args=parser.parse_args()
    if not 1<=args.limit<=10000:raise SystemExit("--limit debe estar entre 1 y 10000")
    key=os.environ.get("STEAM_WEB_API_KEY");
    if not key:raise SystemExit("Define STEAM_WEB_API_KEY solo en el entorno del servidor")
    run=rest("POST","steam_import_runs",payload={"requested_limit":args.limit,"metadata":{"scan_limit":args.scan_limit}},prefer="return=representation")[0]
    imported=skipped=failed=0
    try:
        enriched=[]
        for app in discover(key,max(args.limit,args.scan_limit)):
            try:
                print(f"Descargando appid: {app['appid']}")
                data=details(int(app["appid"]),args.delay)
                if data and data.get("type")=="game":enriched.append((relevance(data),int(app["appid"]),data))
                else:skipped+=1
            except Exception:failed+=1
        for _,appid,data in sorted(enriched,reverse=True)[:args.limit]:
            try:import_game(appid,data);imported+=1
            except ValueError:skipped+=1
            except Exception as exc:
                failed+=1;rest("POST","steam_game_sources",params={"on_conflict":"steam_appid"},payload={"steam_appid":appid,"sync_status":"failed","last_error":str(exc)[:500]},prefer="resolution=merge-duplicates,return=minimal")
        rest("PATCH","steam_import_runs",params={"id":f"eq.{run['id']}"},payload={"status":"succeeded","discovered_count":len(enriched),"imported_count":imported,"skipped_count":skipped,"failed_count":failed,"finished_at":datetime.now(timezone.utc).isoformat()},prefer="return=minimal")
    except Exception as exc:
        rest("PATCH","steam_import_runs",params={"id":f"eq.{run['id']}"},payload={"status":"failed","error_message":str(exc)[:1000],"finished_at":datetime.now(timezone.utc).isoformat()},prefer="return=minimal");raise
    print(f"Importados={imported} omitidos={skipped} fallidos={failed}")
if __name__=="__main__":main()

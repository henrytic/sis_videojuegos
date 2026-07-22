"""Resumable Steam catalog importer for the academic demo.

Uses the documented IStoreService list endpoint and the public store detail
response for enrichment. Run a small sample first; do not expose the key.
"""
from __future__ import annotations
from pathlib import Path
from dotenv import load_dotenv
load_dotenv(dotenv_path=Path(__file__).resolve().parent.parent / ".env.local")

import argparse, hashlib, json, os, re, threading, time
from datetime import datetime, timezone

from typing import Any
import requests
from common import rest

STEAM_LIST = "https://api.steampowered.com/IStoreService/GetAppList/v1/"
STEAM_DETAIL = "https://store.steampowered.com/api/appdetails"
CACHE = Path(".cache/steam")
REFERENCE_CACHE: dict[str, dict[str, str]] = {}
RATE_LOCK = threading.Lock()
NEXT_REQUEST_AT = 0.0

def slugify(value: str) -> str:
    clean = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return clean[:90] or "steam-game"

def throttle(min_interval: float) -> None:
    global NEXT_REQUEST_AT
    if min_interval<=0:return
    with RATE_LOCK:
        now=time.monotonic();wait=max(0.0,NEXT_REQUEST_AT-now)
        if wait:time.sleep(wait)
        NEXT_REQUEST_AT=max(now,NEXT_REQUEST_AT)+min_interval

def defer_requests(seconds: float) -> None:
    global NEXT_REQUEST_AT
    with RATE_LOCK:NEXT_REQUEST_AT=max(NEXT_REQUEST_AT,time.monotonic()+seconds)

def get_json(url: str, params: dict[str, Any], attempts: int = 5, min_interval: float = 0.0) -> Any:
    delay = 1.0
    for attempt in range(attempts):
        throttle(min_interval)
        response = requests.get(url, params=params, timeout=45, headers={"User-Agent":"HENRYTIC-STORE-GAME/academic"})
        if response.status_code == 429 or response.status_code >= 500:
            retry_after=float(response.headers.get("Retry-After") or 0);cooldown=max(delay,retry_after)
            defer_requests(cooldown);time.sleep(cooldown);delay *= 2;continue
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
        payload=get_json(STEAM_DETAIL,{"appids":appid,"cc":"pe","l":"spanish"},min_interval=delay);path.write_text(json.dumps(payload,ensure_ascii=False),encoding="utf-8")
    entry=payload.get(str(appid),{});return entry.get("data") if entry.get("success") else None

def reference(table: str, name: str) -> str:
    slug=slugify(name)
    if table not in REFERENCE_CACHE:
        rows=rest("GET",table,params={"select":"id,slug","limit":"10000"})
        REFERENCE_CACHE[table]={row["slug"]:row["id"] for row in rows}
    cached=REFERENCE_CACHE[table].get(slug)
    if cached:return cached
    created=rest("POST",table,payload={"slug":slug,"name":name,"is_active":True},prefer="return=representation")[0]["id"]
    REFERENCE_CACHE[table][slug]=created
    return created

def upsert_named(table: str, key: str, value: str, payload: dict[str, Any]) -> dict[str, Any]:
    existing=rest("GET",table,params={key:f"eq.{value}","select":"id","limit":"1"})
    if existing:
        return rest("PATCH",table,params={"id":f"eq.{existing[0]['id']}"},payload=payload)[0]
    return rest("POST",table,payload=payload)[0]

def relevance(data: dict[str, Any]) -> int:
    rec=int(data.get("recommendations",{}).get("total",0));achievements=int(data.get("achievements",{}).get("total",0));
    return rec*10+achievements+(1000 if data.get("is_free") else 0)

def real_price(data: dict[str, Any]) -> tuple[int, int]:
    """Return the actual PE/PEN store price; never fabricate a paid price."""
    if data.get("is_free"):
        return 0, 0
    price=data.get("price_overview")
    if not isinstance(price,dict) or price.get("final") is None:
        raise ValueError("PRICE_UNAVAILABLE_PE")
    currency=str(price.get("currency") or "").upper()
    if currency!="PEN":
        raise ValueError(f"UNEXPECTED_PRICE_CURRENCY_{currency or 'EMPTY'}")
    amount=int(price["final"]);compare=int(price.get("initial") or amount)
    if amount<0 or compare<amount:
        raise ValueError("INVALID_STEAM_PRICE")
    return amount,compare

def import_game(appid: int, data: dict[str, Any], app: dict[str, Any] | None = None) -> None:
    title=(data.get("name") or "").strip();description=re.sub("<[^>]+>"," ",data.get("detailed_description") or "")
    if data.get("type")!="game" or not title or not data.get("header_image") or len(description)<40: raise ValueError("INCOMPLETE_OR_NOT_GAME")
    amount,compare=real_price(data)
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
    rest("POST","regional_prices",params={"on_conflict":"product_id,country_code,currency_code"},payload={"product_id":product["id"],"country_code":"PE","currency_code":"PEN","amount_minor":amount,"compare_at_amount_minor":max(amount,compare),"tax_included":True,"is_active":True},prefer="resolution=merge-duplicates,return=minimal")
    rest("POST","steam_game_sources",params={"on_conflict":"steam_appid"},payload={"steam_appid":appid,"game_id":game_id,"app_type":"game","last_modified":(app or {}).get("last_modified"),"price_change_number":(app or {}).get("price_change_number"),"sync_status":"synced","last_synced_at":datetime.now(timezone.utc).isoformat(),"last_error":None,"raw_hash":raw_hash,"metadata":{"relevance":relevance(data),"price_country":"PE","price_currency":"PEN","price_captured_at":datetime.now(timezone.utc).isoformat()}},prefer="resolution=merge-duplicates,return=minimal")

def main() -> None:
    parser=argparse.ArgumentParser();parser.add_argument("--limit",type=int,default=500);parser.add_argument("--scan-limit",type=int,default=1500);parser.add_argument("--delay",type=float,default=.25);parser.add_argument("--start-appid",type=int,default=0);parser.add_argument("--refresh-existing",action="store_true");args=parser.parse_args()
    if not 1<=args.limit<=10000:raise SystemExit("--limit debe estar entre 1 y 10000")
    if args.scan_limit<args.limit:raise SystemExit("--scan-limit debe ser igual o mayor que --limit")
    if args.start_appid<0:raise SystemExit("--start-appid no puede ser negativo")
    key=os.environ.get("STEAM_WEB_API_KEY");
    if not key:raise SystemExit("Define STEAM_WEB_API_KEY solo en el entorno del servidor")
    print("Conectando con Supabase para registrar la ejecucion...",flush=True)
    run=rest("POST","steam_import_runs",payload={"requested_limit":args.limit,"cursor_appid":args.start_appid or None,"metadata":{"scan_limit":args.scan_limit,"start_appid":args.start_appid,"real_prices_only":True,"refresh_existing":args.refresh_existing}},prefer="return=representation")[0]
    print(f"Ejecucion registrada: {run['id']}",flush=True)
    imported=skipped=failed=0
    try:
        enriched=[]
        existing=set()
        if not args.refresh_existing:
            print("Consultando AppIDs ya sincronizados...",flush=True)
            rows=rest("GET","steam_game_sources",params={"select":"steam_appid","sync_status":"eq.synced","limit":"10000"})
            existing={int(row["steam_appid"]) for row in rows}
        print(f"Solicitando {args.scan_limit} candidatos a Steam desde AppID {args.start_appid}...",flush=True)
        discovered=discover(key,args.scan_limit,args.start_appid)
        for index,app in enumerate(discovered,1):
            try:
                appid=int(app["appid"])
                if appid in existing:
                    skipped+=1;continue
                print(f"[{index}/{len(discovered)}] Descargando appid: {appid}",flush=True)
                data=details(appid,args.delay)
                if data and data.get("type")=="game":
                    real_price(data)
                    enriched.append((relevance(data),appid,data,app))
                else:skipped+=1
            except ValueError:skipped+=1
            except Exception as exc:
                failed+=1;print(f"WARN appid={app.get('appid')} detalle={exc}",flush=True)
            if index%100==0:
                rest("PATCH","steam_import_runs",params={"id":f"eq.{run['id']}"},payload={"cursor_appid":int(app["appid"]),"discovered_count":index,"skipped_count":skipped,"failed_count":failed},prefer="return=minimal")
        for _,appid,data,app in sorted(enriched,reverse=True)[:args.limit]:
            try:import_game(appid,data,app);imported+=1
            except ValueError:skipped+=1
            except Exception as exc:
                failed+=1;rest("POST","steam_game_sources",params={"on_conflict":"steam_appid"},payload={"steam_appid":appid,"sync_status":"failed","last_error":str(exc)[:500]},prefer="resolution=merge-duplicates,return=minimal")
            if (imported+failed)%100==0:
                print(f"Persistidos={imported} omitidos={skipped} fallidos={failed}",flush=True)
        final_cursor=int(discovered[-1]["appid"]) if discovered else args.start_appid
        rest("PATCH","steam_import_runs",params={"id":f"eq.{run['id']}"},payload={"status":"succeeded","cursor_appid":final_cursor,"discovered_count":len(discovered),"imported_count":imported,"skipped_count":skipped,"failed_count":failed,"finished_at":datetime.now(timezone.utc).isoformat()},prefer="return=minimal")
    except Exception as exc:
        rest("PATCH","steam_import_runs",params={"id":f"eq.{run['id']}"},payload={"status":"failed","error_message":str(exc)[:1000],"finished_at":datetime.now(timezone.utc).isoformat()},prefer="return=minimal");raise
    print(f"Importados={imported} omitidos={skipped} fallidos={failed}")
if __name__=="__main__":main()

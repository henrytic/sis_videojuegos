"""Bulk Steam importer for catalogs of 5,000-10,000 games.

Downloads store details with bounded concurrency, keeps the existing disk cache,
and writes normalized rows to Supabase in batches. Paid games are imported only
when Steam returns a real PE/PEN price; no synthetic price is generated.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env.local")

from backfill_cached_catalog import (  # noqa: E402
    LANGUAGE_CODES,
    MODE_BY_ID,
    PLATFORM_NAMES,
    ensure_references,
    upsert_rows,
)
from common import chunks, rest  # noqa: E402
from import_steam import details, discover, real_price, relevance, slugify  # noqa: E402


def fetch_map(table: str, key: str, values: list[str], select: str) -> dict[str, dict[str, Any]]:
    result: dict[str, dict[str, Any]] = {}
    for group in chunks(values, 40):
        rows=rest("GET",table,params={key:f"in.({','.join(group)})","select":select,"limit":"10000"})
        result.update({str(row[key]):row for row in rows})
    return result


def insert_rows(table: str, rows: list[dict[str,Any]]) -> None:
    for batch in chunks(rows,200):rest("POST",table,payload=batch,prefer="return=minimal")


def clean_html(value: str | None) -> str:
    return re.sub(r"\s+"," ",re.sub("<[^>]+>"," ",value or "")).strip()


def valid_entry(app: dict[str, Any], delay: float) -> tuple[dict[str, Any],dict[str, Any]] | None:
    appid=int(app["appid"]);data=details(appid,delay)
    if not data or data.get("type")!="game":return None
    title=(data.get("name") or "").strip();description=clean_html(data.get("detailed_description"))
    if not title or not data.get("header_image") or len(description)<40:return None
    real_price(data)
    return app,data


def download_candidates(apps: list[dict[str, Any]], existing: set[int], workers: int, delay: float) -> tuple[list[tuple[dict[str, Any],dict[str,Any]]],int,int]:
    pending=[app for app in apps if int(app["appid"]) not in existing];valid=[];skipped=len(apps)-len(pending);failed=0
    print(f"Candidatos={len(apps)} ya_sincronizados={skipped} por_descargar={len(pending)}",flush=True)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures={pool.submit(valid_entry,app,delay):app for app in pending}
        for index,future in enumerate(as_completed(futures),1):
            try:
                result=future.result()
                if result:valid.append(result)
                else:skipped+=1
            except ValueError:skipped+=1
            except Exception as exc:
                failed+=1;print(f"WARN appid={futures[future]['appid']} detalle={exc}",flush=True)
            if index%100==0 or index==len(futures):
                print(f"Detalles {index}/{len(futures)} validos={len(valid)} omitidos={skipped} fallidos={failed}",flush=True)
    return valid,skipped,failed


def persist(entries: list[tuple[dict[str,Any],dict[str,Any]]]) -> int:
    now=datetime.now(timezone.utc).isoformat();game_rows=[]
    for app,data in entries:
        appid=int(app["appid"]);title=data["name"].strip();slug=f"{slugify(title)}-{appid}";release=data.get("release_date",{}).get("date") or None
        if release and not re.fullmatch(r"\d{4}-\d{2}-\d{2}",release):release=None
        game_rows.append({"slug":slug,"default_title":title,"short_description":data.get("short_description"),"description":clean_html(data.get("detailed_description")),"status":"published","release_date":release,"free_to_play":bool(data.get("is_free")),"mature_content":str(data.get("required_age","0")) not in ("0",""),"cover_path":data.get("header_image"),"popularity_score":relevance(data),"metadata":{"steam_appid":appid,"steam":True,"website":data.get("website")}})
    existing_games=fetch_map("games","slug",[row["slug"] for row in game_rows],"id,slug")
    insert_rows("games",[row for row in game_rows if row["slug"] not in existing_games])
    game_by_slug=fetch_map("games","slug",[row["slug"] for row in game_rows],"id,slug")

    genre_names={g["description"] for _,data in entries for g in data.get("genres",[]) if g.get("description")}
    tag_names={c["description"] for _,data in entries for c in data.get("categories",[])[:20] if c.get("description")}
    company_names={name for _,data in entries for field in ("developers","publishers") for name in data.get(field,[])[:10]}
    platform_names={PLATFORM_NAMES.get(slug,slug.title()) for _,data in entries for slug,enabled in (data.get("platforms") or {}).items() if enabled}
    mode_names={MODE_BY_ID[int(c["id"])] for _,data in entries for c in data.get("categories",[])[:30] if str(c.get("id","")).isdigit() and int(c["id"]) in MODE_BY_ID}
    feature_names={c.get("description","").strip() for _,data in entries for c in data.get("categories",[])[:30] if c.get("description","").strip() and not (str(c.get("id","")).isdigit() and int(c["id"]) in MODE_BY_ID)}
    genres=ensure_references("genres",genre_names);tags=ensure_references("tags",tag_names);companies=ensure_references("companies",company_names);platforms=ensure_references("platforms",platform_names);modes=ensure_references("game_modes",mode_names);features=ensure_references("game_features_catalog",feature_names)

    language_rows=[]
    for _,data in entries:
        for raw in re.sub("<[^>]+>","",data.get("supported_languages") or "").split(","):
            name=raw.replace("*","").strip();code=LANGUAGE_CODES.get(name.lower())
            if code:language_rows.append({"code":code,"name":name,"native_name":name,"is_active":True})
    upsert_rows("languages",language_rows,"code")

    product_rows=[]
    for app,data in entries:
        appid=int(app["appid"]);title=data["name"].strip();slug=f"{slugify(title)}-{appid}";game_id=game_by_slug[slug]["id"];sku=f"STEAM-DEMO-{appid}"
        product_rows.append({"sku":sku,"slug":slug,"name":title,"primary_game_id":game_id,"product_type":"base_game","status":"active","fulfillment_type":"entitlement","metadata":{"academic_simulation":True,"steam_appid":appid}})
    existing_products=fetch_map("products","sku",[row["sku"] for row in product_rows],"id,sku")
    insert_rows("products",[row for row in product_rows if row["sku"] not in existing_products])
    product_by_sku=fetch_map("products","sku",[row["sku"] for row in product_rows],"id,sku")

    rows: dict[str,list[dict[str,Any]]]={name:[] for name in ("game_regions","game_genres","game_tags","game_companies","game_platforms","game_languages","game_modes","game_features","requirements","media","product_games","product_regions","product_platforms","prices","sources")}
    for app,data in entries:
        appid=int(app["appid"]);slug=f"{slugify(data['name'].strip())}-{appid}";game_id=game_by_slug[slug]["id"];product_id=product_by_sku[f"STEAM-DEMO-{appid}"]["id"]
        rows["game_regions"].append({"game_id":game_id,"country_code":"PE","is_available":True})
        for genre in data.get("genres",[]):
            if genre.get("description") in genres:rows["game_genres"].append({"game_id":game_id,"genre_id":genres[genre["description"]],"weight":1})
        for category in data.get("categories",[])[:20]:
            if category.get("description") in tags:rows["game_tags"].append({"game_id":game_id,"tag_id":tags[category["description"]],"relevance":1})
        for role,field in (("developer","developers"),("publisher","publishers")):
            for name in data.get(field,[])[:10]:
                if name in companies:rows["game_companies"].append({"game_id":game_id,"company_id":companies[name],"role":role,"is_primary":True})
        selected_platforms=[]
        for platform_slug,enabled in (data.get("platforms") or {}).items():
            name=PLATFORM_NAMES.get(platform_slug,platform_slug.title())
            if enabled and name in platforms:selected_platforms.append(platforms[name]);rows["game_platforms"].append({"game_id":game_id,"platform_id":platforms[name]})
        for raw in re.sub("<[^>]+>","",data.get("supported_languages") or "").split(","):
            code=LANGUAGE_CODES.get(raw.replace("*","").strip().lower())
            if code:rows["game_languages"].append({"game_id":game_id,"language_code":code,"localization_level":"interface"})
        for category in data.get("categories",[])[:30]:
            name=category.get("description","").strip();category_id=int(category["id"]) if str(category.get("id","")).isdigit() else None;mode=MODE_BY_ID.get(category_id)
            if mode in modes:rows["game_modes"].append({"game_id":game_id,"mode_id":modes[mode]})
            elif name in features:rows["game_features"].append({"game_id":game_id,"feature_id":features[name]})
        requirements=data.get("pc_requirements") if isinstance(data.get("pc_requirements"),dict) else {};windows_id=platforms.get("Windows") if data.get("platforms",{}).get("windows") else None
        if windows_id:
            for level in ("minimum","recommended"):
                notes=clean_html(requirements.get(level))
                if notes:rows["requirements"].append({"game_id":game_id,"platform_id":windows_id,"requirement_level":level,"additional_notes":notes})
        rows["media"].extend({"game_id":game_id,"media_type":"screenshot","external_url":item["path_full"],"sort_order":i} for i,item in enumerate(data.get("screenshots",[])[:8]) if item.get("path_full"))
        rows["media"].extend({"game_id":game_id,"media_type":"trailer","external_url":item.get("webm",{}).get("max") or item.get("mp4",{}).get("max"),"thumbnail_path":item.get("thumbnail"),"sort_order":i} for i,item in enumerate(data.get("movies",[])[:2]) if item.get("webm",{}).get("max") or item.get("mp4",{}).get("max"))
        rows["product_games"].append({"product_id":product_id,"game_id":game_id,"quantity":1,"is_primary":True});rows["product_regions"].append({"product_id":product_id,"country_code":"PE","is_available":True,"purchase_limit":1})
        rows["product_platforms"].extend({"product_id":product_id,"platform_id":platform_id} for platform_id in selected_platforms)
        amount,compare=real_price(data);rows["prices"].append({"product_id":product_id,"country_code":"PE","currency_code":"PEN","amount_minor":amount,"compare_at_amount_minor":compare,"tax_included":True,"is_active":True})
        raw_hash=hashlib.sha256(json.dumps(data,sort_keys=True).encode()).hexdigest();rows["sources"].append({"steam_appid":appid,"game_id":game_id,"app_type":"game","last_modified":app.get("last_modified"),"price_change_number":app.get("price_change_number"),"sync_status":"synced","last_synced_at":now,"last_error":None,"raw_hash":raw_hash,"metadata":{"relevance":relevance(data),"price_country":"PE","price_currency":"PEN","price_captured_at":now}})

    operations=[("game_regions","game_regions","game_id,country_code"),("game_genres","game_genres","game_id,genre_id"),("game_tags","game_tags","game_id,tag_id"),("game_companies","game_companies","game_id,company_id,role"),("game_platforms","game_platforms","game_id,platform_id"),("game_languages","game_languages","game_id,language_code,localization_level"),("game_mode_assignments","game_modes","game_id,mode_id"),("game_feature_assignments","game_features","game_id,feature_id"),("game_system_requirements","requirements","game_id,platform_id,requirement_level"),("product_games","product_games","product_id,game_id"),("product_regions","product_regions","product_id,country_code"),("product_platforms","product_platforms","product_id,platform_id"),("regional_prices","prices","product_id,country_code,currency_code"),("steam_game_sources","sources","steam_appid")]
    for table,key,conflict in operations:upsert_rows(table,rows[key],conflict);print(f"{table}: {len(rows[key])}",flush=True)
    for batch in chunks(rows["media"],500):rest("POST","game_media",payload=batch,prefer="return=minimal")
    print(f"game_media: {len(rows['media'])}",flush=True)
    return len(entries)


def main() -> None:
    parser=argparse.ArgumentParser();parser.add_argument("--limit",type=int,default=5000);parser.add_argument("--scan-limit",type=int,default=8000);parser.add_argument("--start-appid",type=int,default=0);parser.add_argument("--workers",type=int,default=4);parser.add_argument("--delay",type=float,default=1.5,help="Intervalo global minimo entre llamadas a Steam");args=parser.parse_args()
    if not 1<=args.limit<=10000:raise SystemExit("--limit debe estar entre 1 y 10000")
    if args.scan_limit<args.limit:raise SystemExit("--scan-limit debe ser igual o mayor que --limit")
    if not 1<=args.workers<=8:raise SystemExit("--workers debe estar entre 1 y 8")
    key=os.environ.get("STEAM_WEB_API_KEY")
    if not key:raise SystemExit("Define STEAM_WEB_API_KEY solo en el entorno del servidor")
    run=rest("POST","steam_import_runs",payload={"requested_limit":args.limit,"cursor_appid":args.start_appid or None,"metadata":{"mode":"bulk","scan_limit":args.scan_limit,"workers":args.workers,"real_prices_only":True}},prefer="return=representation")[0];skipped=failed=imported=0
    try:
        sources=rest("GET","steam_game_sources",params={"select":"steam_appid","sync_status":"eq.synced","limit":"10000"});existing={int(row["steam_appid"]) for row in sources};apps=discover(key,args.scan_limit,args.start_appid)
        valid,skipped,failed=download_candidates(apps,existing,args.workers,args.delay);selected=sorted(valid,key=lambda pair:relevance(pair[1]),reverse=True)[:args.limit]
        print(f"Persistiendo {len(selected)} juegos por lotes...",flush=True);imported=persist(selected) if selected else 0;cursor=int(apps[-1]["appid"]) if apps else args.start_appid
        rest("PATCH","steam_import_runs",params={"id":f"eq.{run['id']}"},payload={"status":"succeeded","cursor_appid":cursor,"discovered_count":len(apps),"imported_count":imported,"skipped_count":skipped,"failed_count":failed,"finished_at":datetime.now(timezone.utc).isoformat()},prefer="return=minimal")
    except Exception as exc:
        rest("PATCH","steam_import_runs",params={"id":f"eq.{run['id']}"},payload={"status":"failed","imported_count":imported,"skipped_count":skipped,"failed_count":failed,"error_message":str(exc)[:1000],"finished_at":datetime.now(timezone.utc).isoformat()},prefer="return=minimal");raise
    print(f"Importados={imported} omitidos={skipped} fallidos={failed}",flush=True)


if __name__=="__main__":main()

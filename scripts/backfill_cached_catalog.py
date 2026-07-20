"""Backfill por lotes usando solo `.cache/steam`, sin llamar a Steam."""
from __future__ import annotations
import argparse, json, re
from pathlib import Path
from typing import Any
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env.local")
from common import chunks, rest
from import_steam import CACHE, slugify

MODE_BY_ID={1:"Multijugador",2:"Un jugador",9:"Cooperativo",24:"Pantalla compartida",36:"PvP en línea",37:"PvP en pantalla compartida",38:"Cooperativo en línea",39:"Cooperativo en pantalla compartida",49:"PvP"}
PLATFORM_NAMES={"windows":"Windows","mac":"macOS","linux":"Linux"}
LANGUAGE_CODES={"spanish":"es","español":"es","english":"en","inglés":"en","french":"fr","francés":"fr","german":"de","alemán":"de","italian":"it","italiano":"it","portuguese":"pt","portugués":"pt"}

def ensure_references(table:str,names:set[str])->dict[str,str]:
    current=rest("GET",table,params={"select":"id,slug","limit":"10000"});by_slug={row["slug"]:row["id"] for row in current}
    missing_by_slug={slugify(name):{"slug":slugify(name),"name":name,"is_active":True} for name in sorted(names) if slugify(name) not in by_slug};missing=list(missing_by_slug.values())
    for batch in chunks(missing,500):rest("POST",table,payload=batch,prefer="return=minimal")
    if missing:
        current=rest("GET",table,params={"select":"id,slug","limit":"10000"});by_slug={row["slug"]:row["id"] for row in current}
    return {name:by_slug[slugify(name)] for name in names if slugify(name) in by_slug}

def upsert_rows(table:str,rows:list[dict[str,Any]],conflict:str)->None:
    unique={tuple(str(row.get(key)) for key in conflict.split(",")):row for row in rows}
    for batch in chunks(list(unique.values()),500):rest("POST",table,params={"on_conflict":conflict},payload=batch,prefer="resolution=merge-duplicates,return=minimal")

def main():
    parser=argparse.ArgumentParser();parser.add_argument("--limit",type=int,default=10000);args=parser.parse_args();limit=min(max(args.limit,1),10000)
    sources=rest("GET","steam_game_sources",params={"select":"steam_appid,game_id","sync_status":"eq.synced","limit":str(limit)})
    entries=[];skipped=0
    for source in sources:
        appid=int(source["steam_appid"]);path=CACHE/f"{appid}.json"
        if not path.exists():skipped+=1;continue
        payload=json.loads(path.read_text(encoding="utf-8"));entry=payload.get(str(appid),{});data=entry.get("data") if entry.get("success") else None
        if data:entries.append((source["game_id"],data))
        else:skipped+=1

    company_names={name for _,d in entries for field in ("developers","publishers") for name in d.get(field,[])[:10]}
    platform_names={PLATFORM_NAMES.get(slug,slug.title()) for _,d in entries for slug,enabled in (d.get("platforms") or {}).items() if enabled}
    mode_names={MODE_BY_ID[int(c["id"])] for _,d in entries for c in d.get("categories",[])[:30] if str(c.get("id","")).isdigit() and int(c["id"]) in MODE_BY_ID}
    feature_names={c.get("description","").strip() for _,d in entries for c in d.get("categories",[])[:30] if c.get("description","").strip() and not (str(c.get("id","")).isdigit() and int(c["id"]) in MODE_BY_ID)}
    companies=ensure_references("companies",company_names);platforms=ensure_references("platforms",platform_names);modes=ensure_references("game_modes",mode_names);features=ensure_references("game_features_catalog",feature_names)

    language_rows=[]
    for _,data in entries:
        supported=re.sub("<[^>]+>","",data.get("supported_languages") or "")
        for raw in supported.split(","):
            name=raw.replace("*","").strip();code=LANGUAGE_CODES.get(name.lower())
            if code:language_rows.append({"code":code,"name":name,"native_name":name,"is_active":True})
    upsert_rows("languages",language_rows,"code")

    game_ids=[game_id for game_id,_ in entries];products=[]
    for group in chunks(game_ids,100):products.extend(rest("GET","products",params={"primary_game_id":f"in.({','.join(group)})","status":"eq.active","select":"id,primary_game_id","limit":"10000"}))
    product_by_game={row["primary_game_id"]:row["id"] for row in products}

    game_companies=[];game_platforms=[];game_languages=[];game_modes=[];game_features=[];requirements=[];game_regions=[];product_games=[];product_regions=[];product_platforms=[]
    for game_id,data in entries:
        for role,field in (("developer","developers"),("publisher","publishers")):
            for name in data.get(field,[])[:10]:
                if name in companies:game_companies.append({"game_id":game_id,"company_id":companies[name],"role":role,"is_primary":True})
        selected_platforms=[]
        for slug,enabled in (data.get("platforms") or {}).items():
            name=PLATFORM_NAMES.get(slug,slug.title())
            if enabled and name in platforms:selected_platforms.append(platforms[name]);game_platforms.append({"game_id":game_id,"platform_id":platforms[name]})
        supported=re.sub("<[^>]+>","",data.get("supported_languages") or "")
        for raw in supported.split(","):
            code=LANGUAGE_CODES.get(raw.replace("*","").strip().lower())
            if code:game_languages.append({"game_id":game_id,"language_code":code,"localization_level":"interface"})
        for category in data.get("categories",[])[:30]:
            name=category.get("description","").strip();category_id=int(category["id"]) if str(category.get("id","")).isdigit() else None;mode=MODE_BY_ID.get(category_id)
            if mode and mode in modes:game_modes.append({"game_id":game_id,"mode_id":modes[mode]})
            elif name in features:game_features.append({"game_id":game_id,"feature_id":features[name]})
        windows_id=platforms.get("Windows") if data.get("platforms",{}).get("windows") else None;req=data.get("pc_requirements") if isinstance(data.get("pc_requirements"),dict) else {}
        if windows_id:
            for level in ("minimum","recommended"):
                notes=re.sub("<[^>]+>"," ",req.get(level) or "").strip()
                if notes:requirements.append({"game_id":game_id,"platform_id":windows_id,"requirement_level":level,"additional_notes":notes})
        game_regions.append({"game_id":game_id,"country_code":"PE","is_available":True});product_id=product_by_game.get(game_id)
        if product_id:
            product_games.append({"product_id":product_id,"game_id":game_id,"quantity":1,"is_primary":True});product_regions.append({"product_id":product_id,"country_code":"PE","is_available":True,"purchase_limit":1})
            for platform_id in selected_platforms:product_platforms.append({"product_id":product_id,"platform_id":platform_id})

    operations=[("game_companies",game_companies,"game_id,company_id,role"),("game_platforms",game_platforms,"game_id,platform_id"),("game_languages",game_languages,"game_id,language_code,localization_level"),("game_mode_assignments",game_modes,"game_id,mode_id"),("game_feature_assignments",game_features,"game_id,feature_id"),("game_system_requirements",requirements,"game_id,platform_id,requirement_level"),("game_regions",game_regions,"game_id,country_code"),("product_games",product_games,"product_id,game_id"),("product_regions",product_regions,"product_id,country_code"),("product_platforms",product_platforms,"product_id,platform_id")]
    for table,rows,conflict in operations:upsert_rows(table,rows,conflict);print(f"{table}: {len(rows)} filas preparadas")
    print(f"Juegos procesados={len(entries)} sin_cache={skipped}")
if __name__=="__main__":main()

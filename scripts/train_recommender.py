"""Train implicit ALS and materialize a 35/30/25/10 hybrid ranking."""
from __future__ import annotations
import argparse
import json
from datetime import datetime, timedelta, timezone
import numpy as np
from scipy.sparse import coo_matrix
from implicit.als import AlternatingLeastSquares
from common import chunks, rest

def normalized(values: np.ndarray) -> np.ndarray:
    lo,hi=float(values.min(initial=0)),float(values.max(initial=0));return (values-lo)/(hi-lo) if hi>lo else np.zeros_like(values)

def vectors_by_game(game_ids):
    rows=rest("GET","game_embeddings",params={"model_name":"eq.gte-small","model_version":"eq.1","select":"game_id,embedding","limit":"10000"});out={}
    for row in rows:
        raw=row["embedding"];out[row["game_id"]]=np.asarray(json.loads(raw) if isinstance(raw,str) else raw,dtype=float)
    return out

def knowledge_for_user(user, game_ids):
    specs=[("user_preferred_genres","genre_id","game_genres"),("user_preferred_tags","tag_id","game_tags"),("user_platforms","platform_id","game_platforms"),("user_preferred_modes","mode_id","game_mode_assignments"),("user_preferred_features","feature_id","game_feature_assignments")]
    scores=np.zeros(len(game_ids));index={v:i for i,v in enumerate(game_ids)}
    for pref_table,key,assignment_table in specs:
        prefs=rest("GET",pref_table,params={"user_id":f"eq.{user}","select":key});wanted={x[key] for x in prefs}
        if not wanted:continue
        assignments=rest("GET",assignment_table,params={key:f"in.({','.join(wanted)})","select":f"game_id,{key}","limit":"50000"})
        for row in assignments:
            if row["game_id"] in index:scores[index[row["game_id"]]]+=1
    return normalized(scores)

def main():
    parser=argparse.ArgumentParser();parser.add_argument("--top-k",type=int,default=40);args=parser.parse_args()
    scores=rest("GET","user_game_interaction_scores",params={"select":"user_id,game_id,implicit_score,event_count","implicit_score":"gt.0","limit":"100000"})
    games=rest("GET","games",params={"status":"eq.published","select":"id,popularity_score","limit":"10000"})
    users=sorted({x["user_id"] for x in scores});game_ids=[x["id"] for x in games];uix={v:i for i,v in enumerate(users)};gix={v:i for i,v in enumerate(game_ids)}
    valid=[x for x in scores if x["game_id"] in gix]
    if len(users)<2 or len(valid)<4:raise SystemExit("Se requieren al menos 2 usuarios y 4 señales positivas para ALS")
    matrix=coo_matrix(([max(.01,float(x["implicit_score"])) for x in valid],([uix[x["user_id"]] for x in valid],[gix[x["game_id"]] for x in valid])),shape=(len(users),len(game_ids))).tocsr()
    model=AlternatingLeastSquares(factors=64,regularization=.08,iterations=20,random_state=42);model.fit(matrix)
    now=datetime.now(timezone.utc);model_row=rest("POST","recommendation_models",payload={"name":"implicit-als-hybrid","version":now.strftime("%Y%m%d%H%M%S"),"model_type":"implicit_als","status":"champion","parameters":{"factors":64,"regularization":.08,"weights":{"knowledge":.35,"content":.30,"collaborative":.25,"popularity":.10}},"trained_from":(now-timedelta(days=365)).isoformat(),"trained_to":now.isoformat()},prefer="return=representation")[0]
    popularity=normalized(np.array([float(x.get("popularity_score") or 0) for x in games],dtype=float));expires=(now+timedelta(days=2)).isoformat();embeddings=vectors_by_game(game_ids)
    for user,user_index in uix.items():
        collab=normalized(model.item_factors@model.user_factors[user_index]);knowledge=knowledge_for_user(user,game_ids);content=np.zeros(len(game_ids));liked=matrix[user_index].indices
        liked_vectors=[embeddings[game_ids[i]] for i in liked if game_ids[i] in embeddings]
        if liked_vectors:
            centroid=np.mean(liked_vectors,axis=0);centroid/=max(np.linalg.norm(centroid),1e-9)
            for i,gid in enumerate(game_ids):
                if gid in embeddings:content[i]=max(0,float(np.dot(centroid,embeddings[gid])))
            content=normalized(content)
        final=.35*knowledge+.30*content+.25*collab+.10*popularity;final[liked]=-1
        ordered=np.argsort(-final)[:args.top_k];payload=[]
        for rank,item_index in enumerate(ordered,1):
            components={"knowledge":float(knowledge[item_index]),"content":float(content[item_index]),"collaborative":float(collab[item_index]),"popularity":float(popularity[item_index])};dominant=max(components,key=components.get);reason={"knowledge":"KNOWLEDGE_MATCH","content":"CONTENT_MATCH","collaborative":"COLLABORATIVE_SIGNAL","popularity":"POPULAR_FALLBACK"}[dominant]
            payload.append({"user_id":user,"surface":"home","game_id":game_ids[item_index],"rank":rank,"final_score":float(final[item_index]),"collaborative_score":components["collaborative"],"content_score":components["content"],"popularity_score":components["popularity"],"business_score":components["knowledge"],"source":"hybrid","reason_code":reason,"reason_data":{"components":components,"weights":{"knowledge":.35,"content":.30,"collaborative":.25,"popularity":.10}},"model_id":model_row["id"],"generated_at":now.isoformat(),"expires_at":expires})
        if payload:rest("POST","user_recommendations",payload=payload,prefer="return=minimal")
    print(f"Modelo entrenado para {len(users)} usuarios y {len(game_ids)} juegos")
if __name__=="__main__":main()

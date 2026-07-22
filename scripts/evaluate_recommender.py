"""Leakage-free per-user temporal leave-one-out recommender evaluation.

The evaluator reconstructs training confidence from raw events, removes each
test user's held-out item, trains a fresh ALS model, and ranks candidates in
memory. It never reads the production `user_recommendations` table.
"""
from __future__ import annotations

import argparse
import json
import math
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np
from dotenv import load_dotenv
from implicit.als import AlternatingLeastSquares
from scipy.sparse import coo_matrix, csr_matrix
from threadpoolctl import threadpool_limits

load_dotenv(Path(__file__).resolve().parent.parent / ".env.local")

from common import rest, rpc  # noqa: E402
from train_recommender import normalized, vectors_by_game  # noqa: E402


EVENT_WEIGHTS={
    "impression":.05,"game_view":.50,"search_click":.75,"trailer_play":1.0,
    "wishlist_add":3.0,"wishlist_remove":-2.0,"cart_add":5.0,"cart_remove":-2.0,
    "purchase":10.0,"download":6.0,"play_session":6.0,"review_positive":8.0,
    "review_negative":-5.0,"refund":-10.0,"hide_recommendation":-8.0,
}
HOLDOUT_EVENTS={"wishlist_add","cart_add","purchase","download","play_session","review_positive"}
STRATEGIES=("popular","knowledge","content","collaborative","hybrid")


def temporal_holdouts(events: list[dict[str,Any]], published: set[str]) -> tuple[dict[str,dict[str,Any]],dict[str,list[dict[str,Any]]]]:
    """Select each user's last new positive item and retain only prior events."""
    by_user: dict[str,list[dict[str,Any]]]=defaultdict(list)
    for event in events:
        if event.get("user_id") and event.get("game_id") in published:by_user[event["user_id"]].append(event)
    holdouts={};training={}
    for user,user_events in by_user.items():
        prior_positive=set();candidate_index=None
        for index,event in enumerate(user_events):
            if event["event_type"] in HOLDOUT_EVENTS and event["game_id"] not in prior_positive:
                if prior_positive:candidate_index=index
                prior_positive.add(event["game_id"])
        if candidate_index is None:
            training[user]=user_events;continue
        truth=user_events[candidate_index]
        training[user]=[event for event in user_events[:candidate_index] if event["game_id"]!=truth["game_id"]]
        holdouts[user]=truth
    return holdouts,training


def training_matrix(training: dict[str,list[dict[str,Any]]], users: list[str], game_ids: list[str]) -> csr_matrix:
    uix={value:index for index,value in enumerate(users)};gix={value:index for index,value in enumerate(game_ids)};scores=defaultdict(float)
    for user,user_events in training.items():
        if user not in uix:continue
        for event in user_events:scores[(user,event["game_id"])]+=EVENT_WEIGHTS.get(event["event_type"],0.0)
    rows=[];columns=[];values=[]
    for (user,game),score in scores.items():
        if score>0 and game in gix:rows.append(uix[user]);columns.append(gix[game]);values.append(max(.01,score))
    return coo_matrix((values,(rows,columns)),shape=(len(users),len(game_ids))).tocsr()


def content_scores(user_index: int,matrix: csr_matrix,game_ids: list[str],embeddings: dict[str,np.ndarray]) -> np.ndarray:
    liked=matrix[user_index].indices;liked_vectors=[embeddings[game_ids[index]] for index in liked if game_ids[index] in embeddings]
    result=np.zeros(len(game_ids),dtype=float)
    if not liked_vectors:return result
    centroid=np.mean(liked_vectors,axis=0);centroid/=max(np.linalg.norm(centroid),1e-9)
    for index,game_id in enumerate(game_ids):
        if game_id in embeddings:result[index]=max(0.0,float(np.dot(centroid,embeddings[game_id])))
    return normalized(result)


def knowledge_scores_at(user: str,cutoff: str,game_ids: list[str]) -> tuple[np.ndarray,set[str]]:
    """Use the canonical scorer with preferences restricted to the holdout time."""
    rows=rpc("get_knowledge_recommendations_for_user",{"target_user_id":user,"result_limit":min(len(game_ids),10000),"preference_cutoff":cutoff,"apply_user_exclusions":False})
    by_game={row["game_id"]:float(row["score"]) for row in rows}
    return normalized(np.asarray([by_game.get(game_id,0.0) for game_id in game_ids],dtype=float)),set(by_game)


def top_k(scores: np.ndarray,excluded: set[int],k: int) -> list[int]:
    candidate=scores.copy()
    if excluded:candidate[list(excluded)]=-np.inf
    return [int(index) for index in np.argsort(-candidate) if np.isfinite(candidate[index])][:k]


def empty_metrics() -> dict[str,Any]:
    return {"hits":0,"precision":0.0,"recall":0.0,"ndcg":0.0,"mrr":0.0,"recommended":set()}


def main() -> None:
    parser=argparse.ArgumentParser();parser.add_argument("--k",type=int,default=10);parser.add_argument("--max-events",type=int,default=100000);args=parser.parse_args();k=min(max(args.k,1),100)
    games=rest("GET","games",params={"status":"eq.published","select":"id,popularity_score","limit":"10000"});game_ids=[row["id"] for row in games];published=set(game_ids);gix={value:index for index,value in enumerate(game_ids)}
    events=rest("GET","interaction_events",params={"select":"event_id,user_id,game_id,event_type,occurred_at","user_id":"not.is.null","game_id":"not.is.null","order":"occurred_at.asc,event_id.asc","limit":str(min(max(args.max_events,1),100000))})
    holdouts,training=temporal_holdouts(events,published);users=sorted(training);uix={value:index for index,value in enumerate(users)};matrix=training_matrix(training,users,game_ids)
    evaluable={user:event for user,event in holdouts.items() if user in uix and matrix[uix[user]].nnz>0 and event["game_id"] in gix}
    if not evaluable:raise SystemExit("No hay usuarios evaluables: se necesitan al menos dos items positivos nuevos por usuario y una senal previa de entrenamiento")
    als_ready=len(users)>=2 and matrix.nnz>=4;model=None
    if als_ready:
        model=AlternatingLeastSquares(factors=64,regularization=.08,iterations=20,random_state=42)
        with threadpool_limits(limits=1,user_api="blas"):model.fit(matrix,show_progress=False)
    # Popularity is derived only from the training matrix, never from current/future counters.
    popularity=normalized(np.asarray(matrix.sum(axis=0)).ravel());embeddings=vectors_by_game(game_ids);metrics={strategy:empty_metrics() for strategy in STRATEGIES}
    count=0
    for user,truth_event in evaluable.items():
        user_index=uix[user];truth_index=gix[truth_event["game_id"]];seen=set(int(index) for index in matrix[user_index].indices)
        knowledge,eligible=knowledge_scores_at(user,truth_event["occurred_at"],game_ids)
        if truth_event["game_id"] not in eligible:continue
        count+=1;hidden={gix[event["game_id"]] for event in training[user] if event["event_type"]=="hide_recommendation" and event["game_id"] in gix}
        ineligible={index for index,game_id in enumerate(game_ids) if game_id not in eligible};excluded=seen|hidden|ineligible
        content=content_scores(user_index,matrix,game_ids,embeddings)
        collaborative=normalized(model.item_factors@model.user_factors[user_index]) if model is not None else np.zeros(len(game_ids))
        scores={"popular":popularity,"knowledge":knowledge,"content":content,"collaborative":collaborative,"hybrid":.35*knowledge+.30*content+.25*collaborative+.10*popularity}
        for strategy,values in scores.items():
            predicted=top_k(values,excluded,k);metric=metrics[strategy];metric["recommended"].update(predicted)
            if truth_index in predicted:
                rank=predicted.index(truth_index)+1;metric["hits"]+=1;metric["precision"]+=1/k;metric["recall"]+=1;metric["ndcg"]+=1/math.log2(rank+1);metric["mrr"]+=1/rank
    if not count:raise SystemExit("No hay holdouts que cumplan las restricciones de conocimiento en su fecha de evaluacion")
    result={"protocol":"per-user last-new-positive temporal leave-one-out; target and later events excluded; fresh in-memory ALS; production rankings never read","users":count,"catalog_games":len(game_ids),"training_nonzero_pairs":int(matrix.nnz),"als_trained":als_ready,"embedding_games":len(embeddings),"k":k,"strategies":{}}
    for strategy,metric in metrics.items():
        result["strategies"][strategy]={f"precision@{k}":metric["precision"]/count,f"recall@{k}":metric["recall"]/count,f"ndcg@{k}":metric["ndcg"]/count,f"mrr@{k}":metric["mrr"]/count,"hits":metric["hits"],"catalog_coverage":len(metric["recommended"])/max(len(game_ids),1)}
    result["limitations"]=["Catalog assignments and embeddings use the current catalog because historical catalog snapshots do not exist.","Per-user temporal leave-one-out is not a single global-time cutoff."]
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":main()

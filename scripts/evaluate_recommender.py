"""Temporal holdout evaluation with Precision, Recall and NDCG at K."""
from __future__ import annotations
import argparse, math
from collections import defaultdict
from common import rest

def main():
    p=argparse.ArgumentParser();p.add_argument("--k",type=int,default=10);args=p.parse_args();k=args.k
    events=rest("GET","interaction_events",params={"select":"user_id,game_id,event_type,occurred_at","user_id":"not.is.null","game_id":"not.is.null","order":"occurred_at.asc","limit":"100000"})
    positive={"wishlist_add","cart_add","purchase","play_session","review_positive"};by_user=defaultdict(list)
    for e in events:
        if e["event_type"] in positive:by_user[e["user_id"]].append(e["game_id"])
    precisions=[];recalls=[];ndcgs=[]
    for user,items in by_user.items():
        if len(items)<2:continue
        truth=items[-1];recs=rest("GET","user_recommendations",params={"user_id":f"eq.{user}","surface":"eq.home","select":"game_id","order":"rank.asc","limit":str(k)})
        predicted=[x["game_id"] for x in recs];hit=truth in predicted;precisions.append((1 if hit else 0)/k);recalls.append(1 if hit else 0);ndcgs.append(1/math.log2(predicted.index(truth)+2) if hit else 0)
    avg=lambda xs:sum(xs)/len(xs) if xs else 0
    print({"users":len(precisions),f"precision@{k}":avg(precisions),f"recall@{k}":avg(recalls),f"ndcg@{k}":avg(ndcgs),"protocol":"last-positive-event temporal holdout"})
if __name__=="__main__":main()

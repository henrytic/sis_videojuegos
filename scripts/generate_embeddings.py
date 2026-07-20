"""Generate 384-dimensional catalog embeddings and upload them to pgvector."""
from __future__ import annotations
import argparse, hashlib
from datetime import datetime, timezone
from sentence_transformers import SentenceTransformer
from common import chunks, rest

MODEL="sentence-transformers/thenlper/gte-small";MODEL_NAME="gte-small";MODEL_VERSION="1"

def main():
    parser=argparse.ArgumentParser();parser.add_argument("--limit",type=int,default=10000);args=parser.parse_args()
    games=rest("GET","games",params={"status":"eq.published","select":"id,default_title,short_description,description","limit":str(min(args.limit,10000))})
    model=SentenceTransformer(MODEL)
    for batch in chunks(games,128):
        texts=[f"{g['default_title']}. {g.get('short_description') or ''}. {g.get('description') or ''}"[:6000] for g in batch]
        vectors=model.encode(texts,normalize_embeddings=True,show_progress_bar=False)
        payload=[]
        for game,text,vector in zip(batch,texts,vectors):
            payload.append({"game_id":game["id"],"model_name":MODEL_NAME,"model_version":MODEL_VERSION,
                "embedding":vector.tolist(),"source_text":text,"content_hash":hashlib.sha256(text.encode()).hexdigest(),
                "generated_at":datetime.now(timezone.utc).isoformat()})
        rest("POST","game_embeddings",params={"on_conflict":"game_id,model_name,model_version"},payload=payload,prefer="resolution=merge-duplicates,return=minimal")
    print(f"Embeddings generados: {len(games)}")
if __name__=="__main__":main()

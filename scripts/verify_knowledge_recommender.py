"""Read-only smoke test for the deployed knowledge recommender RPC."""
from __future__ import annotations

from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env.local")

from common import rest, rpc  # noqa: E402


def main() -> None:
    preference_tables=("user_preferred_genres","user_preferred_tags","user_platforms","user_preferred_modes","user_preferred_features")
    users=set()
    for table in preference_tables:
        users.update(row["user_id"] for row in rest("GET",table,params={"select":"user_id","limit":"100"}))
    if not users:raise SystemExit("No hay usuarios con preferencias para verificar")
    user=sorted(users)[0]
    try:
        rows=rpc("get_knowledge_recommendations_for_user",{"target_user_id":user,"result_limit":10000,"preference_cutoff":None,"apply_user_exclusions":True})
    except Exception as exc:
        detail=""
        if getattr(exc,"response",None) is not None:
            try:detail=f" Detalle: {exc.response.json().get('message','')}"
            except ValueError:detail=""
        raise SystemExit("La RPC de workers no esta disponible. Aplica 202607220002_knowledge_worker_access.sql."+detail) from exc
    game_ids=[row["game_id"] for row in rows];scores=[float(row["score"]) for row in rows]
    assert len(game_ids)==len(set(game_ids)),"La RPC devolvio juegos duplicados"
    assert scores==sorted(scores,reverse=True),"Los resultados no estan ordenados por score"
    assert all(row["reason_code"] and isinstance(row["reason_data"],dict) for row in rows),"Faltan explicaciones"
    print({"eligible_games":len(rows),"unique_games":len(set(game_ids)),"ordered":True,"explanations":True})


if __name__=="__main__":main()

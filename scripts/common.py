from __future__ import annotations
import os
from typing import Any
import requests

SUPABASE_URL = os.environ.get("NEXT_PUBLIC_SUPABASE_URL", "").rstrip("/")
SERVICE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")

def require_env() -> None:
    if not SUPABASE_URL or not SERVICE_KEY:
        raise RuntimeError("Define NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY")

def rest(method: str, table: str, *, params: dict[str, str] | None = None,
         payload: Any = None, prefer: str = "return=representation") -> Any:
    require_env()
    headers={"apikey": SERVICE_KEY, "Content-Type": "application/json", "Prefer": prefer}
    if SERVICE_KEY.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {SERVICE_KEY}"
    response = requests.request(method, f"{SUPABASE_URL}/rest/v1/{table}", params=params,
        json=payload, headers=headers, timeout=60)
    response.raise_for_status()
    return response.json() if response.content else None

def rpc(name: str, payload: dict[str, Any]) -> Any:
    return rest("POST", f"rpc/{name}", payload=payload)

def chunks(values: list[Any], size: int = 500):
    for index in range(0, len(values), size):
        yield values[index:index + size]

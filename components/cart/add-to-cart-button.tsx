"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import Link from "next/link";

export function AddToCartButton({ productId, isAuthenticated, loginReturnPath }: { productId?: string | null; isAuthenticated: boolean; loginReturnPath: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  if (!productId) return <p className="text-sm text-slate-500">Este juego todavía no tiene un producto disponible.</p>;
  if (!isAuthenticated) return <div><Link href={`/login?next=${encodeURIComponent(loginReturnPath)}`} className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-5 py-3 text-sm font-semibold text-white"><ShoppingCart size={18}/>Inicia sesión para comprar</Link><p className="mt-2 text-xs text-slate-500">El carrito, pago y biblioteca están protegidos por cuenta.</p></div>;

  async function add() {
    setLoading(true); setMessage(null);
    const response = await fetch("/api/cart", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId }) });
    const result = await response.json(); setLoading(false);
    if (response.status === 401) { router.push("/login"); return; }
    if (!response.ok) { setMessage(result.error ?? "No se pudo agregar."); return; }
    router.push("/carrito"); router.refresh();
  }
  return <div><button onClick={add} disabled={loading} className="inline-flex items-center gap-2 rounded-lg bg-cyan-700 px-5 py-3 text-sm font-semibold text-white hover:bg-cyan-800 disabled:opacity-60"><ShoppingCart size={18}/>{loading ? "Agregando…" : "Agregar al carrito"}</button>{message ? <p className="mt-2 text-sm text-red-700">{message}</p> : null}</div>;
}

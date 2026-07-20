"use client";

import { useState } from "react";
import { Heart, ShoppingCart, ThumbsDown } from "lucide-react";

import { createClient } from "@/lib/supabase/client";

type Props = {
  gameId: string;
};

export function GameActions({ gameId }: Props) {
  const supabase = createClient();
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);

  async function requireUser() {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setMessage("Inicia sesion para guardar senales personalizadas.");
      return null;
    }

    return user;
  }

  async function record(interaction: string) {
    await fetch("/api/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        interaction,
        gameId,
        surface: "game_detail",
      }),
    });
  }

  async function addWishlist() {
    setLoading("wishlist");
    setMessage(null);
    const user = await requireUser();
    if (!user) {
      setLoading(null);
      return;
    }

    const { error } = await supabase.from("wishlist_items").upsert({ user_id: user.id, game_id: gameId });
    if (!error) {
      await record("wishlist_add");
      setMessage("Agregado a wishlist.");
    } else {
      setMessage(error.message);
    }
    setLoading(null);
  }

  async function addCartSignal() {
    setLoading("cart");
    setMessage(null);
    const user = await requireUser();
    if (!user) {
      setLoading(null);
      return;
    }

    await record("cart_add");
    setMessage("Senal de interes registrada para el carrito.");
    setLoading(null);
  }

  async function hideRecommendation() {
    setLoading("hide");
    setMessage(null);
    const user = await requireUser();
    if (!user) {
      setLoading(null);
      return;
    }

    await record("hide_recommendation");
    setMessage("Tomado en cuenta para futuras recomendaciones.");
    setLoading(null);
  }

  return (
    <div className="mt-7 grid gap-3">
      <div className="flex flex-wrap gap-3">
        <button
          onClick={addWishlist}
          disabled={loading !== null}
          className="inline-flex items-center gap-2 rounded-md bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          <Heart size={17} />
          Wishlist
        </button>
        <button
          onClick={addCartSignal}
          disabled={loading !== null}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
        >
          <ShoppingCart size={17} />
          Me interesa
        </button>
        <button
          onClick={hideRecommendation}
          disabled={loading !== null}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
        >
          <ThumbsDown size={17} />
          No recomendar
        </button>
      </div>
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
    </div>
  );
}

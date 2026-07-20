"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function RemoveCartItemButton({ itemId }: { itemId: string }) {
  const router = useRouter(); const [loading,setLoading]=useState(false);
  return <button disabled={loading} onClick={async()=>{setLoading(true);await fetch("/api/cart",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({cartItemId:itemId})});router.refresh();setLoading(false);}} className="text-sm font-medium text-red-700 hover:underline disabled:opacity-50">{loading ? "Quitando…" : "Quitar"}</button>;
}

"use client";
import { FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TEST_CARDS } from "@/lib/commerce/format";

export function CheckoutForm() {
  const router=useRouter(); const [loading,setLoading]=useState(false); const [message,setMessage]=useState<string|null>(null);
  const idempotencyKey=useRef(crypto.randomUUID());
  const [card,setCard]=useState<string>(TEST_CARDS.success); const [name,setName]=useState(""); const [expiry,setExpiry]=useState("12/30"); const [cvv,setCvv]=useState("123");
  async function submit(e:FormEvent){e.preventDefault();if(loading)return;setLoading(true);setMessage(null);const response=await fetch("/api/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({cardNumber:card,expiry,cvv,billingName:name,idempotencyKey:idempotencyKey.current})});const result=await response.json();setLoading(false);if(response.ok){router.push(`/pedidos/${result.orderId}?success=1`);router.refresh();return;}setMessage(result.failureCode==="CARD_DECLINED"?"La tarjeta ficticia fue rechazada, tal como estaba previsto.":result.error??"Error técnico simulado.");}
  return <form onSubmit={submit} className="grid gap-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><strong>Simulación académica.</strong> No ingreses una tarjeta real. Éxito: {TEST_CARDS.success}; rechazo: {TEST_CARDS.declined}; error: {TEST_CARDS.error}.</div>
    <label className="grid gap-2 text-sm font-medium">Nombre de facturación<input required value={name} onChange={e=>setName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2"/></label>
    <label className="grid gap-2 text-sm font-medium">Tarjeta ficticia<input required inputMode="numeric" value={card} onChange={e=>setCard(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2"/></label>
    <div className="grid grid-cols-2 gap-4"><label className="grid gap-2 text-sm font-medium">Vencimiento<input required value={expiry} onChange={e=>setExpiry(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2"/></label><label className="grid gap-2 text-sm font-medium">CVV ficticio<input required value={cvv} onChange={e=>setCvv(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2"/></label></div>
    <button disabled={loading} className="rounded-lg bg-slate-950 px-5 py-3 font-semibold text-white disabled:opacity-60">{loading?"Procesando simulación…":"Confirmar compra ficticia"}</button>{message?<p className="text-sm text-red-700">{message}</p>:null}
  </form>;
}

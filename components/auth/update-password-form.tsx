"use client";
import { FormEvent,useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function UpdatePasswordForm(){const router=useRouter();const [password,setPassword]=useState("");const [message,setMessage]=useState<string|null>(null);const [loading,setLoading]=useState(false);async function submit(e:FormEvent){e.preventDefault();setLoading(true);const {error}=await createClient().auth.updateUser({password});setLoading(false);if(error){setMessage(error.message);return;}router.push("/perfil");router.refresh();}return <form onSubmit={submit} className="grid gap-4"><label className="grid gap-2 text-sm font-medium">Nueva contraseña<input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} className="rounded-md border border-slate-300 px-3 py-2"/></label><button disabled={loading} className="rounded-md bg-slate-950 px-4 py-2.5 font-semibold text-white">{loading?"Actualizando…":"Guardar contraseña"}</button>{message?<p className="text-sm text-red-700">{message}</p>:null}</form>}

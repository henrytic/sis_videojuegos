import { redirect } from "next/navigation";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import { formatMoney } from "@/lib/commerce/format";
import { getActiveCart } from "@/lib/commerce/queries";

export default async function CheckoutPage(){const cart=await getActiveCart();if(!cart.lines.length)redirect("/carrito");return <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6"><h1 className="text-3xl font-semibold">Pago simulado</h1><div className="mt-7 grid gap-6 lg:grid-cols-[1fr_320px]"><CheckoutForm/><aside className="h-fit rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Resumen</h2>{cart.lines.map(line=><div key={line.id} className="mt-3 flex justify-between gap-3 text-sm"><span>{line.name}</span><span>{formatMoney(line.unitPriceMinor)}</span></div>)}<div className="mt-5 flex justify-between border-t pt-4 text-lg"><span>Total</span><strong>{formatMoney(cart.totalMinor)}</strong></div></aside></div></section>}

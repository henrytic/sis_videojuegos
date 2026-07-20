import { OnboardingForm } from "@/components/onboarding/onboarding-form";
import { getReferenceOptions } from "@/lib/catalog/queries";

export default async function OnboardingPage() {
  const options = await getReferenceOptions();

  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Afinemos tu primera recomendacion</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
        Estas preferencias alimentan el componente basado en conocimiento mientras el sistema aprende de tus interacciones.
      </p>
      <div className="mt-8 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <OnboardingForm {...options} />
      </div>
    </section>
  );
}

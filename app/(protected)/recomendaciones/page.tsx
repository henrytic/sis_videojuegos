import { Sparkles, Brain, Cpu } from "lucide-react";
import { RecommendationStrip } from "@/components/recommendations/recommendation-strip";

export default function RecommendationsPage() {
  return (
    <div className="min-h-screen bg-[#080c14] text-slate-100 pb-16">
      <section className="mx-auto max-w-7xl px-4 pt-8 pb-4 sm:px-6">
        <div className="flex flex-col gap-3 rounded-2xl border border-cyan-500/30 bg-slate-900/80 p-6 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/40 bg-cyan-500/20 px-3 py-1 text-xs font-bold text-cyan-300">
              <Sparkles className="size-3.5" />
              Feed AI de Recomendación
            </span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Motor de Recomendación Híbrido
          </h1>
          <p className="max-w-3xl text-sm text-slate-300 leading-relaxed">
            Combina <strong className="text-cyan-400">35% Conocimiento</strong> (preferencias del onboarding), <strong className="text-violet-400">30% Contenido</strong> (similitud semántica de vectores 384D GTE-Small), <strong className="text-emerald-400">25% Colaborativo</strong> (Implicit ALS) y <strong className="text-amber-400">10% Popularidad</strong>.
          </p>
        </div>
      </section>

      <RecommendationStrip
        surface="home"
        strategy="hybrid"
        title="1. Tu selección híbrida"
        description="Ponderación combinada final optimizada para ti."
      />
      <RecommendationStrip
        surface="home"
        strategy="knowledge"
        title="2. Por tus preferencias (Conocimiento)"
        description="Reglas declaradas de género, etiquetas, plataforma, idioma y presupuesto."
      />
      <RecommendationStrip
        surface="home"
        strategy="content"
        title="3. Parecidos a lo que te gusta (Contenido)"
        description="Vectores semánticos calculados con Sentence Transformers y pgvector."
      />
      <RecommendationStrip
        surface="home"
        strategy="collaborative"
        title="4. Jugadores con gustos similares (Colaborativo)"
        description="Resultados del modelo Implicit ALS entrenado sobre matrices de interacción."
      />
    </div>
  );
}


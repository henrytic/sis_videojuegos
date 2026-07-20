import { RecommendationStrip } from "@/components/recommendations/recommendation-strip";

export default function RecommendationsPage() {
  return (
    <>
      <section className="mx-auto max-w-7xl px-4 pb-2 pt-8 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Recomendaciones</h1>
        <p className="mt-1 text-sm text-slate-600">La version inicial combina conocimiento, historial, contenido y popularidad.</p>
      </section>
      <RecommendationStrip surface="home" strategy="hybrid" title="Tu selección híbrida" description="La combinación final de todas las señales disponibles." />
      <RecommendationStrip surface="home" strategy="knowledge" title="Por tus preferencias" description="Reglas de género, etiquetas, plataforma, idioma y presupuesto." />
      <RecommendationStrip surface="home" strategy="content" title="Parecidos a lo que te gusta" description="Similitud semántica entre descripciones y características." />
      <RecommendationStrip surface="home" strategy="collaborative" title="Usuarios con gustos similares" description="Resultados del modelo ALS cuando existe historial suficiente." />
    </>
  );
}

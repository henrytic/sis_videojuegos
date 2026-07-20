"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Option = { id: string; name: string };

type Props = {
  genres: Option[];
  tags: Option[];
  platforms: Option[];
  modes: Option[];
  features: Option[];
};

export function OnboardingForm({ genres, tags, platforms, modes, features }: Props) {
  const router = useRouter();
  const [genreIds, setGenreIds] = useState<string[]>([]);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [platformIds, setPlatformIds] = useState<string[]>([]);
  const [modeIds, setModeIds] = useState<string[]>([]);
  const [featureIds, setFeatureIds] = useState<string[]>([]);
  const [maxPrice, setMaxPrice] = useState("150");
  const [language, setLanguage] = useState("es");
  const [prefersDiscounts, setPrefersDiscounts] = useState(true);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const canSubmit = useMemo(() => genreIds.length + tagIds.length + platformIds.length + modeIds.length + featureIds.length >= 3, [genreIds, tagIds, platformIds, modeIds, featureIds]);

  function toggle(value: string, values: string[], setter: (next: string[]) => void) {
    setter(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage(null);

    const response = await fetch("/api/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        genreIds,
        tagIds,
        platformIds,
        modeIds,
        featureIds,
        preferredMaxMinor: Number(maxPrice || "0") * 100,
        preferredLanguageCode: language,
        prefersDiscounts,
      }),
    });

    setLoading(false);

    if (!response.ok) {
      setMessage("No pudimos guardar tus preferencias.");
      return;
    }

    router.push("/recomendaciones");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-8">
      <ChoiceGroup title="Generos" options={genres} selected={genreIds} onToggle={(id) => toggle(id, genreIds, setGenreIds)} />
      <ChoiceGroup title="Etiquetas" options={tags} selected={tagIds} onToggle={(id) => toggle(id, tagIds, setTagIds)} />
      <ChoiceGroup title="Plataformas" options={platforms} selected={platformIds} onToggle={(id) => toggle(id, platformIds, setPlatformIds)} />
      <ChoiceGroup title="Modos de juego" options={modes} selected={modeIds} onToggle={(id) => toggle(id, modeIds, setModeIds)} />
      <ChoiceGroup title="Características" options={features} selected={featureIds} onToggle={(id) => toggle(id, featureIds, setFeatureIds)} />
      <div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-2 text-sm font-medium text-slate-700">Idioma preferido<select value={language} onChange={e=>setLanguage(e.target.value)} className="rounded-md border border-slate-300 px-3 py-2"><option value="es">Español</option><option value="en">Inglés</option></select></label><label className="flex items-end gap-2 pb-2 text-sm font-medium"><input type="checkbox" checked={prefersDiscounts} onChange={e=>setPrefersDiscounts(e.target.checked)}/> Priorizar juegos con descuento</label></div>
      <label className="grid max-w-xs gap-2 text-sm font-medium text-slate-700">
        Presupuesto maximo referencial en soles
        <input
          type="number"
          min="0"
          step="5"
          value={maxPrice}
          onChange={(event) => setMaxPrice(event.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-cyan-600"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          disabled={!canSubmit || loading}
          className="rounded-md bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Guardando..." : "Guardar y recomendar"}
        </button>
        {!canSubmit ? <span className="text-sm text-slate-500">Elige al menos 3 senales para arrancar mejor.</span> : null}
      </div>
      {message ? <p className="text-sm text-red-700">{message}</p> : null}
    </form>
  );
}

function ChoiceGroup({
  title,
  options,
  selected,
  onToggle,
}: {
  title: string;
  options: Option[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <fieldset className="grid gap-3">
      <legend className="text-base font-semibold text-slate-950">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const active = selected.includes(option.id);
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onToggle(option.id)}
              className={`rounded-md border px-3 py-2 text-sm font-medium ${
                active
                  ? "border-cyan-700 bg-cyan-50 text-cyan-800"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {option.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

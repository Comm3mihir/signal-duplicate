"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { signalApi } from "@/lib/signal-api";
import { coordinates, height, outline, regionTransform, shapes, width, worldPath, type Country } from "@/lib/country-map";

const boundaries = shapes.map(shape => ({ shape, path: worldPath(shape) || undefined, area: worldPath.area(shape) }));

export default function WorldIntelligenceMap() {
  const router = useRouter();
  const [countries, setCountries] = useState<Country[]>([]);
  const [selected, setSelected] = useState<Country | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [selectedCode, setSelectedCode] = useState("");
  const region = selected?.region;
  const visible = useMemo(() => region ? countries.filter(item => item.region === region) : countries, [countries, region]);
  const byShape = useMemo(() => new Map(countries.map(country => [outline(country), country])), [countries]);
  const camera = useMemo(() => region ? regionTransform(visible) : "translate(0px, 0px) scale(1)", [region, visible]);
  const markers = useMemo(() => visible.flatMap(country => {
    const shape = outline(country);
    if (shape && (boundaries.find(boundary => boundary.shape === shape)?.area || 0) >= 10) return [];
    const [x, y] = shape ? worldPath.centroid(shape) : coordinates(country);
    return [{ country, shape, x, y }];
  }), [visible]);

  useEffect(() => {
    const controller = new AbortController();
    signalApi<Country[]>("/api/intelligence/countries", { signal: controller.signal })
      .then(items => {
        if (controller.signal.aborted) return;
        setCountries(items);
        const code = new URLSearchParams(window.location.search).get("country");
        const match = items.find(country => country.code === code);
        if (match) { setSelected(match); setSelectedCode(match.code); }
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, []);

  function select(country: Country) {
    if (region === country.region) {
      router.push(`/intelligence/country/${country.code}`);
    } else {
      setSelected(country);
      setSelectedCode(country.code);
      setHovered(null);
    }
  }

  function reset() {
    setSelected(null);
    setSelectedCode("");
    setHovered(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has("country")) {
      url.searchParams.delete("country");
      window.history.replaceState(null, "", url);
    }
  }

  function handlers(country: Country) {
    return {
      tabIndex: 0,
      role: "button",
      "aria-label": country.name,
      "aria-pressed": selected?.code === country.code,
      onMouseEnter: () => setHovered(country.name),
      onMouseLeave: () => setHovered(null),
      onFocus: () => setHovered(country.name),
      onBlur: () => setHovered(null),
      onClick: () => select(country),
      onKeyDown: (event: React.KeyboardEvent<SVGElement>) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(country); }
      },
    };
  }

  return <section aria-labelledby="world-intelligence" className="border border-line bg-panel-2 p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 id="world-intelligence" className="font-display text-2xl font-bold text-paper sm:text-3xl">World Intelligence</h1>
        <p className="mt-1 text-sm text-paper-dim">{region || "Select a country to explore its region."}</p>
      </div>
      {region && <button type="button" className="btn btn-ghost" onClick={reset}>Reset view</button>}
    </div>
    <div className="relative mt-3 overflow-hidden border border-line bg-ink">
      <svg viewBox={`0 0 ${width} ${height}`} className="block w-full" aria-label={region || "World map"}>
        <g className="transition-transform duration-700 ease-in-out motion-reduce:transition-none"
          style={{ transform: camera }}>
          {boundaries.map(({ shape, path }, index) => {
            const country = byShape.get(shape);
            const active = !!country && (!region || country.region === region);
            return <path key={index} d={path} vectorEffect="non-scaling-stroke"
              className={active ? `cursor-pointer stroke-line stroke-[0.65] transition-colors hover:fill-signal focus:fill-signal ${country.code === selected?.code ? "fill-signal" : "fill-[#394553]"}` :
                "fill-panel stroke-line stroke-[0.45]"} {...(active ? handlers(country) : {})}>
              {active && <title>{country.name}</title>}
            </path>;
          })}
          {markers.map(({ country, shape, x, y }) =>
            <circle key={country.code} cx={x} cy={y} r={region ? 1.6 : 2.4} vectorEffect="non-scaling-stroke"
              className={`cursor-pointer stroke-ink stroke-1 hover:fill-signal focus:fill-signal ${country.code === selected?.code ? "fill-signal" : "fill-paper-dim"}`}
              {...(!shape ? handlers(country) : { onMouseEnter: () => setHovered(country.name), onMouseLeave: () => setHovered(null),
                onClick: () => select(country), "aria-hidden": true })}><title>{country.name}</title></circle>)}
        </g>
      </svg>
      {hovered && <span role="status" className="pointer-events-none absolute bottom-2 left-2 border border-line bg-panel px-2 py-1 font-mono text-xs text-paper">{hovered}</span>}
    </div>
    {error ? <p role="alert" className="mt-3 text-alert">{error}</p> : <div className="mt-3 flex flex-wrap items-end gap-2">
      <label className="min-w-0 max-w-full text-sm text-paper-dim">Country
        <select aria-label="Country" value={selectedCode} onChange={event => setSelectedCode(event.target.value)}
          className="mt-1 block max-w-full border border-line bg-panel p-2 text-paper" disabled={!visible.length}>
          <option value="">{visible.length ? "Select country" : "Loading countries…"}</option>
          {[...visible].sort((a, b) => a.name.localeCompare(b.name)).map(country =>
            <option key={country.code} value={country.code}>{country.name}</option>)}
        </select>
      </label>
      <button type="button" className="btn btn-ghost" disabled={!selectedCode}
        onClick={() => { const country = visible.find(item => item.code === selectedCode); if (country) select(country); }}>
        {region ? "Open country intelligence" : "Zoom to region"}
      </button>
    </div>}
  </section>;
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { signalApi } from "@/lib/signal-api";
import { coordinates, height, outline, regionTransform, shapes, width, worldPath, type Country } from "@/lib/country-map";

const heatStops = ["#670e1f", "#c6333d", "#d78337", "#d2b852", "#508f57", "#125339"];
type Heat = { score: number; sources: number };

function heatColor(score?: number) {
  if (score === undefined) return "#46505a";
  const anchors = [-100, -70, -35, 0, 45, 100];
  const bounded = Math.max(-100, Math.min(100, score));
  const index = Math.max(0, anchors.slice(1).findIndex(stop => bounded <= stop));
  const fraction = (bounded - anchors[index]) / (anchors[index + 1] - anchors[index]);
  const first = heatStops[index], second = heatStops[index + 1];
  const channels = [1, 3, 5].map(offset => {
    const start = parseInt(first.slice(offset, offset + 2), 16);
    const end = parseInt(second.slice(offset, offset + 2), 16);
    return Math.round(start + (end - start) * fraction);
  });
  return `rgb(${channels.join(",")})`;
}

const boundaries = shapes.map(shape => ({ shape, path: worldPath(shape) || undefined, area: worldPath.area(shape) }));

export default function WorldIntelligenceMap() {
  const router = useRouter();
  const [countries, setCountries] = useState<Country[]>([]);
  const [selected, setSelected] = useState<Country | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [heat, setHeat] = useState<Record<string, Heat>>({});
  const [zoom, setZoom] = useState(1);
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

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => signalApi<{ countries: Record<string, Heat> }>("/api/intelligence/country-heatmap", { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setHeat(result.countries); }).catch(() => {});
    refresh();
    const timer = setInterval(refresh, 120000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);

  function select(country: Country) {
    if (region === country.region) {
      router.push(`/intelligence/country/${country.code}`);
    } else {
      setZoom(1);
      setSelected(country);
      setSelectedCode(country.code);
      setHovered(null);
    }
  }

  function reset() {
    setZoom(1);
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
      onMouseEnter: () => setHovered(`${country.name} · ${heat[country.code] ? `Score ${heat[country.code].score} (${heat[country.code].sources} reports)` : "Insufficient data"}`),
      onMouseLeave: () => setHovered(null),
      onFocus: () => setHovered(`${country.name} · ${heat[country.code] ? `Score ${heat[country.code].score} (${heat[country.code].sources} reports)` : "Insufficient data"}`),
      onBlur: () => setHovered(null),
      onClick: (event: React.MouseEvent<SVGElement>) => { event.stopPropagation(); select(country); },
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
    <div className="relative mx-auto mt-3 max-w-[760px] overflow-hidden border border-line bg-ink">
      <div className="absolute right-2 top-2 z-10 flex gap-1">
        <button className="btn btn-ghost bg-panel" type="button" aria-label="Zoom in" onClick={() => setZoom(value => Math.min(2, value + .25))}>+</button>
        <button className="btn btn-ghost bg-panel" type="button" aria-label="Zoom out" onClick={() => setZoom(value => Math.max(.75, value - .25))}>−</button>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="block w-full" aria-label={region || "World map"} onClick={reset}>
        <g className="transition-transform duration-700 ease-in-out motion-reduce:transition-none"
          style={{ transform: `translate(${width * (1 - zoom) / 2}px, ${height * (1 - zoom) / 2}px) scale(${zoom}) ${camera}` }}>
          {boundaries.map(({ shape, path }, index) => {
            const country = byShape.get(shape);
            const active = !!country && (!region || country.region === region);
            return <path key={index} d={path} vectorEffect="non-scaling-stroke"
              fill={active ? heatColor(heat[country.code]?.score) : undefined}
              className={active ? `cursor-pointer outline-none stroke-line stroke-[0.65] transition-colors hover:stroke-paper focus-visible:stroke-paper focus-visible:stroke-2 ${country.code === selected?.code ? "!stroke-signal !stroke-2" : ""}` :
                "fill-panel stroke-line stroke-[0.45]"} {...(active ? handlers(country) : {})}>
              {active && <title>{country.name}</title>}
            </path>;
          })}
          {markers.map(({ country, shape, x, y }) =>
            <circle key={country.code} cx={x} cy={y} r={region ? 1.6 : 2.4} vectorEffect="non-scaling-stroke"
              fill={heatColor(heat[country.code]?.score)}
              className={`cursor-pointer outline-none stroke-ink stroke-1 hover:stroke-paper focus-visible:stroke-paper ${country.code === selected?.code ? "!stroke-signal !stroke-2" : ""}`}
              {...(!shape ? handlers(country) : { onMouseEnter: () => setHovered(`${country.name} · ${heat[country.code] ? `Score ${heat[country.code].score} (${heat[country.code].sources} reports)` : "Insufficient data"}`), onMouseLeave: () => setHovered(null),
                onClick: (event: React.MouseEvent<SVGElement>) => { event.stopPropagation(); select(country); }, "aria-hidden": true })}><title>{country.name}</title></circle>)}
        </g>
      </svg>
      {hovered && <span role="status" className="pointer-events-none absolute bottom-2 left-2 border border-line bg-panel px-2 py-1 font-mono text-xs text-paper">{hovered}</span>}
    </div>
    <div className="mx-auto mt-2 flex max-w-[760px] flex-wrap items-center gap-2 text-xs text-paper-dim">
      <span>Critical</span><span className="h-2 w-24" style={{ background: `linear-gradient(to right,${heatStops.map((color, index) => `${color} ${[0, 15, 32.5, 50, 72.5, 100][index]}%`).join(",")})` }} />
      <span>Positive</span><span className="ml-2 h-2 w-2 bg-[#46505a]" /><span>Insufficient data</span>
      <span title="Weighted direction and severity of recent feed coverage. Coverage and publisher mix affect the result.">Net Geopolitical Entropy Score · Heuristic</span>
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

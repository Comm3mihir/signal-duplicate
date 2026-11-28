"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { geoCentroid, geoNaturalEarth1, geoPath } from "d3-geo";
import { flag, outline, type CountryDetail } from "@/lib/country-map";
import { signalApi } from "@/lib/signal-api";
import type { Article, MapDetails } from "@/app/intelmap/types";
import { Source } from "@/app/intelmap/Assessment";
import ProbabilityBar, { forecastQuestion } from "@/components/ProbabilityBar";

const categories = ["All", "Business and Economics", "Politics", "Defence and Security",
  "International Affairs", "Culture and Society", "AI and Technology"];
const names = new Intl.DisplayNames(["en"], { type: "region" });
type Analysis = { map_id: string; state: string; stage: string; error: string | null };
type Dashboard = {
  country: CountryDetail; articles: (Article & { categories: string[] })[]; analysis: Analysis | null;
};

function CountryOutline({ country }: { country: CountryDetail }) {
  const shape = outline(country);
  if (!shape) return <p className="border border-line bg-ink p-4 text-sm text-paper-dim">
    Location · {country.location[0]}°, {country.location[1]}°</p>;
  const [longitude] = geoCentroid(shape);
  const projection = geoNaturalEarth1().rotate([-longitude, 0]).fitExtent([[20, 20], [300, 180]], shape);
  return <svg viewBox="0 0 320 200" role="img" aria-label={`${country.name} outline`}
    className="w-full border border-line bg-ink">
    <path d={geoPath(projection)(shape) || undefined} className="fill-[#394553] stroke-signal" vectorEffect="non-scaling-stroke" />
  </svg>;
}

function Findings({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return <section><h3 className="font-semibold text-paper">{title}</h3>
    <ul className="list-disc space-y-1 pl-5">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
  </section>;
}

export default function CountryIntelligencePage() {
  const { countryCode } = useParams<{ countryCode: string }>();
  return <CountryDashboard key={countryCode} code={countryCode.toUpperCase()} />;
}

function CountryDashboard({ code }: { code: string }) {
  const path = `/api/intelligence/countries/${encodeURIComponent(code)}`;
  const [data, setData] = useState<Dashboard | null>(null);
  const [category, setCategory] = useState("All");
  const [job, setJob] = useState<Analysis | null>(null);
  const [analysis, setAnalysis] = useState<MapDetails | null>(null);
  const [loadError, setLoadError] = useState("");
  const [analysisError, setAnalysisError] = useState("");
  const [busy, setBusy] = useState(false);
  const queued = job?.state === "queued" || job?.state === "running";
  const mapId = job?.state === "complete" ? job.map_id : "";

  useEffect(() => {
    const controller = new AbortController();
    signalApi<Dashboard>(path, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) { setData(result); setJob(result.analysis); } })
      .catch(reason => { if (!controller.signal.aborted) setLoadError(reason.message); });
    return () => controller.abort();
  }, [path]);

  useEffect(() => {
    if (!queued) return;
    const controller = new AbortController();
    let pending = false;
    const timer = setInterval(async () => {
      if (pending) return;
      pending = true;
      try {
        const current = await signalApi<Analysis | null>(`${path}/analysis`, { signal: controller.signal });
        if (!controller.signal.aborted) { setJob(current); setAnalysisError(""); }
      } catch (reason) {
        if (!controller.signal.aborted) setAnalysisError((reason as Error).message);
      } finally {
        pending = false;
      }
    }, 8000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [path, queued]);

  useEffect(() => {
    if (!mapId) return;
    const controller = new AbortController();
    signalApi<MapDetails>(`/api/intelmap/maps/${mapId}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setAnalysis(result); })
      .catch(reason => { if (!controller.signal.aborted) setAnalysisError(reason.message); });
    return () => controller.abort();
  }, [mapId]);

  async function generate() {
    setBusy(true);
    setAnalysisError("");
    try { setJob(await signalApi<Analysis>(`${path}/analysis`, { method: "POST" })); }
    catch (reason) { setAnalysisError((reason as Error).message); }
    finally { setBusy(false); }
  }

  const country = data?.country;
  const articles = data?.articles.filter(article => category === "All" || article.categories.includes(category)) || [];

  return <div className="space-y-5">
    <nav aria-label="Map navigation" className="flex flex-wrap gap-4 text-sm text-signal">
      {country && <Link href={`/?country=${country.code}`} className="hover:underline">← {country.region}</Link>}
      <Link href="/" className="hover:underline">World map</Link>
    </nav>
    {loadError && <p role="alert" className="text-alert">{loadError}</p>}
    {!data && !loadError && <p role="status" className="text-paper-dim">Loading country intelligence…</p>}
    {country && data && <>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <section className="space-y-3 border border-line bg-panel p-5">
          <p className="font-mono text-xs uppercase text-signal">{country.region}</p>
          <h1 className="font-display text-3xl font-semibold"><span aria-hidden="true">{flag(country.code)}</span> {country.name}</h1>
          <CountryOutline country={country} />
          <dl className="space-y-1 text-sm text-paper-dim">
            <div><dt className="inline font-semibold">ISO codes </dt><dd className="inline">{country.code} · {country.alpha3}</dd></div>
            {!!country.capital.length && <div><dt className="inline font-semibold">Capital </dt><dd className="inline">{country.capital.join(", ")}</dd></div>}
            {!!country.borders.length && <div><dt className="inline font-semibold">Land borders </dt><dd className="inline">{country.borders.join(", ")}</dd></div>}
          </dl>
        </section>

        <section aria-labelledby="country-news" className="border border-line bg-panel p-5">
          <h2 id="country-news" className="font-display text-xl font-semibold">Recent intelligence</h2>
          <div aria-label="News categories" className="my-3 flex flex-wrap gap-2">
            {categories.map(value => <button key={value} type="button" aria-pressed={category === value}
              className={`btn ${category === value ? "btn-primary" : "btn-ghost"}`} onClick={() => setCategory(value)}>{value}</button>)}
          </div>
          {articles.length ? <ul className="max-h-[34rem] divide-y divide-line overflow-auto">
            {articles.map(article => <li key={article.id} className="py-3 pr-2">
              <h3 className="font-semibold text-paper">
                {/^https?:\/\//i.test(article.url) ? <a className="hover:text-signal hover:underline" href={article.url} target="_blank" rel="noreferrer">{article.title} ↗</a> : article.title}
              </h3>
              <p className="mt-1 font-mono text-xs text-paper-dim">{article.publisher} · <time dateTime={article.published_at}>{article.published_at.slice(0, 16).replace("T", " ")} UTC</time></p>
              {article.excerpt && <p className="mt-1 line-clamp-2 text-sm text-paper-dim">{article.excerpt}</p>}
            </li>)}
          </ul> : <p className="py-3 text-sm text-paper-dim">No recent SIGNAL articles for this category.</p>}
        </section>
      </div>

      <section aria-labelledby="country-analysis" className="space-y-4 border border-line bg-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="country-analysis" className="font-display text-xl font-semibold">IntelMap country assessment</h2>
          <Link href={`/chat?country=${country.code}`} className="btn btn-ghost">Ask about {names.of(country.code) || country.name} →</Link>
        </div>
        <button type="button" className="btn btn-primary" onClick={generate} disabled={busy || queued || !data.articles.length}>
          {analysis ? "Analyse latest sources" : "Generate country assessment"}
        </button>
        {!data.articles.length && <p className="text-sm text-paper-dim">An assessment requires recent source material.</p>}
        {(busy || queued) && <p role="status" className="text-sm text-paper-dim">{busy ? "Submitting assessment…" : `Assessment ${job?.state} · ${job?.stage}`}</p>}
        {job?.error && <p className="text-sm text-caution">{job.error}</p>}
        {analysisError && <p role="alert" className="text-alert">{analysisError}</p>}
        {analysis && <>
          <div className="space-y-3 text-sm text-paper-dim">
            <h3 className="font-semibold text-paper">Current geopolitical situation</h3>
            <p>{analysis.event.geopolitical_situation}</p>
            <Findings title="Reported political and economic developments" items={analysis.event.political_and_economic_developments} />
            <Findings title="Relationships between events" items={analysis.event.event_relationships} />
            <Findings title="Emerging strategic risks · Analysis" items={analysis.event.strategic_risks} />
            <Findings title="Potential developments · Analysis" items={analysis.event.potential_developments} />
            <Findings title="Unverified claims and evidence gaps" items={analysis.event.unverified_claims} />
            <div><h3 className="font-semibold text-paper">Sources used</h3>
              <ul className="list-disc pl-5">{analysis.articles.map(article => <li key={article.id}><Source article={article} /></li>)}</ul>
            </div>
          </div>
          <div className="space-y-3">
            <h3 className="font-display text-lg">Scenario forecasts</h3>
            {analysis.forecasts.map(forecast => <article key={forecast.id} className="space-y-2 border border-line bg-ink p-4 text-sm text-paper-dim">
              <h4 className="font-semibold text-paper">{forecast.original.title}</h4>
              {!forecast.original.title.endsWith("?") && <p>{forecastQuestion(forecast)}</p>}
              <ProbabilityBar forecast={forecast} />
              <p>Horizon {forecast.original.horizon_days} days · Deadline <time dateTime={forecast.deadline}>{forecast.deadline.slice(0, 10)} UTC</time></p>
              <p>{forecast.original.reasoning}</p>
              <p>Confirm when {forecast.original.confirm_if}</p>
              <p>Refute when {forecast.original.refute_if}</p>
              <ul className="list-disc pl-5">{forecast.evidence.map(item => <li key={item.id}><Source article={item.article} /></li>)}</ul>
              <Link className="inline-block text-signal hover:underline" href={`/intelmap?map=${analysis.id}&node=${forecast.id}`}>Open scenario and tracking →</Link>
            </article>)}
          </div>
        </>}
      </section>
    </>}
  </div>;
}

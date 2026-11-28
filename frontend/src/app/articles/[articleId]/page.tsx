"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import AnalystAccess from "@/components/AnalystAccess";
import ArticleImage from "@/components/ArticleImage";
import { apiUrl } from "@/lib/api-url";
import { analystApi } from "@/lib/analyst-api";
import Graph from "../../intelmap/Graph";
import type { MapDetails } from "../../intelmap/types";

type Article = {
  title: string; publisher: string; url: string; published_at: string; excerpt: string;
  thumbnail_url?: string | null; regions: string[]; topics: string[];
  date_is_retrieval_time?: boolean;
};
type Briefing = {
  scope: string;
  provenance: { provider: string; model: string };
  sections: {
    executive_summary: string; key_developments: string[]; actors: string[];
    geopolitical_implications: string[]; geoeconomic_implications: string[];
    potential_developments: string[]; uncertainties: string[];
  };
};
type Job = { map_id: string; state: string; stage: string; error: string | null };

function Findings({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return <section>
    <h3 className="font-semibold text-paper">{title}</h3>
    <ul className="mt-1 list-disc space-y-1 pl-5 text-paper-dim">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
  </section>;
}

export default function ArticlePage() {
  const { articleId } = useParams<{ articleId: string }>();
  return <ArticleBriefing key={articleId} path={`/api/intelligence/articles/${encodeURIComponent(articleId)}`} />;
}

function ArticleBriefing({ path }: { path: string }) {
  const [article, setArticle] = useState<Article | null>(null);
  const [articleError, setArticleError] = useState("");
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [map, setMap] = useState<MapDetails | null>(null);
  const [selected, setSelected] = useState("event");
  const [briefError, setBriefError] = useState("");
  const [mapError, setMapError] = useState("");
  const [busy, setBusy] = useState<"briefing" | "intelmap" | null>(null);
  const [access, setAccess] = useState(0);
  const queued = job?.state === "queued" || job?.state === "running";
  const completedMapId = job?.state === "complete" ? job.map_id : "";

  useEffect(() => {
    const controller = new AbortController();
    const opts = { signal: controller.signal, cache: "no-store" as const };
    fetch(apiUrl(path), opts).then(response => {
      if (!response.ok) throw new Error(response.status === 404 ? "Article unavailable." : "Could not load the article.");
      return response.json();
    }).then(setArticle).catch(reason => { if (!controller.signal.aborted) setArticleError(reason.message); });
    fetch(apiUrl(`${path}/briefing`), opts).then(response => {
      if (!response.ok) throw new Error("Could not load the saved briefing.");
      return response.json();
    }).then(saved => { if (saved && !controller.signal.aborted) setBriefing(saved); })
      .catch(reason => { if (!controller.signal.aborted) setBriefError(reason.message); });
    return () => controller.abort();
  }, [path]);

  useEffect(() => {
    if (!briefing || busy === "intelmap") return;
    const controller = new AbortController();
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const result = await analystApi<Job | null>(`${path}/intelmap`, { signal: controller.signal });
        if (!controller.signal.aborted) { setJob(result); if (queued) setMapError(""); }
      } catch (reason) {
        if (queued && !controller.signal.aborted) setMapError((reason as Error).message);
      } finally {
        checking = false;
      }
    };
    check();
    const timer = queued ? setInterval(check, 8000) : undefined;
    return () => { controller.abort(); clearInterval(timer); };
  }, [path, briefing, queued, access, busy]);

  useEffect(() => {
    if (!completedMapId) return;
    const controller = new AbortController();
    analystApi<MapDetails>(`/api/intelmap/maps/${completedMapId}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) { setMap(result); setMapError(""); } })
      .catch(reason => { if (!controller.signal.aborted) setMapError(reason.message); });
    return () => controller.abort();
  }, [completedMapId, access]);

  async function generate(kind: "briefing" | "intelmap") {
    setBusy(kind);
    const reportError = kind === "briefing" ? setBriefError : setMapError;
    reportError("");
    try {
      const saved = briefing || await analystApi<Briefing>(`${path}/briefing`, { method: "POST" });
      setBriefing(saved);
      if (kind === "intelmap") setJob(await analystApi<Job>(`${path}/intelmap`, { method: "POST" }));
    } catch (reason) {
      reportError((reason as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return <div className="space-y-5">
    <Link href="/" className="text-sm text-signal hover:underline">← International events</Link>
    {articleError && <p role="alert" className="text-alert">{articleError}</p>}
    {!article && !articleError && <p role="status" className="text-paper-dim">Loading article…</p>}
    {article && <>
      <header className="grid gap-5 !rounded-2xl border border-line bg-panel p-5 sm:grid-cols-[minmax(0,1fr)_220px] sm:p-7">
        <div>
          <p className="font-mono text-xs uppercase text-paper-dim">{article.regions.join(" · ") || "Region unclassified"} · {article.topics.join(" · ") || "International reporting"}</p>
          <h1 className="mt-2 font-display text-3xl font-semibold leading-tight sm:text-4xl">{article.title}</h1>
          <p className="mt-3 text-sm text-paper-dim">{article.publisher} · {article.date_is_retrieval_time ? "Retrieved " : ""}
            <time dateTime={article.published_at}>{article.published_at.slice(0, 16).replace("T", " ")} UTC</time>
          </p>
          {article.excerpt && <p className="mt-3 max-w-prose text-paper-dim">{article.excerpt}</p>}
          {/^https?:\/\//i.test(article.url) && <a href={article.url} target="_blank" rel="noreferrer"
            className="mt-4 inline-block text-sm text-signal hover:underline">Read original source ↗</a>}
        </div>
        <ArticleImage src={article.thumbnail_url} category={article.topics[0] || "World news"}
          className="aspect-[4/3] w-full max-w-[220px] !rounded-xl border border-line" />
      </header>

      <AnalystAccess onChange={() => { setAccess(value => value + 1); setBriefError(""); setMapError(""); }} />
      <section aria-labelledby="briefing" className="space-y-4 !rounded-xl border border-line bg-panel p-5 sm:p-7">
        <h2 id="briefing" className="font-display text-xl font-semibold">Intelligence briefing</h2>
        {!briefing && <button type="button" className="btn btn-ghost" disabled={!!busy}
          onClick={() => generate("briefing")}>Generate briefing</button>}
        {busy === "briefing" && <p role="status" className="text-paper-dim">Preparing the source-grounded briefing…</p>}
        {briefError && <p role="alert" className="text-alert">{briefError}</p>}
        {briefing && <>
          <p className="font-mono text-xs text-paper-dim">AI-generated · {briefing.provenance.provider} / {briefing.provenance.model} · Based on {briefing.scope}</p>
          <div className="space-y-3">
            <h3 className="font-mono text-xs uppercase text-signal">Publisher reporting</h3>
            <p className="text-paper-dim"><strong className="text-paper">Executive summary. </strong>{briefing.sections.executive_summary}</p>
            <Findings title="Key developments" items={briefing.sections.key_developments} />
            <Findings title="Countries, organisations and actors" items={briefing.sections.actors} />
          </div>
          <div className="space-y-3 border-t border-line pt-4">
            <h3 className="font-mono text-xs uppercase text-caution">Analytical inference</h3>
            <Findings title="Geopolitical implications" items={briefing.sections.geopolitical_implications} />
            <Findings title="Geoeconomic implications" items={briefing.sections.geoeconomic_implications} />
            <Findings title="Potential future developments" items={briefing.sections.potential_developments} />
            <Findings title="Uncertainties and intelligence gaps" items={briefing.sections.uncertainties} />
          </div>
        </>}
      </section>

      <section aria-labelledby="article-intelmap" className="space-y-4 !rounded-xl border border-line bg-panel p-5 sm:p-7">
        <h2 id="article-intelmap" className="font-display text-xl font-semibold">IntelMap</h2>
        <p className="text-sm text-paper-dim">Explore possible developments and their consequences. Likelihoods are uncalibrated analytical estimates.</p>
        {!completedMapId && job?.state !== "failed" && <button type="button" className="btn btn-primary"
          disabled={!!busy || queued} onClick={() => generate("intelmap")}>Generate IntelMap</button>}
        {(busy === "intelmap" || queued) && <p role="status" className="text-sm text-paper-dim">
          {busy === "intelmap" ? "Preparing the briefing and submitting the map request…" : `Generation ${job?.state} · ${job?.stage}`}
        </p>}
        {job?.error && <p className="text-sm text-caution">{job.error}</p>}
        {mapError && <p role="alert" className="text-alert">{mapError}</p>}
        {completedMapId && <Link href={`/intelmap?map=${completedMapId}&node=${selected}`}
          className="inline-block text-sm text-signal hover:underline">Open scenario details and tracking →</Link>}
        {map && <Graph map={map} selected={selected} onSelect={setSelected} />}
      </section>
    </>}
  </div>;
}

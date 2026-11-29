"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { apiUrl } from "@/lib/api-url";
import { researchSession } from "@/lib/research-session";
import { signalApi } from "@/lib/signal-api";

export type ResearchSource = {
  id: string; title: string; publisher: string; content: string; excerpt: string; published_at: string;
  kind: string; original: string; status: string; url: string;
};

function uploadFile(file: File, progress: (value: number) => void) {
  return new Promise<ResearchSource>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", apiUrl(`/api/research/upload?filename=${encodeURIComponent(file.name)}`));
    xhr.timeout = 45000;
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-Research-Session", researchSession());
    xhr.upload.onprogress = event => { if (event.lengthComputable) progress(Math.round(100 * event.loaded / event.total)); };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status === 201) resolve(data);
        else reject(new Error(typeof data?.detail === "string" ? data.detail : "Upload failed."));
      } catch { reject(new Error("Upload failed.")); }
    };
    xhr.onerror = xhr.ontimeout = () => reject(new Error("Upload timed out or the service could not be reached."));
    xhr.send(file);
  });
}

export default function ResearchWorkspace() {
  const [sources, setSources] = useState<ResearchSource[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState<"file" | "url" | "text">("file");
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    signalApi<ResearchSource[]>("/api/research/sources").then(setSources).catch(reason => setError(reason.message));
  }, []);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const data = new FormData(element);
    setBusy(true);
    setError("");
    try {
      let result;
      if (mode === "file") {
        const file = data.get("file");
        if (!(file instanceof File) || !file.size || file.size > 5_000_000) throw new Error("Choose a file up to 5 MB.");
        setProgress(0);
        result = await uploadFile(file, setProgress);
      } else {
        result = await signalApi<ResearchSource>("/api/research/sources", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mode === "url" ? { url: data.get("url") } : { title: data.get("title"), text: data.get("text") }),
        });
      }
      setSources(previous => [result, ...previous]);
      element.reset();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); setProgress(null); }
  }

  async function remove(id: string) {
    setError("");
    try {
      await signalApi<void>(`/api/research/sources/${id}`, { method: "DELETE" });
      setSources(previous => previous.filter(source => source.id !== id));
      setSelected(previous => previous.filter(source => source !== id));
    } catch (reason) { setError((reason as Error).message); }
  }

  const field = "mt-1 block w-full border border-line bg-ink p-2 text-paper";
  return <section className="space-y-4 border border-line bg-panel p-5">
    <h2 className="font-display text-xl font-semibold">Private research sources</h2>
    <p className="text-sm text-paper-dim">Sources are available to the Assistant and IntelMap in this browser tab.</p>
    <div className="flex flex-wrap gap-2">
      {(["file", "url", "text"] as const).map(kind => <button key={kind} type="button" disabled={busy}
        aria-pressed={kind === mode} className={`btn ${kind === mode ? "btn-primary" : "btn-ghost"}`}
        onClick={() => setMode(kind)}>{{ file: "Upload file", url: "Website URL", text: "Paste text" }[kind]}</button>)}
    </div>
    <form className="grid gap-3 text-sm text-paper-dim" onSubmit={add}>
      {mode === "file" && <label>PDF, Word, Excel or text · Up to 5 MB
        <input className={field} type="file" name="file" accept=".pdf,.docx,.xlsx,.txt" required />
      </label>}
      {mode === "url" && <label>Public HTTPS URL<input className={field} type="url" name="url" required /></label>}
      {mode === "text" && <>
        <label>Title<input className={field} name="title" maxLength={180} required /></label>
        <label>Source text<textarea className={field} name="text" rows={5} maxLength={15000} required /></label>
      </>}
      <button className="btn btn-primary justify-self-start" disabled={busy} type="submit">Add source</button>
      {busy && <p role="status">{progress !== null && progress < 100 ? `Uploading · ${progress}%` : "Processing source…"}</p>}
    </form>
    {error && <p role="alert" className="text-alert">{error}</p>}
    <ul className="divide-y divide-line">
      {sources.map(source => <li key={source.id} className="space-y-2 py-3">
        <label className="flex items-start gap-2"><input type="checkbox" checked={selected.includes(source.id)}
          disabled={!selected.includes(source.id) && selected.length >= 8}
          onChange={() => setSelected(previous => previous.includes(source.id) ? previous.filter(id => id !== source.id) : [...previous, source.id])} />
          <span className="break-all">{source.title}</span></label>
        <p className="text-xs text-paper-dim">{source.kind} · {source.status} · {new Date(source.published_at).toLocaleString()}</p>
        <details className="text-sm text-paper-dim"><summary className="cursor-pointer">Preview extracted content</summary>
          <pre className="mt-2 max-h-64 whitespace-pre-wrap break-words overflow-auto">{source.content}</pre>
        </details>
        <button type="button" className="text-sm text-signal" onClick={() => remove(source.id)}>Remove source</button>
      </li>)}
    </ul>
    {!!selected.length && <Link className="btn btn-primary" href={`/intelmap?sources=${selected.join(",")}`}>Use selected sources in IntelMap</Link>}
  </section>;
}

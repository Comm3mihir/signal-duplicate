"use client";

import { rawTimeZones } from "@vvo/tzdb";
import { useEffect, useMemo, useState, type FormEvent } from "react";

const key = "signal.secondary-time-zone";
const fallback = "Asia/Kolkata";
const zones = [
  { value: "UTC", label: "UTC · Coordinated Universal Time", search: "UTC Coordinated Universal Time" },
  ...rawTimeZones.map(zone => ({
    value: zone.name,
    label: `${zone.name.replaceAll("_", " ")} · ${zone.countryName}`,
    search: [zone.countryName, zone.abbreviation, zone.alternativeName, ...zone.group, ...zone.mainCities].join(" "),
  })),
];

function clock(zone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
}

export default function WorldClocks() {
  const [zone, setZone] = useState(fallback);
  const [instant, setInstant] = useState<Date | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [choice, setChoice] = useState("");
  const query = draft.trim().toLowerCase().replaceAll("_", " ");
  const matches = zones.filter(item => `${item.value} ${item.search}`.toLowerCase().replaceAll("_", " ").includes(query));
  const secondary = useMemo(() => clock(zone), [zone]);
  const utc = useMemo(() => clock("UTC"), []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) { clock(saved); setZone(saved); }
    } catch {}
    const tick = () => setInstant(new Date());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  function choose(event: FormEvent) {
    event.preventDefault();
    const match = choice || (query && matches.length === 1 ? matches[0].value : draft.trim());
    try {
      clock(match);
      if (!match || match.startsWith("+") || match.startsWith("-")) throw new RangeError();
      setZone(match);
      try { localStorage.setItem(key, match); } catch {}
      setOpen(false);
    } catch {
      setError("Choose a time zone from the list or enter an IANA time zone.");
    }
  }

  return <div className="relative flex items-center gap-3 whitespace-nowrap font-mono text-[11px] text-paper-dim">
    <span>UTC <b className="font-medium text-paper">{instant ? utc.format(instant) : "–:–:–"}</b></span>
    <button type="button" aria-expanded={open} aria-controls="secondary-zone" aria-label="Change secondary clock time zone"
      className="border-l border-line pl-3 hover:text-signal" title={zone}
      onClick={() => { setOpen(!open); setDraft(""); setChoice(zone); setError(""); }}>
      {zone === fallback ? "IST" : zone.split("/").pop()?.replaceAll("_", " ")}{" "}
      <b className="font-medium text-paper">{instant ? secondary.format(instant) : "–:–:–"}</b> ▾
    </button>
    {open && <form id="secondary-zone" onSubmit={choose}
      onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}
      className="absolute left-0 top-full z-10 mt-2 w-64 space-y-2 whitespace-normal border border-line bg-panel p-3 shadow-lg">
      <label className="block">Search by country, city or time zone
        <input autoFocus value={draft} onChange={event => { setDraft(event.target.value); setChoice(""); setError(""); }}
          className="mt-1 w-full border border-line bg-ink p-2 text-paper" />
      </label>
      {matches.length > 0 && <select aria-label="Matching time zones" size={5} value={choice}
        onChange={event => { setChoice(event.target.value); setError(""); }}
        className="w-full border border-line bg-ink p-1 text-paper">
        {matches.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>}
      {error && <p role="alert" className="text-alert">{error}</p>}
      <button className="btn btn-primary" type="submit">Set clock</button>
    </form>}
  </div>;
}

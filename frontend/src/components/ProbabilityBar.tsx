import type { Forecast } from "@/app/intelmap/types";

export function forecastQuestion(forecast: Forecast) {
  return forecast.original.title.endsWith("?")
    ? forecast.original.title
    : `Will this development occur by ${forecast.deadline.slice(0, 10)} UTC?`;
}

export default function ProbabilityBar({ forecast }: { forecast: Forecast }) {
  const yes = Math.round(forecast.probability * 100);
  const no = 100 - yes;
  return <div className="my-2 space-y-1">
    <div className="flex justify-between gap-2 font-mono text-xs">
      <span className="text-confirmed">YES {yes}%</span>
      <span className="text-paper-dim">NO {no}%</span>
    </div>
    <div role="img" aria-label={`Yes ${yes} percent, No ${no} percent`}
      className="flex h-2 overflow-hidden border border-line">
      <span className="bg-confirmed" style={{ width: `${yes}%` }} />
      <span className="bg-[#526174]" style={{ width: `${no}%` }} />
    </div>
    <p className="text-xs text-paper-dim">Uncalibrated analytical estimate{forecast.parent_id && " · Conditional on parent scenario"}
      {" · "}Updated {(forecast.revisions[0]?.at || forecast.issued_at).slice(0, 16).replace("T", " ")} UTC</p>
  </div>;
}

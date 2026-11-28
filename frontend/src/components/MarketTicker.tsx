type Quote = {
  symbol: string;
  name: string;
  market: string;
  source_url: string;
  status: "delayed" | "stale" | "unavailable";
  value: number | null;
  change_pct: number | null;
  quoted_at: string | null;
  last_success_at: string | null;
};

export type Ticker = { entries: Quote[]; last_success_at: string | null };

const utc = (value: string) => `${value.slice(0, 16).replace("T", " ")} UTC`;

export default function MarketTicker({ ticker }: { ticker?: Ticker }) {
  return <section aria-labelledby="markets-title">
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="markets-title" className="font-display text-xl font-semibold text-paper">Global market indices</h2>
      <p className="font-mono text-xs text-paper-dim">
        Yahoo Finance · Delayed · {ticker?.last_success_at ? `Last successful refresh ${utc(ticker.last_success_at)}` : "Awaiting successful refresh"}
      </p>
    </div>
    <ul tabIndex={0} aria-labelledby="markets-title" className="flex divide-x divide-line overflow-x-auto !rounded-xl border border-line bg-panel">
      {ticker?.entries.map(row => <li key={row.symbol} className="min-w-[160px] flex-1 px-4 py-3">
        <a href={row.source_url} target="_blank" rel="noreferrer" className="whitespace-nowrap text-sm font-semibold hover:text-signal">{row.name}</a>
        <p className="text-xs text-paper-dim">{row.market}</p>
        {row.value !== null && row.change_pct !== null ? <>
          <p className="mt-1 whitespace-nowrap font-mono text-sm">
            {row.value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
            <span className={row.change_pct < 0 ? "text-alert" : row.change_pct > 0 ? "text-confirmed" : "text-paper-dim"}>
              {row.change_pct > 0 ? "+" : ""}{row.change_pct.toFixed(2)}%
            </span>
          </p>
          {row.quoted_at && <p className="mt-1 whitespace-nowrap font-mono text-[10px] text-paper-dim">{utc(row.quoted_at)}</p>}
          {row.status === "stale" && <p className="mt-1 text-xs text-caution">Stale{row.last_success_at && ` · ${utc(row.last_success_at)}`}</p>}
        </> : <p className="mt-2 text-xs text-caution">Unavailable</p>}
      </li>)}
    </ul>
  </section>;
}

"use client";

import { useState } from "react";

export default function ArticleImage({ src, category, className }: {
  src?: string | null; category: string; className: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (src?.startsWith("https://") && failed !== src) {
    // Publisher feed images use arbitrary hosts and are loaded directly by the browser.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={`${className} object-cover`} loading="lazy"
      referrerPolicy="no-referrer" onError={() => setFailed(src)} />;
  }
  return <span className={`${className} flex items-center justify-center bg-panel-2 px-2 text-center font-mono text-[10px] uppercase tracking-wide text-paper-dim`}>
    {category}
  </span>;
}

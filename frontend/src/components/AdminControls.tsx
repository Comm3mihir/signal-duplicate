"use client";

import { useEffect, useState } from "react";

export function useAdminControls() {
  const [enabled, setEnabled] = useState(false);
  const [token, setToken] = useState("");
  useEffect(() => {
    setEnabled(new URLSearchParams(window.location.search).get("admin") === "1");
  }, []);
  return { enabled, token, setToken };
}

export function AdminCredential({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label className="block text-sm text-paper-dim">Administrator credential
    <input type="password" autoComplete="off" value={value} onChange={event => onChange(event.target.value)}
      className="mt-1 block w-full border border-line bg-ink p-2 text-paper" />
  </label>;
}

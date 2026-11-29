export function researchSession() {
  if (typeof window === "undefined") return "";
  try {
    const key = "signal.research.session";
    const saved = sessionStorage.getItem(key);
    if (saved) return saved;
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(key, token);
    return token;
  } catch {
    return "";
  }
}

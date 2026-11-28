import { apiUrl } from "./api-url";

export async function signalApi<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(apiUrl(path), { cache: "no-store", ...options });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const detail = typeof data?.detail === "string" ? data.detail : null;
    throw new Error(detail || (response.status === 422 ? "Check the input fields and try again." :
      `The intelligence service returned HTTP ${response.status}.`));
  }
  return response.json();
}

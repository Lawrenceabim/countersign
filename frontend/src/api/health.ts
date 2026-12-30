export type Health = "ok" | "unavailable";

/** Any failure counts as unavailable, because the visitor can do nothing about the reason. */
export async function fetchHealth(signal?: AbortSignal): Promise<Health> {
  try {
    const response = await fetch("/api/v1/health", { signal });
    if (!response.ok) return "unavailable";
    const body = (await response.json()) as { status?: unknown };
    return body.status === "ok" ? "ok" : "unavailable";
  } catch {
    return "unavailable";
  }
}

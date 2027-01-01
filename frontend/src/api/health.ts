import type { components } from "./schema";

export type Health = components["schemas"]["Answering"];

/** Any failure counts as unavailable, because the visitor can do nothing about the reason. */
export async function fetchHealth(signal?: AbortSignal): Promise<Health> {
  try {
    const response = await fetch("/api/v1/health", { signal });
    if (!response.ok) return "unavailable";
    const body = (await response.json()) as Partial<components["schemas"]["Health"]>;
    return body.status === "ok" ? "ok" : "unavailable";
  } catch {
    return "unavailable";
  }
}

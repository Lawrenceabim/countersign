import { vi } from "vitest";

export type Answer = [status: number, body?: unknown, headers?: Record<string, string>];

/** Answers by "METHOD path". Anything else fails the test. */
export function api(given: Record<string, Answer>) {
  const answers: Record<string, Answer> = { "GET organisations": [200, []], ...given };
  const mock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method} ${url.replace("/api/v1/", "")}`;
    const answer = answers[key];
    if (!answer) throw new Error(`Unexpected call: ${key}`);
    const [status, body, headers] = answer;
    return new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

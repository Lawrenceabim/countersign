import { afterEach, expect, it, vi } from "vitest";
import { call } from "./client";

afterEach(() => vi.unstubAllGlobals());

const csrf = () => new Response(JSON.stringify({ detail: "CSRF Failed: token" }), { status: 403 });

it("tries once more with the new token when another tab has changed it", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(csrf()).mockResolvedValueOnce(new Response("{}"));
  vi.stubGlobal("fetch", fetch);
  expect((await call("DELETE", "session")).ok).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("gives up after the second refusal", async () => {
  const fetch = vi.fn(async () => csrf());
  vi.stubGlobal("fetch", fetch);
  await expect(call("DELETE", "session")).rejects.toThrow("out of date");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("does not repeat a request that the person's role forbids", async () => {
  const fetch = vi.fn(async () => new Response('{"detail":"Not allowed."}', { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  await expect(call("DELETE", "x")).rejects.toThrow("Not allowed.");
  expect(fetch).toHaveBeenCalledTimes(1);
});

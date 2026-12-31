import { afterEach, expect, it, vi } from "vitest";
import { call } from "./client";

afterEach(() => vi.unstubAllGlobals());

const csrf = () =>
  new Response(JSON.stringify({ code: "csrf_failed", detail: "x" }), { status: 403 });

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

it("keeps the words of each field apart from the general message", async () => {
  const body = { code: "invalid", detail: "Check the fields.", fields: { email: ["No.", "Way."] } };
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status: 400 }));
  await expect(call("POST", "x")).rejects.toMatchObject({
    message: "Check the fields.",
    fields: { email: "No. Way." },
    code: "invalid",
  });
});

it("gives a number to report when our server failed, also without a readable body", async () => {
  const headers = { "X-Request-ID": "12ab" };
  vi.stubGlobal("fetch", async () => new Response("<html>", { status: 500, headers }));
  await expect(call("GET", "x")).rejects.toThrow("report it with this number: 12ab");
});

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { slope } from "../components/RiskPyramid";
import { StartPage } from "./StartPage";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const answer = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );

describe("StartPage", () => {
  it("shows its words without WebGL, which this test browser does not have", async () => {
    answer(200, { status: "ok", database: "ok" });
    render(<StartPage />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("before the bench");
    await screen.findByText("The service and its database are running.");
  });

  it("says so when the database is down", async () => {
    answer(503, { status: "unavailable", database: "unavailable" });
    render(<StartPage />);

    await screen.findByText("The service can't be reached right now.");
  });

  it("says so when the network fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("network");
      }),
    );
    render(<StartPage />);

    await screen.findByText("The service can't be reached right now.");
  });
});

describe("slope", () => {
  it("makes each step start where the one above it ends", () => {
    const corners = (step: string) => step.match(/[\d.]+%/g) ?? [];
    expect(corners(slope(1, 4))[0]).toBe(corners(slope(0, 4)).at(-2));
  });
});

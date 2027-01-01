import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Answer, api } from "../test/api";
import { expectAccessible, show } from "../test/show";

const ADA = { id: "u1", email: "ada@example.com", name: "Ada" };
const organisation = (id: string, name: string, ...allowed_actions: string[]) => ({
  id,
  name,
  roles: ["reviewer"],
  allowed_actions,
});
const NORTHWIND = organisation("o1", "Northwind", "view", "read_audit_log");
const CONTOSO = organisation("o2", "Contoso", "view");
const member = (name: string) => ({
  id: name,
  name,
  email: `${name}@example.com`,
  roles: ["reviewer"],
  is_you: false,
});
const signedIn = (...organisations: unknown[]): Record<string, Answer> => ({
  "GET session": [200, { user: ADA }],
  "GET organisations": [200, organisations],
  "GET organisations/o1/systems": [200, []],
  "GET organisations/o2/systems": [200, []],
  "GET organisations/o1/reviews": [200, []],
  "GET organisations/o1/conditions": [200, []],
  "GET organisations/o2/reviews": [200, []],
  "GET organisations/o2/conditions": [200, []],
  "GET organisations/o1/members": [200, [member("Nora")]],
  "GET organisations/o2/members": [200, [member("Carl")]],
  "GET organisations/o1/audit-events": [200, { events: [], has_older: false }],
});
const menuButton = () => screen.findByRole("button", { name: /^Ada/ });

beforeEach(() => vi.stubGlobal("scrollTo", vi.fn()));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("arriving", () => {
  it("leads someone with one organisation straight to it", async () => {
    api(signedIn(NORTHWIND));
    show("/organisations");
    await screen.findByText(/Nothing is registered yet/);
  });

  it("lets someone with several choose", async () => {
    api(signedIn(NORTHWIND, CONTOSO));
    show("/organisations");
    await screen.findByRole("heading", { name: "Your organisations" });
    await expectAccessible();
  });

  it("tells someone without one what to do", async () => {
    api(signedIn());
    show("/organisations");
    await screen.findByText(/Ask an administrator/);
  });

  it("offers another try when the organisations can't be loaded", async () => {
    const answers = signedIn(NORTHWIND);
    answers["GET organisations"] = [502];
    api(answers);
    show("/organisations");
    await screen.findByRole("button", { name: "Try again" });
  });

  it("shows a page of its own for an unknown address", () => {
    show("/nonsense");
    screen.getByRole("heading", { name: "There is nothing here" });
  });
});

describe("the pages of an organisation", () => {
  it("are in the menu only if the person may open them", async () => {
    api(signedIn(NORTHWIND, CONTOSO));
    show("/organisations/o2");
    const pages = within(await screen.findByRole("navigation", { name: "Contoso" }));
    expect(pages.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Overview",
      "AI systems",
      "Reviews",
      "Members",
    ]);
  });

  it("change without loading the session again, and the title takes the focus", async () => {
    const fetch = api(signedIn(NORTHWIND));
    show("/organisations/o1/members");
    fireEvent.click(await screen.findByRole("link", { name: "Audit log" }));
    const title = await screen.findByRole("heading", { name: "Audit log" });
    expect(document.activeElement).toBe(title);
    expect(document.title).toBe("Audit log · Countersign");
    expect(screen.getByRole("link", { name: "Audit log" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(fetch.mock.calls.filter(([url]) => url === "/api/v1/session")).toHaveLength(1);
  });

  it("don't say whether an organisation of someone else exists", async () => {
    api(signedIn(NORTHWIND));
    show("/organisations/o2/members");
    await screen.findByRole("heading", { name: "Not found" });
  });

  it("disappear from the menu once the API refuses them", async () => {
    const answers = signedIn(NORTHWIND);
    answers["GET organisations/o1/audit-events"] = [403, { detail: "Your roles don't allow it." }];
    const fetch = api(answers);
    show("/organisations/o1/members");
    await screen.findByText("Nora");
    answers["GET organisations"] = [200, [organisation("o1", "Northwind", "view")]];
    fetch.mockClear();
    api(answers);
    fireEvent.click(screen.getByRole("link", { name: "Audit log" }));
    await waitFor(() => expect(screen.queryByRole("link", { name: "Audit log" })).toBeNull());
    screen.getByText(/Your role doesn’t include the audit log/);
  });
});

describe("the account menu", () => {
  it("switches to another organisation and shows nothing of the first one", async () => {
    api(signedIn(NORTHWIND, CONTOSO));
    show("/organisations/o1/members");
    await screen.findByText("Nora");
    fireEvent.click(await menuButton());
    await expectAccessible();
    const current = screen.getByRole("link", { name: "Northwind" });
    expect(current.getAttribute("aria-current")).toBe("true");
    fireEvent.click(screen.getByRole("link", { name: "Contoso" }));
    expect(screen.queryByText("Nora")).toBeNull();
    await screen.findByText("Contoso", { selector: "main *" });
    await screen.findByText(/Nothing is registered yet/);
    expect((await menuButton()).getAttribute("aria-expanded")).toBe("false");
  });

  it("closes with Escape and gives the focus back", async () => {
    api(signedIn(NORTHWIND));
    show("/account");
    const button = await menuButton();
    fireEvent.click(button);
    screen.getByRole("link", { name: "Your account" }).focus();
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(screen.queryByRole("link", { name: "Your account" })).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("closes when someone clicks or tabs to something else", async () => {
    api(signedIn(NORTHWIND));
    show("/account");
    const button = await menuButton();
    for (const leave of [
      () => fireEvent.pointerDown(document.body),
      () => screen.getByLabelText("New password").focus(),
    ]) {
      fireEvent.click(button);
      expect(button.getAttribute("aria-expanded")).toBe("true");
      leave();
      await waitFor(() => expect(button.getAttribute("aria-expanded")).toBe("false"));
    }
  });
});

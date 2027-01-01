import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { System, SystemRow, Version } from "../api/systems";
import { type Answer, api } from "../test/api";
import { expectAccessible, show } from "../test/show";

const ADA = { id: "u1", email: "ada@example.com", name: "Ada" };
const SYSTEMS = "organisations/o1/systems";
const member = (id: string, name: string, role: string, is_you = false) => ({
  id,
  name,
  email: `${id}@example.com`,
  roles: [role],
  is_you,
});
const signedIn = (...allowed_actions: string[]): Record<string, Answer> => ({
  "GET session": [200, { user: ADA }],
  "GET organisations": [
    200,
    [{ id: "o1", name: "Northwind", roles: ["contributor"], allowed_actions }],
  ],
  "GET organisations/o1/members": [
    200,
    [member("m1", "Ada", "contributor", true), member("m2", "Ben", "reviewer")],
  ],
  "GET organisations/o1/reviews": [200, []],
  [`GET ${SYSTEMS}/s1/reviews`]: [200, { reviews: [], may_start: false }],
});
const FIRST: Version = {
  number: 1,
  created_at: "2026-12-31T10:00:00Z",
  created_by: "Ada",
  reason: "",
  purpose: "Sorts job applications.",
  vendor: "Acme",
  model: "",
  data_used: "",
  people: "Applicants",
  regions: "",
};
const SECOND: Version = { ...FIRST, number: 2, created_by: "Ben", vendor: "Globex" };
const scout = (versions: Version[], ...allowed_actions: System["allowed_actions"]): System => ({
  id: "s1",
  name: "Scout",
  stage: "in_use",
  in_use_since: null,
  owner: { id: "m1", name: "Ada" },
  versions,
  allowed_actions,
});
const sent = (fetch: ReturnType<typeof api>, method: string) =>
  fetch.mock.calls
    .filter(([, init]) => init?.method === method)
    .map(([, init]) => JSON.parse(String(init?.body)));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => vi.stubGlobal("scrollTo", vi.fn()));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the list", () => {
  const ROWS: SystemRow[] = [
    { id: "s1", name: "Scout", stage: "in_use", owner: null, vendor: "Acme", version: 1 },
    {
      id: "s2",
      name: "Helpdesk",
      stage: "idea",
      owner: { id: "m1", name: "Ada" },
      vendor: "",
      version: 1,
    },
  ];
  const names = () =>
    within(screen.getByRole("list", { name: "AI systems" }))
      .queryAllByRole("link")
      .map((link) => link.textContent);

  it("finds systems by vendor, owner and stage", async () => {
    api({ ...signedIn("view", "register_system"), [`GET ${SYSTEMS}`]: [200, ROWS] });
    show("/organisations/o1/systems");
    await screen.findByText("2 systems");
    await expectAccessible();

    type("Search", "acme");
    expect(names()).toEqual(["Scout"]);
    screen.getByText("1 of 2 systems");
    type("Search", "ada");
    expect(names()).toEqual(["Helpdesk"]);
    type("Stage", "in_use");
    expect(names()).toEqual([]);
  });

  it("offers registering only to those who may", async () => {
    api({ ...signedIn("view"), [`GET ${SYSTEMS}`]: [200, []] });
    show("/organisations/o1/systems");
    await screen.findByText(/A contributor, a reviewer or an administrator can register/);
    expect(screen.queryByRole("link", { name: "Register an AI system" })).toBeNull();
  });
});

describe("registering", () => {
  it("suggests the contributor as owner, and leads to the new system", async () => {
    const fetch = api({
      ...signedIn("view", "register_system"),
      [`POST ${SYSTEMS}`]: [201, scout([FIRST])],
      [`GET ${SYSTEMS}/s1`]: [200, scout([FIRST])],
    });
    show("/organisations/o1/systems/new");
    await screen.findByRole("option", { name: "Ada (you)" });
    expect(screen.queryByRole("option", { name: "Ben" })).toBeNull();
    await expectAccessible();
    type("Name", "Scout");
    type("In use since", "2026-01-01");
    type("Stage", "idea");
    expect(screen.queryByLabelText("In use since")).toBeNull();
    type("Purpose", "Sorts job applications.");
    fireEvent.click(screen.getByRole("button", { name: "Register" }));

    await screen.findByRole("heading", { name: "Scout" });
    expect(sent(fetch, "POST")[0]).toMatchObject({
      name: "Scout",
      stage: "idea",
      in_use_since: null,
      owner_id: "m1",
      vendor: "",
    });
  });
});

describe("one system", () => {
  it("shows what is missing and what each version changed", async () => {
    api({ ...signedIn("view"), [`GET ${SYSTEMS}/s1`]: [200, scout([SECOND, FIRST], "view")] });
    show("/organisations/o1/systems/s1");
    await screen.findByText(/3 of 6 parts are not recorded/);
    screen.getByText("Changed: vendor");
    screen.getByText("Before: Acme");
    screen.getByText("After: Globex");
    expect(screen.queryByRole("button", { name: /Update|Change/ })).toBeNull();
    screen.getByText("Only the owner or a reviewer can change this system.");
    await expectAccessible();
  });

  it("keeps the text when somebody else was faster, and shows what they changed", async () => {
    const answers: Record<string, Answer> = {
      ...signedIn("view"),
      [`GET ${SYSTEMS}/s1`]: [200, scout([FIRST], "view", "edit_system")],
      [`POST ${SYSTEMS}/s1/versions`]: [409, { code: "outdated", detail: "Somebody was faster." }],
    };
    api(answers);
    show("/organisations/o1/systems/s1");
    fireEvent.click(await screen.findByRole("button", { name: "Update the description" }));
    expect(document.activeElement?.textContent).toBe("Update the description");
    expect(screen.queryByRole("button", { name: /Change/ })).toBeNull();
    type("Regions", "Germany");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Somebody was faster.");

    answers[`GET ${SYSTEMS}/s1`] = [200, scout([SECOND, FIRST], "view", "edit_system")];
    answers[`POST ${SYSTEMS}/s1/versions`] = [
      201,
      scout([{ ...SECOND, number: 3, regions: "Germany" }, SECOND, FIRST], "view"),
    ];
    const fetch = api(answers);
    fireEvent.click(screen.getByRole("button", { name: "Show what they changed" }));
    const newer = within(await screen.findByRole("region", { name: "Newer version" }));
    newer.getByText("After: Globex");
    expect((screen.getByLabelText("Regions") as HTMLInputElement).value).toBe("Germany");
    await expectAccessible();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText(/Saved as a new version/);
    expect(sent(fetch, "POST")[0]).toMatchObject({ based_on: 2, regions: "Germany" });
  });

  it("can be left without an owner", async () => {
    const fetch = api({
      ...signedIn("view"),
      [`GET ${SYSTEMS}/s1`]: [200, scout([FIRST], "view", "assign_owner")],
      [`PUT ${SYSTEMS}/s1/owner`]: [200, { ...scout([FIRST], "view"), owner: null }],
    });
    show("/organisations/o1/systems/s1");
    fireEvent.click(await screen.findByRole("button", { name: "Change owner" }));
    await screen.findByRole("option", { name: "Ada (you)" });
    type("Owner", "");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("No owner");
    expect(sent(fetch, "PUT")).toEqual([{ owner_id: null }]);
  });

  it("is not found when it belongs to someone else", async () => {
    api({ ...signedIn("view"), [`GET ${SYSTEMS}/s9`]: [404, { detail: "Not found." }] });
    show("/organisations/o1/systems/s9");
    await screen.findByRole("heading", { name: "Not found" });
  });
});

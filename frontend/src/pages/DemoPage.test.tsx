import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { type Answer, api } from "../test/api";
import { expectAccessible, show } from "../test/show";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const VISITOR = { id: "u1", email: "visitor@example.com", name: "Visitor", is_demo: true };

it("opens the demo only after a click, and then says on every page what it is", async () => {
  const answers: Record<string, Answer> = {
    "GET session": [200, { user: null }],
    "POST demo": [200, { user: VISITOR }],
    "GET organisations": [
      200,
      [{ id: "o1", name: "Linden", roles: ["auditor"], allowed_actions: ["view"] }],
    ],
    "GET organisations/o1/members": [
      200,
      [
        {
          id: "m1",
          name: "Visitor",
          email: VISITOR.email,
          roles: ["auditor"],
          joined_at: "2027-01-01T10:00:00Z",
          is_you: true,
        },
      ],
    ],
  };
  const fetch = api(answers);
  show("/demo");
  const button = screen.getByRole("button", { name: "Open the demo" });
  expect(fetch).not.toHaveBeenCalled();
  await expectAccessible();
  answers["GET session"] = [200, { user: VISITOR }];
  api(answers);
  fireEvent.click(button);
  await screen.findByText(/This is a demo/);
  screen.getByRole("button", { name: "Leave the demo" });
  cleanup();
  show("/organisations/o1/members");
  await screen.findByText("(you)");
  expect(screen.queryByRole("button", { name: /^Leave$/ })).toBeNull();
});

it("says why it doesn't open", async () => {
  api({
    "GET session": [200, { user: null }],
    "POST demo": [400, { code: "signed_in", detail: "You are signed in. Sign out first." }],
  });
  show("/demo");
  fireEvent.click(screen.getByRole("button", { name: "Open the demo" }));
  await screen.findByText("You are signed in. Sign out first.");
});

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toggle } from "../components/RolePicker";
import { type Answer, api } from "../test/api";
import { InvitationPage } from "./InvitationPage";
import { MembersPage } from "./MembersPage";

const ADA = { id: "u1", email: "ada@example.com", name: "Ada" };
const PEOPLE = [
  { id: "m1", name: "Ada", email: ADA.email, roles: ["admin"], is_you: true },
  { id: "m2", name: "Ben", email: "ben@example.com", roles: ["reviewer"], is_you: false },
];
const organisation = (...allowed_actions: string[]) => ({
  id: "o1",
  name: "Northwind",
  roles: ["admin"],
  allowed_actions,
});
const signedIn: Record<string, Answer> = {
  "GET session": [200, { user: ADA }],
  "GET organisations/o1/members": [200, PEOPLE],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("MembersPage", () => {
  it("shows an administrator the controls, but none for their own roles", async () => {
    api({
      ...signedIn,
      "GET organisations": [200, [organisation("view", "manage_members")]],
      "GET organisations/o1/invitations": [200, []],
    });
    render(<MembersPage organisationId="o1" />);

    await screen.findByRole("button", { name: "Change roles of Ben" });
    expect(screen.queryByRole("button", { name: "Change roles of Ada" })).toBeNull();
    screen.getByRole("heading", { name: "Invite someone" });
  });

  it("hides them from everyone else and doesn't ask for the invitations", async () => {
    api({ ...signedIn, "GET organisations": [200, [organisation("view")]] });
    render(<MembersPage organisationId="o1" />);

    await screen.findByText("ben@example.com");
    expect(screen.queryByRole("button", { name: /Change roles|Remove/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Invite someone" })).toBeNull();
    screen.getByRole("button", { name: "Leave" });
  });

  it("says that an organisation of someone else is not found", async () => {
    api({ ...signedIn, "GET organisations": [200, []] });
    render(<MembersPage organisationId="o1" />);
    await screen.findByRole("heading", { name: "Not found" });
  });

  it("asks before it removes someone, and shows why that was refused", async () => {
    const fetch = api({
      ...signedIn,
      "GET organisations": [200, [organisation("view", "manage_members")]],
      "GET organisations/o1/invitations": [200, []],
      "DELETE organisations/o1/members/m2": [400, { detail: "This is the only administrator." }],
    });
    render(<MembersPage organisationId="o1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Remove Ben" }));
    expect(fetch.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
    screen.getByText(/Ben loses access at once/);
    const confirm = screen.getAllByRole("button", { name: "Remove Ben" })[1] as HTMLElement;
    fireEvent.click(confirm);

    await screen.findByText("This is the only administrator.");
  });

  it("shows the invitation link once it exists", async () => {
    api({
      ...signedIn,
      "GET organisations": [200, [organisation("view", "manage_members")]],
      "GET organisations/o1/invitations": [200, []],
      "POST organisations/o1/invitations": [201, { id: "i1", token: "secret" }],
    });
    render(<MembersPage organisationId="o1" />);
    fireEvent.change(await screen.findByLabelText("Email address"), {
      target: { value: "new@example.com" },
    });
    fireEvent.click(screen.getByLabelText(/^Approver/));
    fireEvent.click(screen.getByRole("button", { name: "Create invitation link" }));

    const box = await screen.findByText(/invitation#secret/);
    expect(within(screen.getByRole("status")).getByText(/new@example.com/)).toBeTruthy();
    expect(box.textContent).toBe(`${window.location.origin}/invitation#secret`);
    // The next person starts with the lowest role again.
    expect(screen.getByLabelText<HTMLInputElement>(/^Contributor/).checked).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>(/^Approver/).checked).toBe(false);
  });
});

describe("toggle", () => {
  it("keeps the auditor alone", () => {
    expect(toggle(["reviewer", "admin"], "auditor")).toEqual(["auditor"]);
    expect(toggle(["auditor"], "approver")).toEqual(["approver"]);
    expect(toggle(["approver"], "reviewer")).toEqual(["reviewer", "approver"]);
    expect(toggle(["approver"], "approver")).toEqual([]);
  });
});

describe("InvitationPage", () => {
  const offer = (has_account: boolean) => ({
    organisation: "Northwind",
    email: "new@example.com",
    roles: ["reviewer"],
    has_account,
  });

  it("creates an account for a new person", async () => {
    const fetch = api({
      "GET session": [200, { user: null }],
      "POST invitations/preview": [200, offer(false)],
      "POST invitations/accept": [200, { organisation_id: "o1" }],
    });
    const joined = vi.fn();
    render(<InvitationPage token="secret" onJoined={joined} />);
    fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Nia" } });
    fireEvent.change(screen.getByLabelText("Choose a password"), {
      target: { value: "a long phrase" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    await vi.waitFor(() => expect(joined).toHaveBeenCalledWith("o1"));
    expect(JSON.parse(String(fetch.mock.calls.at(-1)?.[1]?.body))).toEqual({
      token: "secret",
      name: "Nia",
      password: "a long phrase",
    });
    // The token never becomes part of an address that a server sees.
    expect(fetch.mock.calls.some(([url]) => url.includes("secret"))).toBe(false);
  });

  it("asks someone who has an account to sign in", async () => {
    api({
      "GET session": [200, { user: null }],
      "POST invitations/preview": [200, offer(true)],
    });
    render(<InvitationPage token="secret" />);
    const field = await screen.findByLabelText<HTMLInputElement>("Email address");
    expect(field.value).toBe("new@example.com");
    screen.getByRole("button", { name: "Sign in" });
  });

  it("stops someone who is signed in as another person", async () => {
    api({
      "GET session": [200, { user: ADA }],
      "POST invitations/preview": [200, offer(false)],
    });
    render(<InvitationPage token="secret" />);
    await screen.findByText(/you are signed in as ada@example.com/);
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
  });

  it("explains a link that no longer works", async () => {
    api({
      "GET session": [200, { user: null }],
      "POST invitations/preview": [404, { detail: "gone" }],
    });
    render(<InvitationPage token="old" />);
    await screen.findByRole("heading", { name: "This link doesn’t work" });
  });
});

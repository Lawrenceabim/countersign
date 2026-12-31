import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../test/api";
import { AccountPage } from "./AccountPage";

const MARA = { id: "1", email: "mara@example.com", name: "Mara Lindqvist" };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // biome-ignore lint/suspicious/noDocumentCookie: jsdom has no Cookie Store API.
  document.cookie = "csrf=; max-age=0";
});

async function submitSignIn() {
  fireEvent.change(await screen.findByLabelText("Email address"), {
    target: { value: MARA.email },
  });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "a long phrase" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("AccountPage", () => {
  it("signs in, sends the CSRF token and shows the account", async () => {
    // biome-ignore lint/suspicious/noDocumentCookie: jsdom has no Cookie Store API.
    document.cookie = "csrf=token123";
    const fetch = api({
      "GET session": [200, { user: null }],
      "POST session": [200, { user: MARA }],
    });
    render(<AccountPage />);
    await submitSignIn();

    await screen.findByRole("heading", { name: MARA.name });
    const init = fetch.mock.calls.find(([, sent]) => sent?.method === "POST")?.[1];
    expect(init?.headers).toMatchObject({ "X-CSRFToken": "token123" });
    expect(JSON.parse(String(init?.body))).toEqual({
      email: MARA.email,
      password: "a long phrase",
    });
  });

  it("clears the password and keeps the address after a wrong password", async () => {
    const detail = "The email address or password is wrong.";
    api({ "GET session": [200, { user: null }], "POST session": [400, { detail }] });
    render(<AccountPage />);
    await submitSignIn();

    await screen.findByText(detail);
    expect(screen.getByLabelText<HTMLInputElement>("Password").value).toBe("");
    expect(screen.getByLabelText<HTMLInputElement>("Email address").value).toBe(MARA.email);
  });

  it("says how long to wait after too many attempts", async () => {
    api({
      "GET session": [200, { user: null }],
      "POST session": [429, { detail: "throttled" }, { "Retry-After": "601" }],
    });
    render(<AccountPage />);
    await submitSignIn();

    await screen.findByText("Too many attempts. Try again in 11 minutes.");
  });

  it("does not show a sign-in form when the service is down", async () => {
    api({ "GET session": [502] });
    render(<AccountPage />);

    await screen.findByText(/can’t be reached/);
    expect(screen.queryByLabelText("Password")).toBeNull();
  });

  it("lists the organisations with the person's roles", async () => {
    const one = {
      id: "o1",
      name: "Northwind",
      roles: ["reviewer", "approver"],
      allowed_actions: [],
    };
    api({ "GET session": [200, { user: MARA }], "GET organisations": [200, [one]] });
    render(<AccountPage />);

    await screen.findByText("Reviewer, Approver");
    const link = screen.getByRole("link", { name: "Members of Northwind" });
    expect(link.getAttribute("href")).toBe("/organisations/o1/members");
  });

  it("returns to the sign-in form after signing out", async () => {
    api({ "GET session": [200, { user: MARA }], "DELETE session": [204] });
    render(<AccountPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));

    await screen.findByLabelText("Password");
  });

  it("asks for a sign-in when the session has ended meanwhile", async () => {
    api({ "GET session": [200, { user: MARA }], "DELETE session/others": [401, {}] });
    render(<AccountPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out everywhere else" }));

    await screen.findByLabelText("Email address");
  });

  it("puts the reason next to the password that was refused", async () => {
    api({
      "GET session": [200, { user: MARA }],
      "PUT account/password": [
        400,
        { detail: "Check.", fields: { new_password: ["Too common."] } },
      ],
    });
    render(<AccountPage />);
    const field = await screen.findByLabelText("New password");
    fireEvent.change(field, { target: { value: "passwordpassword" } });
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "old" } });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    await screen.findByText("Too common.");
    expect(field.getAttribute("aria-invalid")).toBe("true");
  });
});

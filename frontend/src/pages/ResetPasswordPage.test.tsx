import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { type Answer, api } from "../test/api";
import { expectAccessible, show } from "../test/show";
import { ResetPasswordPage } from "./ResetPasswordPage";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ANSWERS: Record<string, Answer> = {
  "GET session": [200, { user: null }],
  "POST password-reset/preview": [200, { email: "mara@example.com" }],
};
const GONE: Answer = [404, { code: "not_found", detail: "This link has expired." }];

async function save(password: string) {
  fireEvent.change(await screen.findByLabelText("New password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Save the new password" }));
}

it("sets a new password and leads to sign-in", async () => {
  const fetch = api({ ...ANSWERS, "POST password-reset": [204] });
  render(<ResetPasswordPage token="secret" />);
  await save("a different long phrase");
  await screen.findByRole("heading", { name: "Your new password is set" });
  await expectAccessible();
  expect(screen.getByRole("link", { name: "Go to sign-in" }).getAttribute("href")).toBe(
    "/organisations",
  );
  expect(JSON.parse(String(fetch.mock.lastCall?.[1]?.body))).toEqual({
    token: "secret",
    password: "a different long phrase",
  });
});

it("keeps the form when the password is too weak", async () => {
  const fields = { password: ["This password is too common."] };
  api({ ...ANSWERS, "POST password-reset": [400, { code: "invalid", detail: "Check.", fields }] });
  render(<ResetPasswordPage token="secret" />);
  await save("passwordpassword");
  await screen.findByText("This password is too common.");
  await expectAccessible();
});

it("says so when the link doesn't work, also while the form is open", async () => {
  api({ ...ANSWERS, "POST password-reset/preview": GONE });
  render(<ResetPasswordPage token="old" />);
  await screen.findByRole("heading", { name: "This link doesn’t work" });
  cleanup();
  api({ ...ANSWERS, "POST password-reset": GONE });
  render(<ResetPasswordPage token="old" />);
  await save("a different long phrase");
  await screen.findByRole("heading", { name: "This link doesn’t work" });
});

it("explains on the sign-in page what to do", async () => {
  api({ "GET session": [200, { user: null }] });
  show("/organisations");
  fireEvent.click(await screen.findByText("Forgot your password?"));
  screen.getByText(/ask the people who run Countersign for a reset link/);
  await expectAccessible();
});

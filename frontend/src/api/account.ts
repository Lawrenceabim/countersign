import { call } from "./client";
import type { components } from "./schema";

export type User = components["schemas"]["User"];

export const currentUser = async () => (await call("get", "/api/v1/session")).user;

export const signIn = async (email: string, password: string) =>
  (await call("post", "/api/v1/session", { body: { email, password } })).user;

/** Signs a visitor in to the demo, where nobody can change anything. */
export async function openDemo() {
  // A first-time visitor has no CSRF token yet, and this request hands one out.
  await currentUser();
  return (await call("post", "/api/v1/demo")).user;
}

export const signOut = () => call("delete", "/api/v1/session");

export const endOtherSessions = async () => (await call("delete", "/api/v1/session/others")).ended;

export const changePassword = (current: string, next: string) =>
  call("put", "/api/v1/account/password", {
    body: { current_password: current, new_password: next },
  });

/** Whose password the link resets. */
export async function previewReset(token: string) {
  // The first answer brings the cookie that the second request needs.
  await currentUser();
  return (await call("post", "/api/v1/password-reset/preview", { body: { token } })).email;
}

export const resetPassword = (token: string, password: string) =>
  call("post", "/api/v1/password-reset", { body: { token, password } });

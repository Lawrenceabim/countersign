import { call } from "./client";

export type User = { id: string; email: string; name: string };

export async function currentUser(): Promise<User | null> {
  return (await (await call("GET", "session")).json()).user;
}

export async function signIn(email: string, password: string): Promise<User> {
  return (await (await call("POST", "session", { email, password })).json()).user;
}

export async function signOut(): Promise<void> {
  await call("DELETE", "session");
}

export async function endOtherSessions(): Promise<number> {
  return (await (await call("DELETE", "session/others")).json()).ended;
}

export async function changePassword(current: string, next: string): Promise<void> {
  await call("PUT", "account/password", { current_password: current, new_password: next });
}

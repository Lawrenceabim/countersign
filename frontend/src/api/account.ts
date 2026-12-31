export type User = { id: string; email: string; name: string };

/** What went wrong, in words for the person: one message for the form, or one for each field. */
export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;

  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

const UNREACHABLE = "The service can’t be reached right now. Try again in a moment.";

/** The API sets this cookie. Another site can't read it, which is what proves that we are us. */
function csrfToken(): string {
  return document.cookie.match(/(?:^|; )(?:__Host-)?csrf=([^;]+)/)?.[1] ?? "";
}

function waitMessage(response: Response): string {
  const minutes = Math.ceil(Number(response.headers.get("Retry-After") ?? 0) / 60);
  if (minutes < 1) return "Too many attempts. Try again later.";
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

async function toError(response: Response): Promise<ApiError> {
  if (response.status === 429) return new ApiError(429, waitMessage(response));
  if (response.status === 403)
    return new ApiError(403, "This page is out of date. Reload it and try again.");
  if (response.status !== 400) return new ApiError(response.status, UNREACHABLE);
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  for (const [field, words] of Object.entries(body))
    fields[field] = Array.isArray(words) ? words.join(" ") : String(words);
  const { detail = "", ...rest } = fields;
  return new ApiError(400, detail, rest);
}

async function call(method: string, path: string, body?: unknown): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/v1/${path}`, {
      method,
      headers:
        method === "GET"
          ? undefined
          : { "Content-Type": "application/json", "X-CSRFToken": csrfToken() },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, UNREACHABLE);
  }
  if (!response.ok) throw await toError(response);
  return response;
}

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

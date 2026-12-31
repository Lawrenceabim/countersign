/** What went wrong, in words for the person: one message for the form, or one for each field. */
export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;
  /** What kind of refusal this is. Unlike the message, it never changes. */
  readonly code: string;

  constructor(status: number, message: string, fields: Record<string, string> = {}, code = "") {
    super(message);
    this.status = status;
    this.fields = fields;
    this.code = code;
  }
}

/** The body of an error, see `backend/apps/core/errors.py`. */
type Problem = { code?: string; detail?: string; fields?: Record<string, string[]> };

const UNREACHABLE = "The service can’t be reached right now. Try again in a moment.";

const FAILED = new ApiError(0, "Something went wrong. Try again.");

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
  if (response.status === 401) return new ApiError(401, "Your session has ended. Sign in again.");
  if (![400, 403, 404].includes(response.status)) {
    // The header is there whenever our own server answered, whatever the body looks like.
    const number = response.headers.get("X-Request-ID");
    return new ApiError(
      response.status,
      number
        ? `Something went wrong on our side. Try again. If it keeps happening, report it with this number: ${number}`
        : UNREACHABLE,
    );
  }
  const body = (await response.json().catch(() => ({}))) as Problem;
  if (body.code === "csrf_failed")
    return new ApiError(403, "This page is out of date. Reload it and try again.", {}, body.code);
  const fields: Record<string, string> = {};
  for (const [field, words] of Object.entries(body.fields ?? {})) fields[field] = words.join(" ");
  return new ApiError(response.status, body.detail ?? FAILED.message, fields, body.code);
}

export async function call(
  method: string,
  path: string,
  body?: unknown,
  again = false,
): Promise<Response> {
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
  if (response.ok) return response;
  const error = await toError(response);
  // Another tab may have signed in or out, which changes the token. The API refused this request
  // before it did anything, so sending it again with the new token is safe.
  if (error.code === "csrf_failed" && !again) return call(method, path, body, true);
  throw error;
}

export const asApiError = (error: unknown) => (error instanceof ApiError ? error : FAILED);

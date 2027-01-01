import type { components, paths } from "./schema";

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

type Problem = Partial<components["schemas"]["Problem"]>;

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
  if (![400, 403, 404, 409].includes(response.status)) {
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

type Method = "get" | "post" | "put" | "patch" | "delete";
type Operation<M extends Method, P extends keyof paths> = NonNullable<paths[P][M]>;
/** The addresses that understand a method. */
type Address<M extends Method> = {
  [P in keyof paths]: [Operation<M, P>] extends [never] ? never : P;
}[keyof paths];
type Json<T> = T extends { content: { "application/json": infer Body } } ? Body : undefined;
type Result<O> = O extends { responses: infer R }
  ? Json<R[keyof R & (200 | 201 | 204)]>
  : undefined;
type Sent<O> = (O extends { parameters: { path: infer Ids } } ? { ids: Ids } : unknown) &
  (O extends { parameters: { query?: infer Query } }
    ? [Query] extends [undefined]
      ? unknown
      : { query?: Query }
    : unknown) &
  (O extends { requestBody: { content: { "application/json": infer Body } } }
    ? { body: Body }
    : unknown);
type Loose = { ids?: Record<string, string>; query?: Record<string, string>; body?: unknown };

/**
 * Asks the API. The types of what goes out and comes back are made from `backend/openapi.yaml`, so
 * an address or a field that no longer exists stops the build.
 */
export async function call<M extends Method, P extends Address<M>>(
  method: M,
  path: P,
  ...[sent]: unknown extends Sent<Operation<M, P>> ? [] : [Sent<Operation<M, P>>]
): Promise<Result<Operation<M, P>>> {
  const { ids = {}, query = {}, body } = (sent ?? {}) as Loose;
  const asked = new URLSearchParams(query).toString();
  const address =
    path.replace(/\{(\w+)\}/g, (_, name) => encodeURIComponent(ids[name] ?? "")) +
    (asked && `?${asked}`);
  const response = await send(method.toUpperCase(), address, body);
  return (response.status === 204 ? undefined : await response.json()) as Result<Operation<M, P>>;
}

async function send(
  method: string,
  address: string,
  body: unknown,
  again = false,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(address, {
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
  if (error.code === "csrf_failed" && !again) return send(method, address, body, true);
  throw error;
}

export const asApiError = (error: unknown) => (error instanceof ApiError ? error : FAILED);

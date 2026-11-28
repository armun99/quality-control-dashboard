import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m as { default?: ServerEntry }).default ?? (m as unknown as ServerEntry),
    );
  }
  return serverEntryPromise;
}

function brandedErrorResponse(): Response {
  return new Response(renderErrorPage(), {
    status: 500,
    headers: createSecurityHeaders({ "content-type": "text/html; charset=utf-8" }),
  });
}

function createSecurityHeaders(baseHeaders?: HeadersInit): Headers {
  const headers = new Headers(baseHeaders);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-frame-options", "SAMEORIGIN");
  return headers;
}

function isCatastrophicSsrErrorBody(body: string, responseStatus: number): boolean {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return false;
  }

  if (!payload || Array.isArray(payload) || typeof payload !== "object") {
    return false;
  }

  const fields = payload as Record<string, unknown>;
  const expectedKeys = new Set(["message", "status", "unhandled"]);
  if (!Object.keys(fields).every((key) => expectedKeys.has(key))) {
    return false;
  }

  return (
    fields.unhandled === true &&
    fields.message === "HTTPError" &&
    (fields.status === undefined || fields.status === responseStatus)
  );
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
function apiUpstreamBase(): string {
  const fromEnv =
    typeof process !== "undefined" && process.env.API_UPSTREAM
      ? process.env.API_UPSTREAM.trim().replace(/\/+$/, "")
      : "";
  return fromEnv || "http://127.0.0.1:4000";
}

async function proxyApiRequest(
  request: Request,
  pathname: string,
  search: string,
): Promise<Response> {
  const target = `${apiUpstreamBase()}${pathname}${search}`;
  const upstreamRes = await fetch(new Request(target, request));
  const headers = createSecurityHeaders(upstreamRes.headers);
  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers,
  });
}

async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isCatastrophicSsrErrorBody(body, response.status)) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return brandedErrorResponse();
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return new Response("ok", {
        status: 200,
        headers: createSecurityHeaders({ "content-type": "text/plain; charset=utf-8" }),
      });
    }

    if (url.pathname.startsWith("/api") ||
      url.pathname.startsWith("/instruction-media") ||
      url.pathname.startsWith("/best-conversation-media")) {
      try {
        return await proxyApiRequest(request, url.pathname, url.search);
      } catch (error) {
        console.error("[api proxy]", error);
        return new Response(
          JSON.stringify({
            error:
              "API backend unreachable. Run the backend (e.g. `cd backend && npm run dev`) or set API_UPSTREAM.",
          }),
          {
            status: 502,
            headers: createSecurityHeaders({ "content-type": "application/json; charset=utf-8" }),
          },
        );
      }
    }

    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response);
      const headers = createSecurityHeaders(normalized.headers);
      return new Response(normalized.body, {
        status: normalized.status,
        statusText: normalized.statusText,
        headers,
      });
    } catch (error) {
      console.error(error);
      return brandedErrorResponse();
    }
  },
};

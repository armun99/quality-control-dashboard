/**
 * Offline smoke for API-key middleware (no DB / HTTP server).
 * Run: npx tsx scripts/smoke-agent-import-auth.ts
 */
import type { NextFunction, Request, Response } from "express";

import { requireAgentApiKey } from "../src/agent-import.js";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

function mockRes() {
  let statusCode = 200;
  let body: unknown;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
  };
  return {
    res: res as unknown as Response,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    },
  };
}

const prevKey = process.env.AGENT_API_KEY;
delete process.env.AGENT_API_KEY;

{
  const m = mockRes();
  let nextCalled = false;
  requireAgentApiKey({ header: () => "" } as unknown as Request, m.res, (() => {
    nextCalled = true;
  }) as NextFunction);
  assert(m.statusCode === 503 && !nextCalled, "unconfigured → 503");
}

process.env.AGENT_API_KEY = "test-agent-api-key-32chars-minimum!!";

{
  const m = mockRes();
  let nextCalled = false;
  requireAgentApiKey(
    { header: () => "wrong-key-xxxxxxxxxxxxxxxxxxxxxxx" } as unknown as Request,
    m.res,
    (() => {
      nextCalled = true;
    }) as NextFunction,
  );
  assert(m.statusCode === 401 && !nextCalled, "wrong key → 401");
}

{
  const m = mockRes();
  let nextCalled = false;
  requireAgentApiKey(
    { header: () => "test-agent-api-key-32chars-minimum!!" } as unknown as Request,
    m.res,
    (() => {
      nextCalled = true;
    }) as NextFunction,
  );
  assert(nextCalled && m.statusCode === 200, "good key → next()");
}

if (prevKey === undefined) delete process.env.AGENT_API_KEY;
else process.env.AGENT_API_KEY = prevKey;

console.log("smoke-agent-import-auth: OK");

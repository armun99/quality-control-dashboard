import "./load-env.js";

import crypto from "node:crypto";

import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";

import {
  buildLocalDevAuthMe,
  findLocalDevAccountByEmail,
  findLocalDevAccountById,
  isLocalDevAuthEnabled,
  logLocalDevStatus,
  syncLocalDevAccountsToDb,
  verifyLocalDevPassword,
} from "./local-dev.js";
import {
  buildMockManagerDashboard,
  buildMockQcDashboard,
  createMockObjection,
  deleteMockAgentEvaluation,
  fetchMockChangeLog,
  fetchMockConversations,
  fetchMockInstructions,
  fetchMockBestConversations,
  createMockBestConversation,
  updateMockBestConversation,
  deleteMockBestConversation,
  fetchMockObjections,
  fetchMockPresenceOnline,
  fetchMockProfiles,
  fetchMockReviews,
  fetchMockSupportAgents,
  fetchMockUsersDirectory,
  findLatestMockObjectionIdForEval,
  findMockConversation,
  findMockObjection,
  findMockReviewByConversationId,
  getMockAgentEvaluations,
  insertMockEditIfChanged,
  logLocalDevMockStatus,
  isLocalDevMockEnabled,
  patchMockObjectionDiscussed,
  patchMockObjectionAgentSatisfaction,
  patchMockObjectionQc,
  shouldUseLocalMock,
  stripMockObjectionStaffIdentity,
  updateMockAgentEvaluation,
} from "./local-dev-mock.js";
import {
  buildBaselineChanges,
  diffEvaluationChanges,
  filterChangesForAgent,
  type ChangeEntry,
} from "./evaluation-change-log.js";
import { pool, q, qOne } from "./db.js";
import {
  type AppRole,
  ALL_ROLES,
  hasAny,
  canSeeQcIdentity,
  isManagerLike,
} from "./roles.js";
import {
  redactEvaluationForViewer,
  redactHistoryEntryForViewer,
  redactObjectionForViewer,
} from "./qc-identity.js";
import {
  INSTRUCTIONS_PUBLIC_DIR,
  ensureInstructionsDir,
  newArticleId,
  normalizeDocHref,
  normalizeInstructionImageUrl,
  removeInstructionImageFiles,
  saveInstructionImage,
} from "./instruction-storage.js";
import {
  BEST_CONVERSATIONS_PUBLIC_DIR,
  ensureBestConversationsDir,
  newBestConversationId,
  removeBestConversationImageFiles,
  saveBestConversationImage,
} from "./best-conversation-storage.js";
import { isSmtpConfigured, sendPasswordResetEmail } from "./mail.js";
import {
  buildManagerDashboard,
  buildObjectionDashboardMetrics,
  buildQcDashboard,
  buildQcPerformanceReport,
  parseDashboardRangeQuery,
} from "./dashboard-build.js";
import {
  fetchAgentEvaluations,
  parseEvalListFiltersFromQuery,
} from "./evaluation-query.js";
import { evaluationExternalUrlFromEnv } from "./external-links.js";
import {
  bustDashboardCaches,
  bustInstructionsCache,
  bustBestConversationsCache,
  bustUsersDirectoryCache,
  cacheGetOrSet,
  INSTRUCTIONS_CACHE_TTL_MS,
  INSTRUCTIONS_LIST_CACHE_KEY,
  BEST_CONVERSATIONS_CACHE_TTL_MS,
  BEST_CONVERSATIONS_LIST_CACHE_KEY,
  USERS_DIRECTORY_CACHE_KEY,
  USERS_DIRECTORY_CACHE_TTL_MS,
} from "./memory-cache.js";
import {
  DEFAULT_SCORE_THRESHOLDS,
  normalizeScoreThresholds,
  readScoreThresholdsFromDb,
} from "./score-thresholds.js";
import { registerAgentImportRoutes } from "./agent-import.js";
import { registerAgentObjectionRoutes } from "./agent-objections.js";

const PORT = Number(process.env.PORT ?? "4000");
const JWT_SECRET = process.env.JWT_SECRET ?? "";
const COOKIE_NAME = process.env.COOKIE_NAME ?? "qc_session";

/** Same weighted formula used in frontend (src/lib/eval-categories.ts) and import scripts. */
function computeFinalScore(
  tone: number,
  empathy_assurance: number,
  problem_solving: number,
  clarity: number,
): number {
  return Number(
    (tone * 0.2 + empathy_assurance * 0.3 + problem_solving * 0.3 + clarity * 0.2).toFixed(2),
  );
}

const VALID_CONTACT_CHANNELS = new Set(["چت", "تیکت", "تماس"]);

function normalizeContactChannel(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  const s = String(raw).trim();
  return VALID_CONTACT_CHANNELS.has(s) ? s : null;
}

const CHAT_ID_DUPLICATE_ERROR = "چت با این ایدی از قبل ثبت شده است";

function normalizeChatId(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  const s = String(raw).trim();
  return s.length > 0 ? s : null;
}

async function findEvaluationByChatId(
  chatId: string,
  excludeId?: string,
): Promise<{ id: string } | null> {
  if (!chatId) return null;
  if (excludeId) {
    return qOne<{ id: string }>(
      "SELECT id FROM agent_evaluations WHERE chat_id = ? AND id <> ? LIMIT 1",
      [chatId, excludeId],
    );
  }
  return qOne<{ id: string }>("SELECT id FROM agent_evaluations WHERE chat_id = ? LIMIT 1", [
    chatId,
  ]);
}

const SESSION_TTL_HOURS = Number(process.env.SESSION_TTL_HOURS ?? "8");
const SESSION_TTL_MS = Math.max(1, SESSION_TTL_HOURS) * 60 * 60 * 1000;
/** Per-email session overrides (ms). Everyone else uses SESSION_TTL_MS. */
const LONG_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 1 week
const LONG_SESSION_EMAILS = new Set(["info@bitpin.co"]);

function sessionTtlMsFor(email: string): number {
  return LONG_SESSION_EMAILS.has(email.trim().toLowerCase())
    ? LONG_SESSION_TTL_MS
    : SESSION_TTL_MS;
}

type AuthContext = { userId: string; email: string };

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

if (!JWT_SECRET || JWT_SECRET.length < 24) {
  if (process.env.NODE_ENV === "production") {
    console.error("[backend] FATAL: JWT_SECRET must be set to a long random string in production.");
    process.exit(1);
  } else {
    console.warn("[backend] JWT_SECRET is not set. Using insecure default for development only.");
  }
}

function signJwt(userId: string, email: string): string {
  const ttlMs = sessionTtlMsFor(email);
  return jwt.sign({ sub: userId, email }, JWT_SECRET || "development-only-secret-change-me", {
    expiresIn: Math.floor(ttlMs / 1000),
  });
}

function setSessionCookie(res: express.Response, token: string, email: string): void {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === "true",
    sameSite: "lax",
    maxAge: sessionTtlMsFor(email),
    path: "/",
  });
}

function readJwt(token: string): AuthContext | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET || "development-only-secret-change-me") as {
      sub: string;
      email: string;
    };
    return { userId: decoded.sub, email: decoded.email };
  } catch {
    return null;
  }
}

async function rolesFor(userId: string): Promise<AppRole[]> {
  if (isLocalDevAuthEnabled()) {
    const local = findLocalDevAccountById(userId);
    if (local) return [local.role];
  }
  const rows = await q<{ role: AppRole }>("SELECT role FROM user_roles WHERE user_id = ?", [
    userId,
  ]);
  return rows.map((r) => r.role);
}

/**
 * Who may see QC names: managers/supervisors (canSeeQcIdentity) and QC experts.
 * Must NOT use `!isManagerLike` — that incorrectly treated support_agent as allowed.
 */
function viewerSeesQcIdentity(userRoles: AppRole[]): boolean {
  return canSeeQcIdentity(userRoles) || userRoles.includes("qc_expert");
}

async function qcActorIdSet(actorIds: string[], useMock: boolean): Promise<Set<string>> {
  const qcActors = new Set<string>();
  if (actorIds.length === 0) return qcActors;
  if (useMock) {
    for (const id of actorIds) {
      if (findLocalDevAccountById(id)?.role === "qc_expert") qcActors.add(id);
    }
    return qcActors;
  }
  const roleRows = await q<{ user_id: string; role: AppRole }>(
    `SELECT user_id, role FROM user_roles WHERE user_id IN (${actorIds.map(() => "?").join(",")}) AND role = 'qc_expert'`,
    actorIds,
  );
  for (const r of roleRows) qcActors.add(r.user_id);
  return qcActors;
}

function serializeProfile(row: Record<string, unknown>) {
  return {
    ...row,
    is_active: Boolean(Number(row.is_active)),
  };
}

/** Attach evaluator display names for viewers allowed to see QC identity. */
async function withEvaluatorNames(
  rows: Array<Record<string, unknown>>,
  useMock: boolean,
): Promise<Array<Record<string, unknown>>> {
  const ids = [
    ...new Set(rows.map((r) => String(r.evaluator_id ?? "").trim()).filter(Boolean)),
  ];
  if (ids.length === 0) {
    return rows.map((r) => ({ ...r, evaluator_name: r.evaluator_name ?? null }));
  }
  const nameMap = new Map<string, string | null>();
  if (useMock) {
    for (const p of fetchMockProfiles()) {
      nameMap.set(String(p.id), (p.full_name as string | null) ?? null);
    }
  } else {
    const placeholders = ids.map(() => "?").join(",");
    const nameRows = await q<{ id: string; full_name: string | null }>(
      `SELECT id, full_name FROM profiles WHERE id IN (${placeholders})`,
      ids,
    );
    for (const p of nameRows) nameMap.set(String(p.id), p.full_name ?? null);
  }
  return rows.map((r) => ({
    ...r,
    evaluator_name: nameMap.get(String(r.evaluator_id ?? "")) ?? null,
  }));
}

async function bootstrapRoleIfNeeded(
  requested: AppRole,
): Promise<{ role: AppRole; firstUser: boolean }> {
  const cntRow = await qOne<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM users");
  const cnt = Number(cntRow?.cnt ?? 0);
  if (cnt === 0) return { role: "manager", firstUser: true };
  return { role: requested, firstUser: false };
}

async function attachAuth(
  req: express.Request,
  _res: express.Response,
  next: express.NextFunction,
) {
  let token =
    typeof req.cookies?.[COOKIE_NAME] === "string"
      ? (req.cookies[COOKIE_NAME] as string)
      : undefined;
  const authHdr = req.headers.authorization;
  if (!token && authHdr?.startsWith("Bearer ")) token = authHdr.slice(7).trim();

  const ctx = token ? readJwt(token) : null;
  if (ctx) req.auth = ctx;
  next();
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!req.auth) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  next();
}

function requireRoles(...allowed: AppRole[]) {
  return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const rs = await rolesFor(req.auth.userId);
    if (!hasAny(rs, allowed)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  };
}

async function authMe(userId: string) {
  if (isLocalDevAuthEnabled()) {
    const local = findLocalDevAccountById(userId);
    if (local) return buildLocalDevAuthMe(local);
  }

  const [prof, rolesRows] = await Promise.all([
    qOne<
      Record<string, unknown> & {
        id: string;
        full_name: string;
        email: string;
        user_email: string | null;
        is_active: number;
        created_at: Date;
        updated_at: Date;
      }
    >(
      `SELECT p.*, u.email AS user_email
       FROM profiles p
       INNER JOIN users u ON u.id = p.id
       WHERE p.id = ?`,
      [userId],
    ),
    q<{ role: AppRole }>("SELECT role FROM user_roles WHERE user_id = ?", [userId]),
  ]);

  if (!prof) return null;
  if (!prof.is_active) return { inactive: true as const };

  const { user_email: userEmail, ...profileRow } = prof;
  return {
    user: {
      id: prof.id,
      email: userEmail ?? String(prof.email ?? ""),
    },
    profile: serializeProfile(profileRow),
    roles: rolesRows.map((r) => r.role),
  };
}

const app = express();
app.disable("x-powered-by");

ensureInstructionsDir();
const instructionStatic = express.static(INSTRUCTIONS_PUBLIC_DIR, {
  maxAge: process.env.NODE_ENV === "production" ? "7d" : 0,
  fallthrough: true,
});
// SPA page lives at /instructions — images use /instruction-media only.
app.use("/instruction-media", instructionStatic);
app.use("/instructions", instructionStatic); // legacy URLs already in DB

ensureBestConversationsDir();
const bestConversationStatic = express.static(BEST_CONVERSATIONS_PUBLIC_DIR, {
  maxAge: process.env.NODE_ENV === "production" ? "7d" : 0,
  fallthrough: true,
});
app.use("/best-conversation-media", bestConversationStatic);

app.use(
  helmet({
    contentSecurityPolicy: false,
  }),
);

const corsOrigin = process.env.CORS_ORIGIN;
app.use(
  cors({
    origin: corsOrigin || (process.env.NODE_ENV !== "production" ? true : false),
    credentials: true,
  }),
);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later." },
});

const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use("/api/auth/login", authLimiter);
app.use("/api/auth/signup", authLimiter);
app.use("/api/auth/request-reset", authLimiter);
app.use("/api/auth/reset-password", authLimiter);
app.use("/api/auth/change-password", authLimiter);
app.use("/api/", generalLimiter);

app.use(express.json({ limit: "3mb" }));
app.use(cookieParser());
app.use(attachAuth);

/** Agent CSV import + objections (API key) — after attachAuth; no JWT required. */
registerAgentImportRoutes(app);
registerAgentObjectionRoutes(app);

function healthHandler(_req: express.Request, res: express.Response) {
  res.type("text").send("ok");
}

app.get("/health", healthHandler);
app.get("/api/health", healthHandler);

/** Redirect to Gapify/Dana — base URLs live in server env only (not in frontend bundle). */
app.get("/api/external/evaluation/:id", requireAuth, async (req, res) => {
  if (!req.auth) return;

  const evaluationId = String(req.params.id ?? "").trim();
  if (!evaluationId) {
    res.status(400).json({ error: "Invalid evaluation id" });
    return;
  }

  const userRoles = await rolesFor(req.auth.userId);
  const isStaff = hasAny(userRoles, ["manager", "supervisor", "qc_expert"]);

  let chat_id: string | null = null;
  let contact_channel: string | null = null;
  let agent_id: string | null = null;

  if (shouldUseLocalMock(req.auth.userId)) {
    const row = getMockAgentEvaluations().find((e) => String(e.id) === evaluationId);
    if (!row) {
      res.status(404).json({ error: "ارزیابی یافت نشد" });
      return;
    }
    chat_id = row.chat_id != null ? String(row.chat_id) : null;
    contact_channel = row.contact_channel != null ? String(row.contact_channel) : null;
    agent_id = String(row.agent_id);
  } else {
    const row = await qOne<{
      chat_id: string | null;
      contact_channel: string | null;
      agent_id: string;
    }>(
      "SELECT chat_id, contact_channel, agent_id FROM agent_evaluations WHERE id = ? LIMIT 1",
      [evaluationId],
    );
    if (!row) {
      res.status(404).json({ error: "ارزیابی یافت نشد" });
      return;
    }
    chat_id = row.chat_id;
    contact_channel = row.contact_channel;
    agent_id = row.agent_id;
  }

  if (!isStaff && !hasAny(userRoles, ["support_agent"])) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  if (!isStaff && agent_id !== req.auth.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const target = evaluationExternalUrlFromEnv({ refId: chat_id, contactChannel: contact_channel });
  if (!target) {
    res.status(404).json({ error: "لینک خارجی برای این ارزیابی موجود نیست" });
    return;
  }

  res.redirect(302, target);
});

/** --- Auth --- */

app.post("/api/auth/signup", async (req, res) => {
  const emailRaw = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const fullName = typeof req.body?.full_name === "string" ? req.body.full_name.trim() : "";

  // Allow standard emails like: emailaddress@bitpin.co
  // (keeps validation permissive: requires one '@' and at least one '.' in the domain)
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw);

  if (!emailRaw || !emailOk || password.length < 6 || !fullName) {
    res.status(400).json({ error: "Invalid signup payload" });
    return;
  }

  // Public signup always creates support_agent.
  // The first user ever gets manager via bootstrapRoleIfNeeded.
  const { role: finalRole } = await bootstrapRoleIfNeeded("support_agent");

  const existing = await qOne<{ id: string }>("SELECT id FROM users WHERE email = ?", [emailRaw]);
  if (existing) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }

  const userId = crypto.randomUUID();
  const password_hash = bcrypt.hashSync(password, 12);
  const roleRowId = crypto.randomUUID();

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute("INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)", [
      userId,
      emailRaw,
      password_hash,
    ]);
    await conn.execute(
      "INSERT INTO profiles (id, full_name, email, avatar_url, is_active) VALUES (?, ?, ?, NULL, 1)",
      [userId, fullName, emailRaw],
    );
    await conn.execute("INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, ?)", [
      roleRowId,
      userId,
      finalRole,
    ]);
    await conn.commit();
    bustUsersDirectoryCache();
  } catch (e) {
    await conn.rollback();
    console.error(e);
    res.status(500).json({ error: "Signup failed" });
    return;
  } finally {
    conn.release();
  }

  const token = signJwt(userId, emailRaw);
  setSessionCookie(res, token, emailRaw);

  const me = await authMe(userId);
  res.status(201).json(me);
});

app.post("/api/auth/login", async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (!emailOk) {
    res.status(400).json({ error: "Invalid email format" });
    return;
  }

  if (isLocalDevAuthEnabled()) {
    const localAccount = findLocalDevAccountByEmail(email);
    if (localAccount) {
      if (!verifyLocalDevPassword(localAccount, password)) {
        res.status(401).json({ error: "Invalid credentials" });
        return;
      }
      const token = signJwt(localAccount.id, localAccount.email);
      setSessionCookie(res, token, localAccount.email);
      res.json(buildLocalDevAuthMe(localAccount));
      return;
    }
  }

  const user = await qOne<{ id: string; email: string; password_hash: string }>(
    "SELECT id, email, password_hash FROM users WHERE email = ?",
    [email],
  );
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  const inactive = await qOne<{ id: string }>(
    "SELECT id FROM profiles WHERE id = ? AND is_active = 0",
    [user.id],
  );
  if (inactive) {
    res.status(403).json({ error: "Account disabled" });
    return;
  }

  const token = signJwt(user.id, user.email);
  setSessionCookie(res, token, user.email);

  const me = await authMe(user.id);
  res.json(me);
});

app.post("/api/auth/logout", (_req, res) => {
  res.clearCookie(COOKIE_NAME, { path: "/" });
  res.json({ ok: true });
});

app.get("/api/auth/me", async (req, res) => {
  if (!req.auth) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const me = await authMe(req.auth.userId);
  if (!me || "inactive" in me) {
    res.clearCookie(COOKIE_NAME, { path: "/" });
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  res.json(me);
});

/** Password reset — email link when SMTP is configured */
app.post("/api/auth/request-reset", async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const genericMessage = "اگر این ایمیل در سیستم ثبت شده باشد، لینک بازنشانی ارسال می‌شود.";

  if (!email) {
    res.status(400).json({ error: "ایمیل را وارد کنید" });
    return;
  }

  const user = await qOne<{ id: string }>(
    `SELECT u.id FROM users u
     INNER JOIN profiles p ON p.id = u.id
     WHERE u.email = ? AND p.is_active = 1`,
    [email],
  );

  if (user) {
    const plain = crypto.randomBytes(32).toString("hex");
    const hash = crypto.createHash("sha256").update(plain).digest("hex");
    const id = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await q("DELETE FROM password_reset_tokens WHERE user_id = ?", [user.id]);
    await q(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
      [id, user.id, hash, expiresAt],
    );

    const profile = await qOne<{ full_name: string }>(
      "SELECT full_name FROM profiles WHERE id = ?",
      [user.id],
    );
    const baseUrl = (process.env.PUBLIC_APP_URL ?? "").replace(/\/$/, "");
    const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(plain)}`;
    await sendPasswordResetEmail(email, resetUrl, profile?.full_name);
  }

  res.json({
    ok: true,
    message: genericMessage,
    email_sent: isSmtpConfigured() && Boolean(user),
  });
});

app.post("/api/auth/change-password", requireAuth, async (req, res) => {
  if (!req.auth) return;

  const currentPassword =
    typeof req.body?.current_password === "string" ? req.body.current_password : "";
  const newPassword = typeof req.body?.new_password === "string" ? req.body.new_password : "";

  if (newPassword.length < 6) {
    res.status(400).json({ error: "رمز جدید باید حداقل ۶ کاراکتر باشد" });
    return;
  }

  const user = await qOne<{ password_hash: string }>(
    "SELECT password_hash FROM users WHERE id = ?",
    [req.auth.userId],
  );
  if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
    res.status(400).json({ error: "رمز عبور فعلی اشتباه است" });
    return;
  }

  const password_hash = bcrypt.hashSync(newPassword, 12);
  await pool.execute("UPDATE users SET password_hash = ? WHERE id = ?", [
    password_hash,
    req.auth.userId,
  ]);

  res.json({ ok: true });
});

app.post("/api/auth/reset-password", async (req, res) => {
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (token.length < 10 || password.length < 6) {
    res.status(400).json({ error: "رمز جدید باید حداقل ۶ کاراکتر باشد" });
    return;
  }

  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const row = await qOne<{
    id: string;
    user_id: string;
    expires_at: Date;
    used_at: Date | null;
  }>(
    `SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ? LIMIT 1`,
    [hash],
  );

  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: "لینک نامعتبر یا منقضی شده است" });
    return;
  }

  const password_hash = bcrypt.hashSync(password, 12);
  await pool.execute("UPDATE users SET password_hash = ? WHERE id = ?", [
    password_hash,
    row.user_id,
  ]);
  await pool.execute(
    `UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
    [row.id],
  );

  res.json({ ok: true });
});

/** --- Presence (who is on the dashboard now) --- */

const PRESENCE_ONLINE_MINUTES = 5;

app.post("/api/presence/heartbeat", requireAuth, async (req, res) => {
  if (shouldUseLocalMock(req.auth!.userId)) {
    res.json({ ok: true });
    return;
  }
  await q("UPDATE profiles SET last_seen_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND is_active = 1", [
    req.auth!.userId,
  ]);
  res.json({ ok: true });
});

app.get("/api/presence/online", requireAuth, requireRoles("manager", "supervisor"), async (req, res) => {
  if (req.auth && shouldUseLocalMock(req.auth.userId)) {
    res.json(fetchMockPresenceOnline());
    return;
  }
  const rows = await q<{
    id: string;
    full_name: string;
    email: string;
    last_seen_at: string;
    role: AppRole | null;
  }>(
    `SELECT p.id, p.full_name, p.email, p.last_seen_at,
            (SELECT ur.role FROM user_roles ur WHERE ur.user_id = p.id ORDER BY FIELD(ur.role, 'manager', 'supervisor', 'qc_expert', 'support_agent') LIMIT 1) AS role
     FROM profiles p
     WHERE p.is_active = 1
       AND p.last_seen_at >= (NOW(3) - INTERVAL ? MINUTE)
     ORDER BY p.last_seen_at DESC`,
    [PRESENCE_ONLINE_MINUTES],
  );
  res.json({
    windowMinutes: PRESENCE_ONLINE_MINUTES,
    count: rows.length,
    users: rows.map((r) => ({
      id: r.id,
      full_name: r.full_name,
      email: r.email,
      role: r.role ?? "support_agent",
      last_seen_at: r.last_seen_at,
    })),
  });
});

/** --- Profiles / users --- */

app.get("/api/users-directory", requireAuth, requireRoles("manager", "supervisor"), async (req, res) => {
  if (req.auth && shouldUseLocalMock(req.auth.userId)) {
    res.setHeader("Cache-Control", "no-store");
    res.json(fetchMockUsersDirectory());
    return;
  }
  try {
    const payload = await cacheGetOrSet(
      USERS_DIRECTORY_CACHE_KEY,
      async () => {
        const profiles = await q(`SELECT * FROM profiles ORDER BY created_at DESC`);
        const roles = await q<{ id: string; user_id: string; role: AppRole }>(
          `SELECT * FROM user_roles`,
        );
        return { profiles: profiles.map(serializeProfile), roles };
      },
      USERS_DIRECTORY_CACHE_TTL_MS,
    );
    // Do not browser-cache: role/active changes must show up immediately after PATCH.
    res.setHeader("Cache-Control", "no-store");
    res.json(payload);
  } catch (e) {
    console.error("[users-directory] failed:", e);
    res.status(500).json({ error: "خطا در دریافت لیست کاربران" });
  }
});

app.patch("/api/profiles/:id/active", requireAuth, requireRoles("manager"), async (req, res) => {
  const id = req.params.id;
  const is_active = !!req.body?.is_active;

  await q("UPDATE profiles SET is_active = ? WHERE id = ?", [is_active ? 1 : 0, id]);
  bustUsersDirectoryCache();
  res.json({ ok: true });
});

app.patch("/api/users/:id/role", requireAuth, requireRoles("manager"), async (req, res) => {
  const userId = req.params.id;
  const newRole =
    typeof req.body?.role === "string"
      ? (req.body.role as AppRole)
      : ("support_agent" satisfies AppRole);

  const validRoles: AppRole[] = ALL_ROLES;
  if (!validRoles.includes(newRole)) {
    res.status(400).json({ error: "Invalid role" });
    return;
  }

  await q(`DELETE FROM user_roles WHERE user_id = ?`, [userId]);

  await q(`INSERT INTO user_roles (id, user_id, role) VALUES (?, ?, ?)`, [
    crypto.randomUUID(),
    userId,
    newRole,
  ]);

  bustUsersDirectoryCache();
  res.json({ ok: true });
});

app.delete("/api/users/:id", requireAuth, requireRoles("manager"), async (req, res) => {
  if (!req.auth) return;

  const userId = req.params.id;
  if (userId === req.auth.userId) {
    res.status(400).json({ error: "نمی‌توانید حساب خود را حذف کنید" });
    return;
  }

  const exists = await qOne<{ id: string }>("SELECT id FROM users WHERE id = ?", [userId]);
  if (!exists) {
    res.status(404).json({ error: "کاربر یافت نشد" });
    return;
  }

  const targetRoles = await rolesFor(userId);
  if (targetRoles.includes("manager")) {
    const managerCount = await qOne<{ cnt: number }>(
      "SELECT COUNT(DISTINCT user_id) AS cnt FROM user_roles WHERE role = 'manager'",
    );
    if ((managerCount?.cnt ?? 0) <= 1) {
      res.status(400).json({ error: "حداقل یک مدیر باید در سیستم باقی بماند" });
      return;
    }
  }

  await q("DELETE FROM users WHERE id = ?", [userId]);
  bustUsersDirectoryCache();
  res.json({ ok: true });
});

/** --- Conversations --- */

app.get(
  "/api/conversations/dashboard-metrics",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    const { preset, startKey, endKey } = parseDashboardRangeQuery(
      req.query as Record<string, unknown>,
    );
    const cacheKey = `dash:conv-metrics:${preset}:${startKey}:${endKey}`;
    const payload = await cacheGetOrSet(cacheKey, async () =>
      buildObjectionDashboardMetrics(startKey, endKey),
    );
    res.json(payload);
  },
);

app.get(
  "/api/conversations/pending-queue",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    const limRaw = Number(req.query.limit);
    const limit = Math.min(Math.max(Number.isFinite(limRaw) && limRaw > 0 ? limRaw : 8, 1), 50);
    if (req.auth && shouldUseLocalMock(req.auth.userId)) {
      const pending = fetchMockConversations({ userId: req.auth.userId, isStaff: true })
        .filter((c) => c.status === "pending")
        .slice(0, limit)
        .map((c) => ({
          id: c.id,
          customer_name: c.customer_name,
          agent_id: c.agent_id,
          channel: c.channel,
          status: c.status,
          started_at: c.started_at,
        }));
      res.json(pending);
      return;
    }
    const cacheKey = `dash:pending-queue:${limit}`;
    const rows = await cacheGetOrSet(cacheKey, async () =>
      q<Record<string, unknown>>(
        `SELECT id, customer_name, agent_id, channel, status, started_at
         FROM conversations WHERE status = 'pending'
         ORDER BY started_at DESC LIMIT ?`,
        [limit],
      ),
    );
    res.json(rows);
  },
);

app.get("/api/conversations", requireAuth, async (req, res) => {
  if (!req.auth) return;
  const userRoles = await rolesFor(req.auth.userId);
  const isStaff = hasAny(userRoles, ["manager", "supervisor", "qc_expert"]);

  if (shouldUseLocalMock(req.auth.userId)) {
    res.json(fetchMockConversations({ userId: req.auth.userId, isStaff }));
    return;
  }

  let rows = await q<Record<string, unknown>>(
    `SELECT * FROM conversations ORDER BY started_at DESC`,
  );

  if (!hasAny(userRoles, ["manager", "supervisor", "qc_expert"])) {
    rows = rows.filter((c) => c.agent_id === req.auth!.userId);
  }

  // normalize transcript JSON
  const out = rows.map((r) => ({
    ...r,
    transcript:
      typeof r.transcript === "string" ? JSON.parse(r.transcript as string) : r.transcript,
  }));
  res.json(out);
});

app.get("/api/profiles", requireAuth, async (req, res) => {
  if (req.auth && shouldUseLocalMock(req.auth.userId)) {
    res.json(fetchMockProfiles());
    return;
  }
  const rows = await q(`SELECT * FROM profiles ORDER BY created_at DESC`);
  res.json(rows.map(serializeProfile));
});

app.get("/api/conversations/:id", requireAuth, async (req, res) => {
  if (!req.auth) return;
  const id = req.params.id;
  const userRoles = await rolesFor(req.auth.userId);
  const isStaff = hasAny(userRoles, ["manager", "supervisor", "qc_expert"]);

  if (shouldUseLocalMock(req.auth.userId)) {
    const conv = findMockConversation(id);
    if (!conv) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (!isStaff && String(conv.agent_id) !== req.auth.userId) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const agent = fetchMockProfiles().find((p) => String(p.id) === String(conv.agent_id));
    const review = findMockReviewByConversationId(id);
    res.json({
      conv,
      agent: agent ?? null,
      existingReview: review ?? null,
    });
    return;
  }

  const conv = await qOne<Record<string, unknown>>(`SELECT * FROM conversations WHERE id = ?`, [
    id,
  ]);
  if (!conv) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  if (!hasAny(userRoles, ["manager", "supervisor", "qc_expert"]) && conv.agent_id !== req.auth.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  let transcript = conv.transcript;
  if (typeof transcript === "string") transcript = JSON.parse(transcript as string);

  const agentRow = await qOne<Record<string, unknown>>(`SELECT * FROM profiles WHERE id = ?`, [
    conv.agent_id,
  ]);

  const review = await qOne<Record<string, unknown>>(
    `SELECT * FROM reviews WHERE conversation_id = ?`,
    [id],
  );

  res.json({
    conv: { ...conv, transcript },
    agent: agentRow ? serializeProfile(agentRow as Record<string, unknown>) : null,
    existingReview: review ?? null,
  });
});

/** --- Reviews --- */

app.get("/api/reviews", requireAuth, async (req, res) => {
  if (!req.auth) return;

  const userRoles = await rolesFor(req.auth.userId);
  const isStaff = hasAny(userRoles, ["manager", "supervisor", "qc_expert"]);

  if (shouldUseLocalMock(req.auth.userId)) {
    res.json(fetchMockReviews({ userId: req.auth.userId, isStaff }));
    return;
  }

  let rows = await q<Record<string, unknown>>(`SELECT * FROM reviews ORDER BY created_at DESC`);

  if (!hasAny(userRoles, ["manager", "supervisor", "qc_expert"])) {
    rows = rows.filter((r) => r.agent_id === req.auth!.userId);
  }

  res.json(rows);
});

app.put("/api/reviews", requireAuth, requireRoles("manager", "supervisor", "qc_expert"), async (req, res) => {
  if (!req.auth) return;

  const payload = req.body as Record<string, unknown>;
  const conversation_id =
    typeof payload.conversation_id === "string" ? payload.conversation_id : "";
  if (!conversation_id) {
    res.status(400).json({ error: "conversation_id required" });
    return;
  }

  const conv = await qOne<{ id: string; agent_id: string }>(
    `SELECT id, agent_id FROM conversations WHERE id = ?`,
    [conversation_id],
  );
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }

  const reviewer_id = req.auth.userId;

  const reviewRow = await qOne<{ id: string }>(`SELECT id FROM reviews WHERE conversation_id = ?`, [
    conversation_id,
  ]);

  const base = {
    professionalism: Number(payload.professionalism),
    accuracy: Number(payload.accuracy),
    empathy: Number(payload.empathy),
    resolution: Number(payload.resolution),
    response_speed: Number(payload.response_speed),
    final_score: Number(payload.final_score),
    status: String(payload.status ?? "approved"),
    qc_notes: payload.qc_notes ?? null,
    internal_notes: payload.internal_notes ?? null,
    improvement_suggestions: payload.improvement_suggestions ?? null,
  };

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (reviewRow?.id) {
      await conn.execute(
        `
        UPDATE reviews SET
          professionalism=?, accuracy=?, empathy=?, resolution=?, response_speed=?,
          final_score=?, status=?,
          qc_notes=?, internal_notes=?, improvement_suggestions=?
        WHERE id = ?
        `,
        [
          base.professionalism,
          base.accuracy,
          base.empathy,
          base.resolution,
          base.response_speed,
          base.final_score,
          base.status,
          base.qc_notes,
          base.internal_notes,
          base.improvement_suggestions,
          reviewRow.id,
        ],
      );
    } else {
      const id = crypto.randomUUID();
      await conn.execute(
        `
        INSERT INTO reviews (
          id, conversation_id, reviewer_id, agent_id,
          professionalism, accuracy, empathy, resolution, response_speed,
          final_score, status,
          qc_notes, internal_notes, improvement_suggestions
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        )
        `,
        [
          id,
          conversation_id,
          reviewer_id,
          conv.agent_id,
          base.professionalism,
          base.accuracy,
          base.empathy,
          base.resolution,
          base.response_speed,
          base.final_score,
          base.status,
          base.qc_notes,
          base.internal_notes,
          base.improvement_suggestions,
        ],
      );
    }

    await conn.execute(`UPDATE conversations SET status = ? WHERE id = ?`, ["reviewed", conv.id]);

    await conn.commit();
  } catch (e) {
    await conn.rollback();
    console.error(e);
    res.status(500).json({ error: "Save failed" });
    return;
  } finally {
    conn.release();
  }

  bustDashboardCaches();
  res.json({ ok: true });
});

/** --- Agents list for QC --- */

app.get(
  "/api/support-agents",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (_req, res) => {
    if (isLocalDevMockEnabled()) {
      res.json(fetchMockSupportAgents());
      return;
    }
    if (_req.auth && shouldUseLocalMock(_req.auth.userId)) {
      res.json(fetchMockSupportAgents());
      return;
    }
    const agentIds = (
      await q<{ user_id: string }>(`SELECT DISTINCT user_id FROM user_roles WHERE role = ?`, [
        "support_agent",
      ])
    ).map((r) => r.user_id);

    if (agentIds.length === 0) {
      res.json([]);
      return;
    }

    const placeholders = agentIds.map(() => "?").join(",");
    const profs = await q<Record<string, unknown>>(
      `SELECT * FROM profiles WHERE id IN (${placeholders})`,
      agentIds,
    );
    res.json(profs.map(serializeProfile));
  },
);

/** QC expert profiles only (for objection «کارشناس QC» filter — not managers). */
app.get(
  "/api/qc-evaluators",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    if (isLocalDevMockEnabled() || (req.auth && shouldUseLocalMock(req.auth.userId))) {
      const rows = fetchMockProfiles().filter((p) => {
        const acc = findLocalDevAccountById(String(p.id));
        return acc?.role === "qc_expert";
      });
      res.json(rows.map(serializeProfile));
      return;
    }
    const ids = (
      await q<{ user_id: string }>(
        `SELECT DISTINCT user_id FROM user_roles WHERE role = ?`,
        ["qc_expert"],
      )
    ).map((r) => r.user_id);
    if (ids.length === 0) {
      res.json([]);
      return;
    }
    const placeholders = ids.map(() => "?").join(",");
    const profs = await q<Record<string, unknown>>(
      `SELECT * FROM profiles WHERE id IN (${placeholders}) ORDER BY full_name ASC`,
      ids,
    );
    res.json(profs.map(serializeProfile));
  },
);

/** --- Dashboards (cached, shared across managers/QC) --- */

app.get(
  "/api/dashboard/manager",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    const { preset, startKey, endKey } = parseDashboardRangeQuery(
      req.query as Record<string, unknown>,
    );
    const cacheKey = `dash:manager:${preset}:${startKey}:${endKey}`;
    try {
      const payload =
        shouldUseLocalMock(req.auth!.userId)
          ? buildMockManagerDashboard(preset, startKey, endKey)
          : await cacheGetOrSet(cacheKey, () =>
              buildManagerDashboard(preset, startKey, endKey),
            );
      // Post-cache redaction: the shared cache entry stays viewer-agnostic.
      if (!viewerSeesQcIdentity(await rolesFor(req.auth!.userId))) {
        const p = payload as { metrics?: Record<string, unknown> };
        res.json({ ...p, metrics: { ...p.metrics, qcStats: [] } });
        return;
      }
      res.json(payload);
    } catch (e) {
      console.error("[dashboard/manager]", e);
      res.status(500).json({ error: "خطا در بارگذاری داشبورد" });
    }
  },
);

/** Baseline final_score at objection time — for «نمره بدون اعمال اعتراض». */
app.get(
  "/api/evaluation-baselines",
  requireAuth,
  requireRoles("manager", "supervisor"),
  async (req, res) => {
  const raw = typeof req.query.ids === "string" ? req.query.ids : "";
  const ids = [
    ...new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ].slice(0, 2000);
  if (ids.length === 0) {
    res.json({ baselines: {} as Record<string, number> });
    return;
  }
  try {
    if (shouldUseLocalMock(req.auth!.userId)) {
      res.json({ baselines: {} as Record<string, number> });
      return;
    }
    const placeholders = ids.map(() => "?").join(",");
    const rows = await q<{ evaluation_id: string; changes: unknown }>(
      `SELECT evaluation_id, changes FROM evaluation_change_log
       WHERE event_type = 'baseline' AND evaluation_id IN (${placeholders})`,
      ids,
    );
    const baselines: Record<string, number> = {};
    for (const r of rows) {
      let changes = r.changes;
      if (typeof changes === "string") {
        try {
          changes = JSON.parse(changes);
        } catch {
          continue;
        }
      }
      if (!Array.isArray(changes)) continue;
      const scoreEntry = changes.find(
        (c: { field?: string; to?: unknown }) => c?.field === "final_score",
      );
      if (scoreEntry && scoreEntry.to != null && Number.isFinite(Number(scoreEntry.to))) {
        baselines[String(r.evaluation_id)] = Number(scoreEntry.to);
      }
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ baselines });
  } catch (e) {
    console.error("[evaluation-baselines]", e);
    res.status(500).json({ error: "خطا در دریافت امتیاز پایه" });
  }
});

app.get(
  "/api/dashboard/qc-performance",
  requireAuth,
  requireRoles("manager"),
  async (req, res) => {
    const { preset, startKey, endKey } = parseDashboardRangeQuery(
      req.query as Record<string, unknown>,
    );
    const cacheKey = `dash:qc-performance:${preset}:${startKey}:${endKey}`;
    try {
      if (shouldUseLocalMock(req.auth!.userId)) {
        res.setHeader("Cache-Control", "no-store");
        res.json({ rows: [] });
        return;
      }
      const payload = await cacheGetOrSet(cacheKey, () =>
        buildQcPerformanceReport(startKey, endKey),
      );
      res.setHeader("Cache-Control", "no-store");
      res.json(payload);
    } catch (e) {
      console.error("[dashboard/qc-performance]", e);
      res.status(500).json({ error: "خطا در بارگذاری ارزیابی عملکرد QC" });
    }
  },
);

app.get(
  "/api/dashboard/qc",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    const { preset, startKey, endKey } = parseDashboardRangeQuery(
      req.query as Record<string, unknown>,
    );
    const cacheKey = `dash:qc:${req.auth!.userId}:${preset}:${startKey}:${endKey}`;
    try {
      const payload =
        shouldUseLocalMock(req.auth!.userId)
          ? buildMockQcDashboard(preset, startKey, endKey, req.auth!.userId)
          : await cacheGetOrSet(cacheKey, () =>
              buildQcDashboard(preset, startKey, endKey, req.auth!.userId),
            );
      res.json(payload);
    } catch (e) {
      console.error("[dashboard/qc]", e);
      res.status(500).json({ error: "خطا در بارگذاری داشبورد" });
    }
  },
);

/** --- Agent evaluations --- */

app.get("/api/agent-evaluations", requireAuth, async (req, res) => {
  if (!req.auth) return;

  const userRoles = await rolesFor(req.auth.userId);
  const isStaff = hasAny(userRoles, ["manager", "supervisor", "qc_expert"]);
  const filters = parseEvalListFiltersFromQuery(req.query as Record<string, unknown>);
  const seeQc = viewerSeesQcIdentity(userRoles);
  // Supervisors must not attribute rows to a QC by filtering on evaluator_id.
  if (!seeQc) delete filters.evaluator_id;

  try {
    const rows = await fetchAgentEvaluations(filters, {
      isStaff,
      userId: req.auth.userId,
      actingUserId: req.auth.userId,
    });
    const useMock = shouldUseLocalMock(req.auth.userId);
    const withNames = seeQc
      ? await withEvaluatorNames(rows as Array<Record<string, unknown>>, useMock)
      : (rows as Array<Record<string, unknown>>);
    // Redact for anyone who must not see QC identity (including support_agent).
    res.json(
      seeQc
        ? withNames
        : withNames.map((r) =>
            redactEvaluationForViewer(r as { evaluator_id?: string | null }, false),
          ),
    );
  } catch (e) {
    console.error("[agent-evaluations]", e);
    res.status(500).json({ error: "خطا در دریافت ارزیابی‌ها" });
  }
});

app.put(
  "/api/agent-evaluations",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    if (!req.auth) return;

    const p = req.body as Record<string, unknown>;
    const agent_id = String(p.agent_id ?? "");
    if (!agent_id) {
      res.status(400).json({ error: "agent_id required" });
      return;
    }

    const tagsRaw = Array.isArray(p.tags) ? (p.tags as string[]) : [];
    const contact_channel = normalizeContactChannel(p.contact_channel);
    if (!contact_channel) {
      res.status(400).json({ error: "کانال ارتباطی (چت، تیکت یا تماس) الزامی است" });
      return;
    }

    const chat_id = normalizeChatId(p.chat_id);
    if (chat_id) {
      const existing = await findEvaluationByChatId(chat_id);
      if (existing) {
        res.status(409).json({ error: CHAT_ID_DUPLICATE_ERROR });
        return;
      }
    }

    const payload = {
      evaluator_id: req.auth.userId,
      agent_id,
      chat_id,
      chat_topic: p.chat_topic ? String(p.chat_topic).trim() : null,
      contact_channel,
      period_type: String(p.period_type ?? "daily"),
      period_date: String(p.period_date ?? "").slice(0, 10),
      tone: Number(p.tone),
      empathy_assurance: Number(p.empathy_assurance),
      problem_solving: Number(p.problem_solving),
      clarity: Number(p.clarity),
      final_score: computeFinalScore(
        Number(p.tone),
        Number(p.empathy_assurance),
        Number(p.problem_solving),
        Number(p.clarity),
      ),
      tags: tagsRaw.length > 0 ? JSON.stringify(tagsRaw) : null,
      notes: p.notes ?? null,
      internal_notes: p.internal_notes ?? null,
    };

    const id = crypto.randomUUID();
    await q(
      `
      INSERT INTO agent_evaluations (
        id, agent_id, evaluator_id, chat_id, chat_topic, contact_channel, period_type, period_date,
        tone, empathy_assurance, problem_solving, clarity,
        final_score, tags, notes, internal_notes
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        id,
        payload.agent_id,
        payload.evaluator_id,
        payload.chat_id,
        payload.chat_topic,
        payload.contact_channel,
        payload.period_type,
        payload.period_date,
        payload.tone,
        payload.empathy_assurance,
        payload.problem_solving,
        payload.clarity,
        payload.final_score,
        payload.tags,
        payload.notes,
        payload.internal_notes,
      ],
    );

    bustDashboardCaches();
    res.json({ ok: true });
  },
);

app.get("/api/agent-evaluations/:id", requireAuth, async (req, res) => {
  if (!req.auth) return;
  const id = String(req.params.id);
  const userRoles = await rolesFor(req.auth.userId);
  const isStaff = hasAny(userRoles, ["manager", "supervisor", "qc_expert"]);
  const seeQc = viewerSeesQcIdentity(userRoles);

  if (shouldUseLocalMock(req.auth.userId)) {
    const row = getMockAgentEvaluations().find((r) => String(r.id) === id);
    if (!row) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (!isStaff && String(row.agent_id) !== req.auth.userId) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    if (!isStaff) {
      const { internal_notes: _n, ...rest } = row;
      res.json(
        redactEvaluationForViewer(
          rest as { evaluator_id?: string | null; evaluator_name?: string | null },
          false,
        ),
      );
      return;
    }
    const [enriched] = seeQc
      ? await withEvaluatorNames([row as Record<string, unknown>], true)
      : [row as Record<string, unknown>];
    res.json(redactEvaluationForViewer(enriched, seeQc));
    return;
  }

  const row = await qOne<Record<string, unknown>>(`SELECT * FROM agent_evaluations WHERE id = ?`, [
    id,
  ]);
  if (!row) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (!isStaff && String(row.agent_id) !== req.auth.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  if (!isStaff) {
    const { internal_notes: _n, ...rest } = row;
    res.json(
      redactEvaluationForViewer(
        rest as { evaluator_id?: string | null; evaluator_name?: string | null },
        false,
      ),
    );
    return;
  }
  const [enriched] = seeQc ? await withEvaluatorNames([row], false) : [row];
  res.json(redactEvaluationForViewer(enriched, seeQc));
});

app.patch(
  "/api/agent-evaluations/:id",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    if (!req.auth) return;
    const id = String(req.params.id);
    const p = req.body as Record<string, unknown>;
    const tone = p.tone != null ? Number(p.tone) : null;
    const empathy_assurance = p.empathy_assurance != null ? Number(p.empathy_assurance) : null;
    const problem_solving = p.problem_solving != null ? Number(p.problem_solving) : null;
    const clarity = p.clarity != null ? Number(p.clarity) : null;
    const patchFinalScore =
      tone != null && empathy_assurance != null && problem_solving != null && clarity != null
        ? computeFinalScore(tone, empathy_assurance, problem_solving, clarity)
        : p.final_score != null
          ? Number(p.final_score)
          : null;

    if (p.contact_channel !== undefined && p.contact_channel !== null) {
      const patchContactChannel = normalizeContactChannel(p.contact_channel);
      if (!patchContactChannel) {
        res.status(400).json({ error: "کانال ارتباطی نامعتبر است" });
        return;
      }
    }

    if (shouldUseLocalMock(req.auth.userId)) {
      const userRoles = await rolesFor(req.auth.userId);
      const isManager = isManagerLike(userRoles);
      const patch: Record<string, unknown> = {};
      if (p.chat_id !== undefined) patch.chat_id = normalizeChatId(p.chat_id);
      if (p.chat_topic !== undefined) {
        patch.chat_topic = p.chat_topic ? String(p.chat_topic).trim() : null;
      }
      if (p.contact_channel !== undefined) {
        patch.contact_channel =
          p.contact_channel === null ? null : normalizeContactChannel(p.contact_channel);
      }
      if (p.period_type != null) patch.period_type = String(p.period_type);
      if (p.period_date != null) patch.period_date = String(p.period_date).slice(0, 10);
      if (tone != null) patch.tone = tone;
      if (empathy_assurance != null) patch.empathy_assurance = empathy_assurance;
      if (problem_solving != null) patch.problem_solving = problem_solving;
      if (clarity != null) patch.clarity = clarity;
      if (patchFinalScore != null) patch.final_score = patchFinalScore;
      if (p.tags !== undefined) patch.tags = p.tags;
      if (p.notes !== undefined) patch.notes = p.notes;
      if (p.internal_notes !== undefined) patch.internal_notes = p.internal_notes;

      if (Object.keys(patch).length === 0) {
        res.status(400).json({ error: "هیچ فیلدی برای بروزرسانی ارسال نشده است" });
        return;
      }

      const result = updateMockAgentEvaluation(id, patch, req.auth.userId, isManager);
      if (result.status === "not_found") {
        res.status(404).json({ error: "Not found" });
        return;
      }
      if (result.status === "forbidden") {
        res.status(403).json({ error: "Forbidden" });
        return;
      }

      const objectionId = findLatestMockObjectionIdForEval(id);
      if (objectionId) {
        insertMockEditIfChanged(
          objectionId,
          id,
          req.auth.userId,
          result.before,
          result.after,
        );
      }
      bustDashboardCaches();
      res.json({ ok: true });
      return;
    }

    if (p.chat_id !== undefined) {
      const nextChatId = normalizeChatId(p.chat_id);
      if (nextChatId) {
        const duplicate = await findEvaluationByChatId(nextChatId, id);
        if (duplicate) {
          res.status(409).json({ error: CHAT_ID_DUPLICATE_ERROR });
          return;
        }
      }
    }

    const before = await qOne<Record<string, unknown>>(
      `SELECT tone, empathy_assurance, problem_solving, clarity, final_score,
              notes, internal_notes, tags, chat_id, chat_topic, contact_channel,
              period_type, period_date, evaluator_id
       FROM agent_evaluations WHERE id = ?`,
      [id],
    );
    if (!before) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const userRoles = await rolesFor(req.auth.userId);
    if (!isManagerLike(userRoles) && before.evaluator_id !== req.auth.userId) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    // Build SET dynamically so null/empty clears fields (COALESCE blocked tag/note removal).
    const sets: string[] = [];
    const vals: unknown[] = [];

    if (p.chat_id !== undefined) {
      sets.push("chat_id = ?");
      vals.push(normalizeChatId(p.chat_id));
    }
    if (p.chat_topic !== undefined) {
      sets.push("chat_topic = ?");
      vals.push(p.chat_topic ? String(p.chat_topic).trim() : null);
    }
    if (p.contact_channel !== undefined) {
      sets.push("contact_channel = ?");
      vals.push(
        p.contact_channel === null ? null : normalizeContactChannel(p.contact_channel),
      );
    }
    if (p.period_type != null) {
      sets.push("period_type = ?");
      vals.push(String(p.period_type));
    }
    if (p.period_date != null) {
      sets.push("period_date = ?");
      vals.push(String(p.period_date).slice(0, 10));
    }
    if (tone != null) {
      sets.push("tone = ?");
      vals.push(tone);
    }
    if (empathy_assurance != null) {
      sets.push("empathy_assurance = ?");
      vals.push(empathy_assurance);
    }
    if (problem_solving != null) {
      sets.push("problem_solving = ?");
      vals.push(problem_solving);
    }
    if (clarity != null) {
      sets.push("clarity = ?");
      vals.push(clarity);
    }
    if (patchFinalScore != null) {
      sets.push("final_score = ?");
      vals.push(patchFinalScore);
    }
    if (p.tags !== undefined) {
      sets.push("tags = ?");
      vals.push(
        Array.isArray(p.tags) && (p.tags as string[]).length > 0
          ? JSON.stringify(p.tags)
          : null,
      );
    }
    if (p.notes !== undefined) {
      sets.push("notes = ?");
      vals.push(p.notes ? String(p.notes) : null);
    }
    if (p.internal_notes !== undefined) {
      sets.push("internal_notes = ?");
      vals.push(p.internal_notes ? String(p.internal_notes) : null);
    }

    if (sets.length === 0) {
      res.status(400).json({ error: "هیچ فیلدی برای بروزرسانی ارسال نشده است" });
      return;
    }

    vals.push(id);
    await q(`UPDATE agent_evaluations SET ${sets.join(", ")} WHERE id = ?`, vals);

    const after = await qOne<Record<string, unknown>>(
      `SELECT tone, empathy_assurance, problem_solving, clarity, final_score,
              notes, internal_notes, tags, chat_id, chat_topic, contact_channel,
              period_type, period_date
       FROM agent_evaluations WHERE id = ?`,
      [id],
    );
    const latest = await qOne<{ id: string }>(
      `SELECT id FROM evaluation_objections WHERE evaluation_id = ? ORDER BY created_at DESC LIMIT 1`,
      [id],
    );
    if (latest && after && before) {
      const changes = diffEvaluationChanges(before, after);
      if (changes.length > 0) {
        await q(
          `INSERT INTO evaluation_change_log (id, objection_id, evaluation_id, changed_by, event_type, changes)
           VALUES (?, ?, ?, ?, 'edit', ?)`,
          [crypto.randomUUID(), latest.id, id, req.auth.userId, JSON.stringify(changes)],
        );
      }
    }

    bustDashboardCaches();
    res.json({ ok: true });
  },
);

app.delete(
  "/api/agent-evaluations/:id",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    if (!req.auth) return;
    const { id } = req.params;
    const userRoles = await rolesFor(req.auth.userId);
    const isManager = isManagerLike(userRoles);

    if (shouldUseLocalMock(req.auth.userId)) {
      const result = deleteMockAgentEvaluation(id, req.auth.userId, isManager);
      if (result === "not_found") {
        res.status(404).json({ error: "Not found" });
        return;
      }
      if (result === "forbidden") {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      bustDashboardCaches();
      res.json({ ok: true });
      return;
    }

    const row = await qOne<{ id: string; evaluator_id: string }>(
      "SELECT id, evaluator_id FROM agent_evaluations WHERE id = ?",
      [id],
    );
    if (!row) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (!isManager && row.evaluator_id !== req.auth.userId) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    await q("DELETE FROM agent_evaluations WHERE id = ?", [id]);
    bustDashboardCaches();
    res.json({ ok: true });
  },
);

type InstructionRow = {
  id: string;
  person_name: string;
  title: string;
  href: string;
  image_path: string | null;
  sort_order: number;
};

function mapInstructionRow(row: InstructionRow) {
  return {
    id: row.id,
    person_name: row.person_name,
    title: row.title,
    href: row.href,
    image_url: normalizeInstructionImageUrl(row.image_path),
  };
}

app.get(
  "/api/instructions",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert", "support_agent"),
  async (_req, res) => {
    if (_req.auth && shouldUseLocalMock(_req.auth.userId)) {
      res.json(fetchMockInstructions());
      return;
    }
    try {
      const payload = await cacheGetOrSet(
        INSTRUCTIONS_LIST_CACHE_KEY,
        async () => {
          const rows = await q<InstructionRow>(
            "SELECT id, person_name, title, href, image_path, sort_order FROM instruction_articles ORDER BY sort_order ASC, created_at DESC",
          );
          return rows.map(mapInstructionRow);
        },
        INSTRUCTIONS_CACHE_TTL_MS,
      );
      res.setHeader("Cache-Control", "private, max-age=120");
      res.json(payload);
    } catch (e) {
      console.error("[instructions] list failed:", e);
      res.status(500).json({ error: "خطا در دریافت دستورالعمل‌ها" });
    }
  },
);

app.post(
  "/api/instructions",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    const person_name = String(req.body?.person_name ?? "").trim();
    const title = String(req.body?.title ?? "").trim();
    const href = normalizeDocHref(req.body?.href);
    if (!person_name || !title || !href) {
      res.status(400).json({ error: "نام، عنوان و لینک معتبر الزامی است" });
      return;
    }
    const id = newArticleId();
    let image_path: string | null = null;
    if (req.body?.image_base64) {
      image_path = await saveInstructionImage(id, req.body.image_base64);
      if (!image_path) {
        res.status(400).json({ error: "تصویر نامعتبر یا بزرگ‌تر از ۲ مگابایت است" });
        return;
      }
    }
    const sort_order = Math.max(0, Number(req.body?.sort_order ?? 0) || 0);
    await q(
      "INSERT INTO instruction_articles (id, person_name, title, href, image_path, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
      [id, person_name, title, href, image_path, sort_order],
    );
    const row = await qOne<InstructionRow>(
      "SELECT id, person_name, title, href, image_path, sort_order FROM instruction_articles WHERE id = ?",
      [id],
    );
    bustInstructionsCache();
    res.status(201).json(mapInstructionRow(row!));
  },
);

app.put(
  "/api/instructions/:id",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    const id = String(req.params.id);
    const existing = await qOne<InstructionRow>(
      "SELECT id, person_name, title, href, image_path, sort_order FROM instruction_articles WHERE id = ?",
      [id],
    );
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const person_name = String(req.body?.person_name ?? "").trim();
    const title = String(req.body?.title ?? "").trim();
    const href = normalizeDocHref(req.body?.href);
    if (!person_name || !title || !href) {
      res.status(400).json({ error: "نام، عنوان و لینک معتبر الزامی است" });
      return;
    }
    let image_path = existing.image_path;
    if (req.body?.remove_image === true) {
      await removeInstructionImageFiles(id);
      image_path = null;
    } else if (req.body?.image_base64) {
      await removeInstructionImageFiles(id);
      const saved = await saveInstructionImage(id, req.body.image_base64);
      if (!saved) {
        res.status(400).json({ error: "تصویر نامعتبر یا بزرگ‌تر از ۲ مگابایت است" });
        return;
      }
      image_path = saved;
    }
    await q(
      "UPDATE instruction_articles SET person_name = ?, title = ?, href = ?, image_path = ? WHERE id = ?",
      [person_name, title, href, image_path, id],
    );
    const row = await qOne<InstructionRow>(
      "SELECT id, person_name, title, href, image_path, sort_order FROM instruction_articles WHERE id = ?",
      [id],
    );
    bustInstructionsCache();
    res.json(mapInstructionRow(row!));
  },
);

app.delete(
  "/api/instructions/:id",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    const id = String(req.params.id);
    const existing = await qOne<{ id: string }>("SELECT id FROM instruction_articles WHERE id = ?", [
      id,
    ]);
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    await removeInstructionImageFiles(id);
    await q("DELETE FROM instruction_articles WHERE id = ?", [id]);
    bustInstructionsCache();
    res.json({ ok: true });
  },
);

type BestConversationRow = {
  id: string;
  title: string;
  note: string | null;
  agent_label: string | null;
  gapify_href: string | null;
  image_path: string;
  sort_order: number;
};

function mapBestConversationRow(row: BestConversationRow) {
  return {
    id: row.id,
    title: row.title,
    note: row.note,
    agent_label: row.agent_label,
    gapify_href: row.gapify_href,
    image_url: row.image_path,
    sort_order: row.sort_order,
  };
}

app.get(
  "/api/best-conversations",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert", "support_agent"),
  async (req, res) => {
    if (req.auth && shouldUseLocalMock(req.auth.userId)) {
      res.json(fetchMockBestConversations());
      return;
    }
    try {
      const payload = await cacheGetOrSet(
        BEST_CONVERSATIONS_LIST_CACHE_KEY,
        async () => {
          const rows = await q<BestConversationRow>(
            `SELECT id, title, note, agent_label, gapify_href, image_path, sort_order
             FROM best_conversations
             ORDER BY sort_order ASC, created_at DESC`,
          );
          return rows.map(mapBestConversationRow);
        },
        BEST_CONVERSATIONS_CACHE_TTL_MS,
      );
      res.setHeader("Cache-Control", "private, max-age=120");
      res.json(payload);
    } catch (e) {
      console.error("[best-conversations] list failed:", e);
      res.status(500).json({ error: "خطا در دریافت کتابخانه گفتگوها" });
    }
  },
);

app.post(
  "/api/best-conversations",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    if (!req.auth) return;
    const title = String(req.body?.title ?? "").trim();
    const noteRaw = String(req.body?.note ?? "").trim();
    const note = noteRaw.length > 0 ? noteRaw : null;
    const agentLabelRaw = String(req.body?.agent_label ?? "").trim();
    const agent_label = agentLabelRaw.length > 0 ? agentLabelRaw : null;
    const gapifyRaw = req.body?.gapify_href;
    const gapify_href =
      gapifyRaw == null || String(gapifyRaw).trim() === ""
        ? null
        : normalizeDocHref(gapifyRaw);

    if (!title) {
      res.status(400).json({ error: "عنوان الزامی است" });
      return;
    }
    if (gapifyRaw != null && String(gapifyRaw).trim() !== "" && !gapify_href) {
      res.status(400).json({ error: "لینک Gapify نامعتبر است" });
      return;
    }

    if (shouldUseLocalMock(req.auth.userId)) {
      if (!req.body?.image_base64) {
        res.status(400).json({ error: "اسکرین‌شات گفتگو الزامی است" });
        return;
      }
      const image_url = String(req.body.image_base64).startsWith("data:")
        ? String(req.body.image_base64)
        : "/taraz-logo-dark.svg";
      const row = createMockBestConversation({
        title,
        note,
        agent_label,
        gapify_href,
        image_url,
        sort_order: Math.max(0, Number(req.body?.sort_order ?? 0) || 0),
      });
      res.status(201).json(row);
      return;
    }

    const id = newBestConversationId();
    if (!req.body?.image_base64) {
      res.status(400).json({ error: "اسکرین‌شات گفتگو الزامی است" });
      return;
    }
    const image_path = await saveBestConversationImage(id, req.body.image_base64);
    if (!image_path) {
      res.status(400).json({ error: "تصویر نامعتبر یا بزرگ‌تر از ۲ مگابایت است" });
      return;
    }
    const sort_order = Math.max(0, Number(req.body?.sort_order ?? 0) || 0);
    await q(
      `INSERT INTO best_conversations
        (id, title, note, agent_label, gapify_href, image_path, sort_order, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, title, note, agent_label, gapify_href, image_path, sort_order, req.auth.userId],
    );
    const row = await qOne<BestConversationRow>(
      `SELECT id, title, note, agent_label, gapify_href, image_path, sort_order
       FROM best_conversations WHERE id = ?`,
      [id],
    );
    bustBestConversationsCache();
    res.status(201).json(mapBestConversationRow(row!));
  },
);

app.put(
  "/api/best-conversations/:id",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    if (!req.auth) return;
    const id = String(req.params.id);
    const title = String(req.body?.title ?? "").trim();
    const noteRaw = String(req.body?.note ?? "").trim();
    const note = noteRaw.length > 0 ? noteRaw : null;
    const agentLabelRaw = String(req.body?.agent_label ?? "").trim();
    const agent_label = agentLabelRaw.length > 0 ? agentLabelRaw : null;
    const gapifyRaw = req.body?.gapify_href;
    const gapify_href =
      gapifyRaw == null || String(gapifyRaw).trim() === ""
        ? null
        : normalizeDocHref(gapifyRaw);

    if (!title) {
      res.status(400).json({ error: "عنوان الزامی است" });
      return;
    }
    if (gapifyRaw != null && String(gapifyRaw).trim() !== "" && !gapify_href) {
      res.status(400).json({ error: "لینک Gapify نامعتبر است" });
      return;
    }

    if (shouldUseLocalMock(req.auth.userId)) {
      const existing = fetchMockBestConversations().find((r) => r.id === id);
      if (!existing) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      let image_url = existing.image_url;
      if (req.body?.image_base64) {
        image_url = String(req.body.image_base64).startsWith("data:")
          ? String(req.body.image_base64)
          : existing.image_url;
      }
      const updated = updateMockBestConversation(id, {
        title,
        note,
        agent_label,
        gapify_href,
        image_url,
      });
      res.json(updated);
      return;
    }

    const existing = await qOne<BestConversationRow>(
      `SELECT id, title, note, agent_label, gapify_href, image_path, sort_order
       FROM best_conversations WHERE id = ?`,
      [id],
    );
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    let image_path = existing.image_path;
    if (req.body?.image_base64) {
      await removeBestConversationImageFiles(id);
      const saved = await saveBestConversationImage(id, req.body.image_base64);
      if (!saved) {
        res.status(400).json({ error: "تصویر نامعتبر یا بزرگ‌تر از ۲ مگابایت است" });
        return;
      }
      image_path = saved;
    }

    await q(
      `UPDATE best_conversations
       SET title = ?, note = ?, agent_label = ?, gapify_href = ?, image_path = ?
       WHERE id = ?`,
      [title, note, agent_label, gapify_href, image_path, id],
    );
    const row = await qOne<BestConversationRow>(
      `SELECT id, title, note, agent_label, gapify_href, image_path, sort_order
       FROM best_conversations WHERE id = ?`,
      [id],
    );
    bustBestConversationsCache();
    res.json(mapBestConversationRow(row!));
  },
);

app.delete(
  "/api/best-conversations/:id",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    if (!req.auth) return;
    const id = String(req.params.id);

    if (shouldUseLocalMock(req.auth.userId)) {
      if (!deleteMockBestConversation(id)) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      res.json({ ok: true });
      return;
    }

    const existing = await qOne<{ id: string }>("SELECT id FROM best_conversations WHERE id = ?", [
      id,
    ]);
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    await removeBestConversationImageFiles(id);
    await q("DELETE FROM best_conversations WHERE id = ?", [id]);
    bustBestConversationsCache();
    res.json({ ok: true });
  },
);

type ObjectionStatus = "pending" | "approved" | "rejected";

type ObjectionRow = {
  id: string;
  evaluation_id: string;
  agent_id: string;
  message: string;
  status: ObjectionStatus;
  manager_discussed_with_agent: number | boolean;
  manager_reviewed_by: string | null;
  manager_reviewed_at: Date | null;
  qc_notes: string | null;
  agent_satisfaction: string | null;
  agent_satisfaction_at: Date | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  created_at: Date;
  updated_at: Date;
  period_date?: string;
  final_score?: number;
  chat_id?: string | null;
  chat_topic?: string | null;
  contact_channel?: string | null;
  agent_name?: string;
  evaluator_id?: string | null;
  evaluator_name?: string;
  reviewer_name?: string;
  manager_reviewer_name?: string;
};

const OBJECTION_STATUSES = new Set<ObjectionStatus>(["pending", "approved", "rejected"]);

function mapObjectionRow(row: ObjectionRow) {
  return {
    id: row.id,
    evaluation_id: row.evaluation_id,
    agent_id: row.agent_id,
    message: row.message,
    status: row.status,
    manager_discussed_with_agent: Boolean(Number(row.manager_discussed_with_agent)),
    manager_reviewed_by: row.manager_reviewed_by,
    manager_reviewed_at: row.manager_reviewed_at,
    qc_notes: row.qc_notes,
    agent_satisfaction: row.agent_satisfaction ?? null,
    agent_satisfaction_at: row.agent_satisfaction_at,
    reviewed_by: row.reviewed_by,
    reviewed_at: row.reviewed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    period_date: row.period_date ?? null,
    final_score: row.final_score != null ? Number(row.final_score) : null,
    chat_id: row.chat_id ?? null,
    chat_topic: row.chat_topic ?? null,
    contact_channel: row.contact_channel ?? null,
    agent_name: row.agent_name ?? null,
    evaluator_id: row.evaluator_id ?? null,
    evaluator_name: row.evaluator_name ?? null,
    reviewer_name: row.reviewer_name ?? null,
    manager_reviewer_name: row.manager_reviewer_name ?? null,
  };
}

/** کارشناس پشتیبانی نباید نام QC/مدیر را ببیند. */
function mapObjectionRowForAgent(row: ObjectionRow) {
  const mapped = mapObjectionRow(row);
  return {
    ...mapped,
    reviewed_by: null,
    reviewer_name: null,
    manager_reviewed_by: null,
    manager_reviewer_name: null,
    evaluator_id: null,
    evaluator_name: null,
  };
}

/** Full detail (dialog / mutations). */
const OBJECTION_DETAIL_SQL = `
  SELECT
    o.id, o.evaluation_id, o.agent_id, o.message, o.status,
    o.manager_discussed_with_agent, o.manager_reviewed_by, o.manager_reviewed_at,
    o.qc_notes, o.agent_satisfaction, o.agent_satisfaction_at,
    o.reviewed_by, o.reviewed_at, o.created_at, o.updated_at,
    ae.period_date, ae.final_score, ae.chat_id, ae.chat_topic, ae.contact_channel,
    ae.evaluator_id,
    agent.full_name AS agent_name,
    evaluator.full_name AS evaluator_name,
    reviewer.full_name AS reviewer_name,
    manager_reviewer.full_name AS manager_reviewer_name
  FROM evaluation_objections o
  INNER JOIN agent_evaluations ae ON ae.id = o.evaluation_id
  INNER JOIN profiles agent ON agent.id = o.agent_id
  INNER JOIN profiles evaluator ON evaluator.id = ae.evaluator_id
  LEFT JOIN profiles reviewer ON reviewer.id = o.reviewed_by
  LEFT JOIN profiles manager_reviewer ON manager_reviewer.id = o.manager_reviewed_by
`;

/** Table rows — no long message/qc_notes; still join evaluator for manager QC identity. */
const OBJECTION_LIST_SQL = `
  SELECT
    o.id, o.evaluation_id, o.agent_id, '' AS message, o.status,
    o.manager_discussed_with_agent, o.manager_reviewed_by, o.manager_reviewed_at,
    NULL AS qc_notes, o.agent_satisfaction, o.agent_satisfaction_at,
    o.reviewed_by, o.reviewed_at, o.created_at, o.updated_at,
    ae.period_date, ae.final_score, ae.chat_id, ae.chat_topic, ae.contact_channel,
    ae.evaluator_id,
    agent.full_name AS agent_name,
    evaluator.full_name AS evaluator_name,
    NULL AS reviewer_name,
    NULL AS manager_reviewer_name
  FROM evaluation_objections o
  INNER JOIN agent_evaluations ae ON ae.id = o.evaluation_id
  INNER JOIN profiles agent ON agent.id = o.agent_id
  INNER JOIN profiles evaluator ON evaluator.id = ae.evaluator_id
`;

function parseYmdQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function parseObjectionListQuery(query: Record<string, unknown>) {
  const statusRaw = typeof query.status === "string" ? query.status.trim() : "";
  const statusFilter =
    statusRaw === "pending" || statusRaw === "approved" || statusRaw === "rejected"
      ? statusRaw
      : null;
  const compact = query.compact === "1";
  const lean = query.view !== "full";
  const agentId =
    typeof query.agent_id === "string" && query.agent_id.trim() ? query.agent_id.trim() : null;
  const evaluatorId =
    typeof query.evaluator_id === "string" && query.evaluator_id.trim()
      ? query.evaluator_id.trim()
      : null;
  const chatId =
    typeof query.chat_id === "string" && query.chat_id.trim() ? query.chat_id.trim() : null;
  let dateFrom = parseYmdQuery(query.date_from ?? query.from);
  let dateTo = parseYmdQuery(query.date_to ?? query.to);
  if (dateFrom && dateTo && dateFrom > dateTo) {
    const tmp = dateFrom;
    dateFrom = dateTo;
    dateTo = tmp;
  }
  const pageRaw = Number(query.page);
  const pageSizeRaw = Number(query.pageSize ?? query.limit);
  const paged = query.page !== undefined && query.page !== "";
  const page = Math.max(Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1, 1);
  const pageSize = Math.min(
    Math.max(
      Number.isFinite(pageSizeRaw) && pageSizeRaw > 0 ? Math.floor(pageSizeRaw) : paged ? 15 : 100,
      1,
    ),
    paged ? 50 : 500,
  );
  const limRaw = Number(query.limit);
  const limit = Math.min(
    Math.max(Number.isFinite(limRaw) && limRaw > 0 ? Math.floor(limRaw) : 100, 1),
    500,
  );
  return {
    statusFilter,
    compact,
    lean,
    agentId,
    evaluatorId,
    chatId,
    dateFrom,
    dateTo,
    paged,
    page,
    pageSize,
    limit,
  };
}

app.get("/api/objections/summary", requireAuth, async (req, res) => {
  if (!req.auth) return;
  try {
    const userRoles = await rolesFor(req.auth.userId);
    const isStaff = hasAny(userRoles, ["manager", "supervisor", "qc_expert"]);
    if (!isStaff && !hasAny(userRoles, ["support_agent"])) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    if (shouldUseLocalMock(req.auth.userId)) {
      const mock = fetchMockObjections({ userId: req.auth.userId, isStaff });
      res.json({
        pending: mock.filter((o) => o.status === "pending").length,
        approved: mock.filter((o) => o.status === "approved").length,
        rejected: mock.filter((o) => o.status === "rejected").length,
        undiscussed: mock.filter((o) => !o.manager_discussed_with_agent).length,
        total: mock.length,
      });
      return;
    }

    const agentScope = !isStaff ? "WHERE agent_id = ?" : "";
    const bind = !isStaff ? [req.auth.userId] : [];
    const row = await qOne<{
      pending: number;
      approved: number;
      rejected: number;
      undiscussed: number;
      total: number;
    }>(
      `SELECT
         COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending,
         COALESCE(SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END), 0) AS approved,
         COALESCE(SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END), 0) AS rejected,
         COALESCE(SUM(CASE WHEN manager_discussed_with_agent = 0 THEN 1 ELSE 0 END), 0) AS undiscussed,
         COUNT(*) AS total
       FROM evaluation_objections
       ${agentScope}`,
      bind,
    );
    res.json({
      pending: Number(row?.pending ?? 0),
      approved: Number(row?.approved ?? 0),
      rejected: Number(row?.rejected ?? 0),
      undiscussed: Number(row?.undiscussed ?? 0),
      total: Number(row?.total ?? 0),
    });
  } catch (e) {
    console.error("[objections/summary]", e);
    res.status(500).json({ error: "خطا در دریافت خلاصه اعتراض‌ها" });
  }
});

app.get("/api/objections", requireAuth, async (req, res) => {
  if (!req.auth) return;
  const qparams = parseObjectionListQuery(req.query as Record<string, unknown>);
  const {
    statusFilter,
    compact,
    lean,
    agentId,
    evaluatorId,
    chatId,
    dateFrom,
    dateTo,
    paged,
    page,
    pageSize,
    limit,
  } = qparams;

  if (shouldUseLocalMock(req.auth.userId)) {
    const userRoles = await rolesFor(req.auth.userId);
    const isStaff = hasAny(userRoles, ["manager", "supervisor", "qc_expert"]);
    if (!isStaff && !hasAny(userRoles, ["support_agent"])) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    let mock = fetchMockObjections({ userId: req.auth.userId, isStaff });
    if (statusFilter) mock = mock.filter((o) => o.status === statusFilter);
    if (agentId) mock = mock.filter((o) => o.agent_id === agentId);
    if (evaluatorId) {
      mock = mock.filter((o) => String(o.evaluator_id ?? "") === evaluatorId);
    }
    if (chatId) {
      const needle = chatId.toLowerCase();
      mock = mock.filter((o) => String(o.chat_id ?? "").toLowerCase().includes(needle));
    }
    if (dateFrom || dateTo) {
      mock = mock.filter((o) => {
        const day = String(o.created_at ?? "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
        if (dateFrom && day < dateFrom) return false;
        if (dateTo && day > dateTo) return false;
        return true;
      });
    }
    const total = mock.length;
    if (compact) {
      const slice = (paged ? mock.slice((page - 1) * pageSize, page * pageSize) : mock.slice(0, limit)).map(
        (o) => ({
          id: o.id,
          evaluation_id: o.evaluation_id,
          status: o.status,
          agent_id: o.agent_id,
        }),
      );
      if (paged) {
        res.json({ items: slice, total, page, pageSize });
        return;
      }
      res.json(slice);
      return;
    }
    const seeQc = viewerSeesQcIdentity(userRoles);
    const base = lean ? mock.map((o) => ({ ...o, message: "", qc_notes: null })) : mock;
    const mapped = isStaff ? base.map((o) => redactObjectionForViewer(o, seeQc)) : base;
    if (paged) {
      const items = mapped.slice((page - 1) * pageSize, page * pageSize);
      res.json({ items, total, page, pageSize });
      return;
    }
    res.json(mapped.slice(0, limit));
    return;
  }

  const userRoles = await rolesFor(req.auth.userId);
  const isStaff = hasAny(userRoles, ["manager", "supervisor", "qc_expert"]);

  const conditions: string[] = [];
  const bind: unknown[] = [];
  if (!isStaff) {
    if (!hasAny(userRoles, ["support_agent"])) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    conditions.push("o.agent_id = ?");
    bind.push(req.auth.userId);
  }
  if (statusFilter) {
    conditions.push("o.status = ?");
    bind.push(statusFilter);
  }
  if (agentId && isStaff) {
    conditions.push("o.agent_id = ?");
    bind.push(agentId);
  }
  if (evaluatorId && isStaff) {
    conditions.push("ae.evaluator_id = ?");
    bind.push(evaluatorId);
  }
  if (chatId) {
    conditions.push("ae.chat_id LIKE ?");
    bind.push(`%${chatId}%`);
  }
  if (dateFrom) {
    conditions.push("DATE(o.created_at) >= ?");
    bind.push(dateFrom);
  }
  if (dateTo) {
    conditions.push("DATE(o.created_at) <= ?");
    bind.push(dateTo);
  }
  const needsEvalJoin = Boolean(chatId) || Boolean(evaluatorId) || !compact;
  const fromSql = needsEvalJoin
    ? `FROM evaluation_objections o
       INNER JOIN agent_evaluations ae ON ae.id = o.evaluation_id`
    : `FROM evaluation_objections o`;
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  if (compact) {
    const countRow = await qOne<{ c: number }>(
      `SELECT COUNT(*) AS c ${fromSql} ${where}`,
      bind,
    );
    const total = Number(countRow?.c ?? 0);
    const take = paged ? pageSize : limit;
    const offset = paged ? (page - 1) * pageSize : 0;
    const rows = await q<{
      id: string;
      evaluation_id: string;
      status: string;
      agent_id: string;
    }>(
      `SELECT o.id, o.evaluation_id, o.status, o.agent_id
       ${fromSql}
       ${where}
       ORDER BY o.created_at DESC
       LIMIT ${take} OFFSET ${offset}`,
      bind,
    );
    if (paged) {
      res.json({ items: rows, total, page, pageSize });
      return;
    }
    res.json(rows);
    return;
  }

  const listSql = lean ? OBJECTION_LIST_SQL : OBJECTION_DETAIL_SQL;
  const countRow = await qOne<{ c: number }>(
    `SELECT COUNT(*) AS c
     FROM evaluation_objections o
     INNER JOIN agent_evaluations ae ON ae.id = o.evaluation_id
     ${where}`,
    bind,
  );
  const total = Number(countRow?.c ?? 0);
  const take = paged ? pageSize : limit;
  const offset = paged ? (page - 1) * pageSize : 0;
  const rows = await q<ObjectionRow>(
    `${listSql} ${where} ORDER BY o.created_at DESC LIMIT ${take} OFFSET ${offset}`,
    bind,
  );
  const seeQc = viewerSeesQcIdentity(userRoles);
  const items = isStaff
    ? rows.map((r) => redactObjectionForViewer(mapObjectionRow(r), seeQc))
    : rows.map(mapObjectionRowForAgent);
  if (paged) {
    res.json({ items, total, page, pageSize });
    return;
  }
  res.json(items);
});

app.get("/api/objections/:id", requireAuth, async (req, res) => {
  if (!req.auth) return;
  const id = String(req.params.id);
  if (id === "summary" || id === "history") {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const userRoles = await rolesFor(req.auth.userId);
  const isStaff = hasAny(userRoles, ["manager", "supervisor", "qc_expert"]);
  if (!isStaff && !hasAny(userRoles, ["support_agent"])) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  if (shouldUseLocalMock(req.auth.userId)) {
    const objection = findMockObjection(id);
    if (!objection) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (!isStaff && String(objection.agent_id) !== req.auth.userId) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    res.json(
      isStaff
        ? redactObjectionForViewer(objection, viewerSeesQcIdentity(userRoles))
        : stripMockObjectionStaffIdentity(objection),
    );
    return;
  }

  const row = await qOne<ObjectionRow>(`${OBJECTION_DETAIL_SQL} WHERE o.id = ?`, [id]);
  if (!row) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (!isStaff && String(row.agent_id) !== req.auth.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  res.json(
    isStaff
      ? redactObjectionForViewer(mapObjectionRow(row), viewerSeesQcIdentity(userRoles))
      : mapObjectionRowForAgent(row),
  );
});

app.get("/api/objections/:id/history", requireAuth, async (req, res) => {
  if (!req.auth) return;
  const id = String(req.params.id);
  const userRoles = await rolesFor(req.auth.userId);
  const isStaff = hasAny(userRoles, ["manager", "supervisor", "qc_expert"]);

  const mapEntriesForViewer = async (
    useMock: boolean,
    entries: Array<{
      id: string;
      event_type: "baseline" | "edit";
      changed_by: string | null;
      changed_by_name: string | null;
      created_at: string;
      changes: ChangeEntry[];
    }>,
  ) => {
    if (isStaff) {
      if (viewerSeesQcIdentity(userRoles)) return entries;
      const actorIds = [
        ...new Set(entries.map((e) => e.changed_by).filter((x): x is string => Boolean(x))),
      ];
      const qcActors = await qcActorIdSet(actorIds, useMock);
      return entries.map((e) =>
        redactHistoryEntryForViewer(e, false, e.changed_by != null && qcActors.has(e.changed_by)),
      );
    }
    // Support agents: strip internal notes and never expose who edited (UI → «کارشناس QC»).
    return entries
      .map((e) => {
        const filtered = { ...e, changes: filterChangesForAgent(e.changes) };
        return redactHistoryEntryForViewer(filtered, false, true);
      })
      .filter((e) => e.event_type !== "edit" || e.changes.length > 0);
  };

  if (!isStaff && !hasAny(userRoles, ["support_agent"])) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  if (shouldUseLocalMock(req.auth.userId)) {
    const objection = findMockObjection(id);
    if (!objection) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (!isStaff && String(objection.agent_id) !== req.auth.userId) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const profiles = fetchMockProfiles();
    const nameFor = (userId: string | null) => {
      if (!userId) return null;
      const p = profiles.find((x) => String(x.id) === userId);
      return p?.full_name != null ? String(p.full_name) : null;
    };
    const entries = await mapEntriesForViewer(
      true,
      fetchMockChangeLog(id).map((e) => ({
        id: e.id,
        event_type: e.event_type,
        changed_by: e.changed_by,
        changed_by_name: nameFor(e.changed_by),
        created_at: e.created_at,
        changes: e.changes,
      })),
    );
    res.json({
      objection_id: id,
      evaluation_id: String(objection.evaluation_id),
      entries,
    });
    return;
  }

  const objection = await qOne<{ id: string; evaluation_id: string; agent_id: string }>(
    "SELECT id, evaluation_id, agent_id FROM evaluation_objections WHERE id = ?",
    [id],
  );
  if (!objection) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (!isStaff && String(objection.agent_id) !== req.auth.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const rows = await q<{
    id: string;
    event_type: "baseline" | "edit";
    changed_by: string | null;
    changed_by_name: string | null;
    created_at: Date | string;
    changes: unknown;
  }>(
    `SELECT ecl.id, ecl.event_type, ecl.changed_by, p.full_name AS changed_by_name,
            ecl.created_at, ecl.changes
     FROM evaluation_change_log ecl
     LEFT JOIN profiles p ON p.id = ecl.changed_by
     WHERE ecl.objection_id = ?
     ORDER BY ecl.created_at ASC`,
    [id],
  );

  const parseChanges = (raw: unknown): ChangeEntry[] => {
    if (Array.isArray(raw)) return raw as ChangeEntry[];
    if (typeof raw === "string") {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as ChangeEntry[]) : [];
      } catch {
        return [];
      }
    }
    return [];
  };

  const entries = await mapEntriesForViewer(
    false,
    rows.map((r) => ({
      id: r.id,
      event_type: r.event_type,
      changed_by: r.changed_by,
      changed_by_name: r.changed_by_name ?? null,
      created_at:
        r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      changes: parseChanges(r.changes),
    })),
  );

  res.json({
    objection_id: id,
    evaluation_id: objection.evaluation_id,
    entries,
  });
});

app.post(
  "/api/objections",
  requireAuth,
  requireRoles("support_agent"),
  async (req, res) => {
    if (!req.auth) return;

    const evaluation_id = String(req.body?.evaluation_id ?? "").trim();
    const message = String(req.body?.message ?? "").trim();

    if (!evaluation_id) {
      res.status(400).json({ error: "ارزیابی را انتخاب کنید" });
      return;
    }
    if (message.length < 10) {
      res.status(400).json({ error: "متن اعتراض باید حداقل ۱۰ کاراکتر باشد" });
      return;
    }

    if (shouldUseLocalMock(req.auth!.userId)) {
      const ev = getMockAgentEvaluations().find((e) => String(e.id) === evaluation_id);
      if (!ev) {
        res.status(404).json({ error: "ارزیابی یافت نشد" });
        return;
      }
      if (String(ev.agent_id) !== req.auth.userId) {
        res.status(403).json({ error: "فقط برای ارزیابی‌های خودتان می‌توانید اعتراض ثبت کنید" });
        return;
      }
      try {
        const row = createMockObjection(req.auth.userId, evaluation_id, message);
        res.status(201).json(row);
      } catch (e) {
        if (e instanceof Error && e.message === "DUPLICATE_PENDING") {
          res.status(409).json({ error: "برای این ارزیابی قبلاً اعتراض در انتظار بررسی ثبت شده است" });
          return;
        }
        throw e;
      }
      return;
    }

    const evaluation = await qOne<{ id: string; agent_id: string }>(
      "SELECT id, agent_id FROM agent_evaluations WHERE id = ?",
      [evaluation_id],
    );
    if (!evaluation) {
      res.status(404).json({ error: "ارزیابی یافت نشد" });
      return;
    }
    if (evaluation.agent_id !== req.auth.userId) {
      res.status(403).json({ error: "فقط برای ارزیابی‌های خودتان می‌توانید اعتراض ثبت کنید" });
      return;
    }

    const pending = await qOne<{ id: string }>(
      "SELECT id FROM evaluation_objections WHERE evaluation_id = ? AND status = 'pending' LIMIT 1",
      [evaluation_id],
    );
    if (pending) {
      res.status(409).json({ error: "برای این ارزیابی قبلاً اعتراض در انتظار بررسی ثبت شده است" });
      return;
    }

    const id = crypto.randomUUID();
    await q(
      `INSERT INTO evaluation_objections (id, evaluation_id, agent_id, message, status)
       VALUES (?, ?, ?, ?, 'pending')`,
      [id, evaluation_id, req.auth.userId, message],
    );

    const evalFull = await qOne<Record<string, unknown>>(
      `SELECT tone, empathy_assurance, problem_solving, clarity, final_score,
              notes, internal_notes, tags, chat_id, chat_topic, contact_channel,
              period_type, period_date
       FROM agent_evaluations WHERE id = ?`,
      [evaluation_id],
    );
    if (evalFull) {
      await q(
        `INSERT INTO evaluation_change_log (id, objection_id, evaluation_id, changed_by, event_type, changes)
         VALUES (?, ?, ?, NULL, 'baseline', ?)`,
        [crypto.randomUUID(), id, evaluation_id, JSON.stringify(buildBaselineChanges(evalFull))],
      );
    }

    const row = await qOne<ObjectionRow>(`${OBJECTION_DETAIL_SQL} WHERE o.id = ?`, [id]);
    res.status(201).json(mapObjectionRowForAgent(row!));
  },
);

app.patch(
  "/api/objections/:id",
  requireAuth,
  requireRoles("qc_expert"),
  async (req, res) => {
    const id = String(req.params.id);
    const status = String(req.body?.status ?? "").trim() as ObjectionStatus;
    const qc_notes =
      req.body?.qc_notes != null
        ? String(req.body.qc_notes).trim()
        : req.body?.manager_notes != null
          ? String(req.body.manager_notes).trim()
          : null;

    if (!OBJECTION_STATUSES.has(status) || status === "pending") {
      res.status(400).json({ error: "وضعیت نامعتبر است" });
      return;
    }

    if (shouldUseLocalMock(req.auth!.userId)) {
      const row = patchMockObjectionQc(id, status, qc_notes || null, req.auth!.userId);
      if (!row) {
        res.status(409).json({ error: "این اعتراض قبلاً بررسی شده است" });
        return;
      }
      res.json(row);
      return;
    }

    const existing = await qOne<{ id: string; status: ObjectionStatus }>(
      "SELECT id, status FROM evaluation_objections WHERE id = ?",
      [id],
    );
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (existing.status !== "pending") {
      res.status(409).json({ error: "این اعتراض قبلاً بررسی شده است" });
      return;
    }

    await q(
      `UPDATE evaluation_objections
       SET status = ?, qc_notes = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP(3)
       WHERE id = ?`,
      [status, qc_notes || null, req.auth!.userId, id],
    );

    const row = await qOne<ObjectionRow>(`${OBJECTION_DETAIL_SQL} WHERE o.id = ?`, [id]);
    const viewerRoles = await rolesFor(req.auth!.userId);
    res.json(redactObjectionForViewer(mapObjectionRow(row!), viewerSeesQcIdentity(viewerRoles)));
  },
);

app.patch(
  "/api/objections/:id/manager",
  requireAuth,
  requireRoles("manager", "supervisor"),
  async (req, res) => {
    const viewerRoles = await rolesFor(req.auth!.userId);
    const seeQc = viewerSeesQcIdentity(viewerRoles);
    const id = String(req.params.id);
    const discussed =
      req.body?.discussed_with_agent === true ||
      req.body?.discussed === true ||
      req.body?.manager_discussed_with_agent === true;

    if (!discussed) {
      res.status(400).json({ error: "فقط ثبت «بررسی با کارشناس» امکان‌پذیر است" });
      return;
    }

    if (shouldUseLocalMock(req.auth!.userId)) {
      const row = patchMockObjectionDiscussed(id, req.auth!.userId);
      if (!row) {
        res.status(409).json({ error: "این اعتراض قبلاً به‌عنوان بررسی‌شده ثبت شده است" });
        return;
      }
      res.json(redactObjectionForViewer(row, seeQc));
      return;
    }

    const existing = await qOne<{
      id: string;
      status: ObjectionStatus;
      manager_discussed_with_agent: number;
    }>(
      "SELECT id, status, manager_discussed_with_agent FROM evaluation_objections WHERE id = ?",
      [id],
    );
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (Number(existing.manager_discussed_with_agent) === 1) {
      res.status(409).json({ error: "این اعتراض قبلاً به‌عنوان بررسی‌شده ثبت شده است" });
      return;
    }

    await q(
      `UPDATE evaluation_objections
       SET manager_discussed_with_agent = 1, manager_reviewed_by = ?, manager_reviewed_at = CURRENT_TIMESTAMP(3)
       WHERE id = ?`,
      [req.auth!.userId, id],
    );

    const row = await qOne<ObjectionRow>(`${OBJECTION_DETAIL_SQL} WHERE o.id = ?`, [id]);
    res.json(redactObjectionForViewer(mapObjectionRow(row!), seeQc));
  },
);

app.patch(
  "/api/objections/:id/agent-satisfaction",
  requireAuth,
  requireRoles("support_agent"),
  async (req, res) => {
    if (!req.auth) return;
    type AgentSatisfaction = "satisfied" | "dissatisfied";
    const AGENT_SATISFACTION_VALUES = new Set<AgentSatisfaction>(["satisfied", "dissatisfied"]);
    const id = String(req.params.id);
    const satisfaction = String(req.body?.satisfaction ?? "").trim() as AgentSatisfaction;
    if (!AGENT_SATISFACTION_VALUES.has(satisfaction)) {
      res.status(400).json({ error: "مقدار رضایت نامعتبر است" });
      return;
    }

    if (shouldUseLocalMock(req.auth.userId)) {
      const row = patchMockObjectionAgentSatisfaction(id, req.auth.userId, satisfaction);
      if (!row) {
        res.status(409).json({ error: "اعتراض یافت نشد یا هنوز پاسخی از QC ثبت نشده است" });
        return;
      }
      res.json(stripMockObjectionStaffIdentity(row));
      return;
    }

    const existing = await qOne<{ id: string; agent_id: string; status: ObjectionStatus }>(
      "SELECT id, agent_id, status FROM evaluation_objections WHERE id = ?",
      [id],
    );
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (existing.agent_id !== req.auth.userId) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    if (existing.status === "pending") {
      res.status(409).json({ error: "پس از پاسخ QC می‌توانید نظر خود را ثبت کنید" });
      return;
    }

    await q(
      `UPDATE evaluation_objections
       SET agent_satisfaction = ?, agent_satisfaction_at = CURRENT_TIMESTAMP(3)
       WHERE id = ?`,
      [satisfaction, id],
    );

    const row = await qOne<ObjectionRow>(`${OBJECTION_DETAIL_SQL} WHERE o.id = ?`, [id]);
    res.json(mapObjectionRowForAgent(row!));
  },
);

app.get("/api/settings/score-thresholds", requireAuth, async (req, res) => {
  if (req.auth && shouldUseLocalMock(req.auth.userId)) {
    res.json({ ...DEFAULT_SCORE_THRESHOLDS });
    return;
  }
  try {
    res.json(await readScoreThresholdsFromDb());
  } catch {
    res.json({ ...DEFAULT_SCORE_THRESHOLDS });
  }
});

app.put(
  "/api/settings/score-thresholds",
  requireAuth,
  requireRoles("manager", "supervisor", "qc_expert"),
  async (req, res) => {
    const normalized = normalizeScoreThresholds(req.body);
    if (!normalized) {
      res.status(400).json({ error: "آستانه‌های امتیاز نامعتبر است" });
      return;
    }
    await q(
      `INSERT INTO system_settings (setting_key, setting_value)
       VALUES ('score_thresholds', CAST(? AS JSON))
       ON DUPLICATE KEY UPDATE setting_value = CAST(? AS JSON)`,
      [JSON.stringify(normalized), JSON.stringify(normalized)],
    );
    bustDashboardCaches();
    res.json(normalized);
  },
);

app.listen(PORT, () => {
  console.log(`API listening on http://127.0.0.1:${PORT}`);
  logLocalDevStatus();
  logLocalDevMockStatus();
  if (isLocalDevAuthEnabled()) {
    void syncLocalDevAccountsToDb(pool)
      .then((n) => {
        if (n > 0) console.log(`[local-dev] Synced ${n} account(s) to database`);
      })
      .catch(() => {
        console.warn("[local-dev] DB sync skipped — login still works from local-dev.json");
      });
  }
});

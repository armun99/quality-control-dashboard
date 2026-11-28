import crypto from "node:crypto";

import {
  normalizeEvaluationRefQuery,
  normalizePersianDigitsAndLetters,
  type EvalListFilters,
} from "./evaluation-query.js";
import type { DashboardPreset } from "./dashboard-build.js";
import {
  buildBaselineChanges,
  diffEvaluationChanges,
  type ChangeEntry,
} from "./evaluation-change-log.js";
import { getLocalDevConfig, isLocalDevAuthEnabled, type LocalDevAccount } from "./local-dev.js";
import { DEFAULT_SCORE_THRESHOLDS, isCriticalEvaluation } from "./score-thresholds.js";

const AGENT_ID = "00000000-0000-4000-8000-000000000003";
const QC_ID = "00000000-0000-4000-8000-000000000002";
const MANAGER_ID = "00000000-0000-4000-8000-000000000001";

export function isLocalDevMockEnabled(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  if (process.env.LOCAL_DEV_MOCK_DATA === "false") return false;
  if (process.env.LOCAL_DEV_MOCK_DATA === "true") return isLocalDevAuthEnabled();
  // Default: mock data when local dev accounts are on (no MySQL required).
  return isLocalDevAuthEnabled();
}

export function shouldUseLocalMock(userId: string | undefined): boolean {
  if (!userId || !isLocalDevMockEnabled()) return false;
  const cfg = getLocalDevConfig();
  return cfg?.accounts.some((a) => a.id === userId) ?? false;
}

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseYmdKey(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const s = val.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function normalizeRangeKeys(start: string, end: string): { lo: string; hi: string } {
  return start <= end ? { lo: start, hi: end } : { lo: end, hi: start };
}

function accountIds(): { agentId: string; qcId: string; managerId: string } {
  const cfg = getLocalDevConfig();
  const agent = cfg?.accounts.find((a) => a.role === "support_agent");
  const qc = cfg?.accounts.find((a) => a.role === "qc_expert");
  const manager = cfg?.accounts.find((a) => a.role === "manager");
  return {
    agentId: agent?.id ?? AGENT_ID,
    qcId: qc?.id ?? QC_ID,
    managerId: manager?.id ?? MANAGER_ID,
  };
}

function supportAgentIds(): string[] {
  const cfg = getLocalDevConfig();
  const ids = (cfg?.accounts ?? [])
    .filter((a) => a.role === "support_agent")
    .map((a) => a.id);
  return ids.length > 0 ? ids : [AGENT_ID];
}

function dimsFromFinalScore(final: number) {
  const base = Math.min(10, Math.max(1, final));
  const tone = Math.min(10, Math.max(1, Math.round(base - 0.2)));
  const empathy = Math.min(10, Math.max(1, Math.round(base + 0.1)));
  const problem = Math.min(10, Math.max(1, Math.round(base)));
  const clarity = Math.min(10, Math.max(1, Math.round(base - 0.1)));
  return {
    tone,
    empathy_assurance: empathy,
    problem_solving: problem,
    clarity,
    final_score: Number(final.toFixed(2)),
  };
}

const MOCK_EVALS_PER_AGENT = 6;
const MOCK_EVAL_DAY_OFFSETS = [2, 7, 14, 21, 28, 35];

/** Zigzag / sin-like demo curve (oldest eval → newest). */
const MOCK_SIN_SCORE_CURVE = [4, 7, 3, 5, 9, 3] as const;

/** Phase-shift the sin curve per agent so compare charts stay distinct. */
function sinScoreCurveForAgent(agentIndex: number): number[] {
  const shift = agentIndex % MOCK_SIN_SCORE_CURVE.length;
  return Array.from({ length: MOCK_EVALS_PER_AGENT }, (_, i) => {
    return MOCK_SIN_SCORE_CURVE[(i + shift) % MOCK_SIN_SCORE_CURVE.length];
  });
}

function buildDefaultMockEvaluations(): Record<string, unknown>[] {
  const { qcId } = accountIds();
  const agents = supportAgentIds();
  const today = new Date();
  const rows: Record<string, unknown>[] = [];
  const notesSamples = [
    "لحن مکالمه مناسب بود؛ روی سرعت پاسخ‌گویی در ساعات شلوغ کار کنید.",
    null,
    "پاسخ‌گویی دقیق و حرفه‌ای. ادامه بدهید.",
    null,
    "نیاز به بهبود در همدلی با مشتری ناراضی.",
    "عالی بود — مشتری از راهنمایی تشکر کرد.",
  ];
  const topics = ["پیگیری سفارش", "مشکل ورود", "استرداد وجه", "راهنمای سرویس"] as const;
  const channels = ["چت", "تیکت", "تماس"] as const;

  let evalCounter = 0;

  agents.forEach((agentId, agentIndex) => {
    const curve = sinScoreCurveForAgent(agentIndex);

    for (let e = 0; e < MOCK_EVALS_PER_AGENT; e++) {
      evalCounter += 1;
      const d = new Date(today);
      d.setDate(d.getDate() - MOCK_EVAL_DAY_OFFSETS[e]);
      const dims = dimsFromFinalScore(curve[MOCK_EVALS_PER_AGENT - 1 - e] ?? 7);

      rows.push({
        id: `local-mock-eval-${String(evalCounter).padStart(3, "0")}`,
        agent_id: agentId,
        evaluator_id: qcId,
        chat_id: `100${agentIndex + 1}${String(e + 1).padStart(2, "0")}`,
        chat_topic: topics[(agentIndex + e) % topics.length],
        contact_channel: channels[(agentIndex + e) % channels.length],
        period_type: "daily",
        period_date: toLocalDateKey(d),
        tone: dims.tone,
        empathy_assurance: dims.empathy_assurance,
        problem_solving: dims.problem_solving,
        clarity: dims.clarity,
        final_score: dims.final_score,
        tags: dims.final_score < 5 ? JSON.stringify(["نیاز به آموزش"]) : null,
        notes: notesSamples[(agentIndex + e) % notesSamples.length],
        internal_notes: null,
        created_at: d.toISOString(),
      });
    }
  });

  return rows;
}

let cachedEvaluations: Record<string, unknown>[] | undefined;
let cachedEvaluationsForAgents: string | undefined;

export function getMockAgentEvaluations(): Record<string, unknown>[] {
  const agentKey = supportAgentIds().join(",");
  if (cachedEvaluations === undefined || cachedEvaluationsForAgents !== agentKey) {
    cachedEvaluations = buildDefaultMockEvaluations();
    cachedEvaluationsForAgents = agentKey;
  }
  return cachedEvaluations;
}

export function fetchMockAgentEvaluations(
  filters: EvalListFilters,
  opts: { isStaff: boolean; userId: string },
): Record<string, unknown>[] {
  let rows = [...getMockAgentEvaluations()];

  if (!opts.isStaff) {
    rows = rows.filter((r) => String(r.agent_id) === opts.userId);
  } else if (filters.agent_id) {
    rows = rows.filter((r) => String(r.agent_id) === filters.agent_id);
  }
  if (opts.isStaff && filters.agent_name) {
    const qName = normalizePersianDigitsAndLetters(filters.agent_name).toLowerCase();
    const nameById = new Map(
      fetchMockProfiles().map((p) => [
        String(p.id),
        normalizePersianDigitsAndLetters(String(p.full_name ?? "")).toLowerCase(),
      ]),
    );
    rows = rows.filter((r) => (nameById.get(String(r.agent_id)) ?? "").includes(qName));
  }

  if (!filters.allTime) {
    const startK = parseYmdKey(filters.start);
    const endK = parseYmdKey(filters.end);
    if (startK && endK) {
      const { lo, hi } = normalizeRangeKeys(startK, endK);
      rows = rows.filter((r) => {
        const key =
          filters.date_by === "registered"
            ? String(r.created_at ?? "").slice(0, 10)
            : String(r.period_date ?? "").slice(0, 10);
        return key >= lo && key <= hi;
      });
    }
  }

  if (filters.evaluator_id) {
    rows = rows.filter((r) => String(r.evaluator_id) === filters.evaluator_id);
  }
  if (filters.chat_id) {
    const q = filters.chat_id.toLowerCase();
    const qNorm = normalizeEvaluationRefQuery(filters.chat_id);
    rows = rows.filter((r) => {
      const chat = String(r.chat_id ?? "").toLowerCase();
      if (chat.includes(q)) return true;
      const idNorm = String(r.id ?? "")
        .toLowerCase()
        .replace(/-/g, "");
      if (qNorm && idNorm.includes(qNorm)) return true;
      if (String(r.id ?? "").toLowerCase().includes(q)) return true;
      return false;
    });
  }
  if (filters.score_min != null && Number.isFinite(filters.score_min)) {
    rows = rows.filter((r) => Number(r.final_score) >= filters.score_min!);
  }
  if (filters.score_max != null && Number.isFinite(filters.score_max)) {
    rows = rows.filter((r) => Number(r.final_score) <= filters.score_max!);
  }
  if (filters.case === "critical") {
    rows = rows.filter((r) => isCriticalEvaluation(r));
  } else if (filters.case === "excellent") {
    rows = rows.filter((r) => Number(r.final_score) >= DEFAULT_SCORE_THRESHOLDS.approvedMin);
  }

  const view = filters.view ?? "full";
  const limitRaw = filters.limit;
  const limit =
    limitRaw != null && Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(Math.floor(limitRaw), 2000)
      : filters.allTime
        ? 1500
        : 2000;

  rows = [...rows]
    .sort((a, b) => {
      if (filters.date_by === "registered") {
        return String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
      }
      const d = String(b.period_date ?? "").localeCompare(String(a.period_date ?? ""));
      return d !== 0 ? d : String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
    })
    .slice(0, limit);

  if (view === "dashboard") {
    return rows.map((r) => ({
      id: r.id,
      agent_id: r.agent_id,
      evaluator_id: r.evaluator_id,
      period_type: r.period_type,
      period_date: r.period_date,
      final_score: r.final_score,
      tone: r.tone,
      empathy_assurance: r.empathy_assurance,
      problem_solving: r.problem_solving,
      clarity: r.clarity,
      notes: r.notes,
      created_at: r.created_at,
    }));
  }
  if (view === "picker") {
    return rows.map((r) => ({
      id: r.id,
      agent_id: r.agent_id,
      period_date: r.period_date,
      final_score: r.final_score,
      chat_id: r.chat_id,
      chat_topic: r.chat_topic,
    }));
  }
  if (view === "list") {
    return rows.map((r) => ({
      id: r.id,
      agent_id: r.agent_id,
      evaluator_id: r.evaluator_id,
      chat_id: r.chat_id,
      chat_topic: r.chat_topic,
      contact_channel: r.contact_channel,
      period_type: r.period_type,
      period_date: r.period_date,
      tone: r.tone,
      empathy_assurance: r.empathy_assurance,
      problem_solving: r.problem_solving,
      clarity: r.clarity,
      final_score: r.final_score,
      tags: r.tags,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  }
  if (view === "report") {
    return rows.map((r) => {
      const base = {
        id: r.id,
        agent_id: r.agent_id,
        evaluator_id: r.evaluator_id,
        chat_id: r.chat_id,
        chat_topic: r.chat_topic,
        contact_channel: r.contact_channel,
        period_type: r.period_type,
        period_date: r.period_date,
        tone: r.tone,
        empathy_assurance: r.empathy_assurance,
        problem_solving: r.problem_solving,
        clarity: r.clarity,
        final_score: r.final_score,
        tags: r.tags,
        notes: r.notes,
        created_at: r.created_at,
        updated_at: r.updated_at,
      };
      if (!opts.isStaff) return base;
      return { ...base, internal_notes: r.internal_notes };
    });
  }

  return rows.map((r) => {
    if (opts.isStaff) return r;
    const { internal_notes: _removed, ...rest } = r as Record<string, unknown> & {
      internal_notes?: unknown;
    };
    return rest;
  });
}

export function deleteMockAgentEvaluation(
  id: string,
  actorUserId: string,
  isManager: boolean,
): "ok" | "not_found" | "forbidden" {
  const list = getMockAgentEvaluations();
  const row = list.find((e) => String(e.id) === id);
  if (!row) return "not_found";
  if (!isManager && String(row.evaluator_id) !== actorUserId) return "forbidden";
  cachedEvaluations = list.filter((e) => String(e.id) !== id);
  return "ok";
}

function mockComputeFinalScore(
  tone: number,
  empathy_assurance: number,
  problem_solving: number,
  clarity: number,
): number {
  return Number(
    (tone * 0.2 + empathy_assurance * 0.3 + problem_solving * 0.3 + clarity * 0.2).toFixed(2),
  );
}

export function updateMockAgentEvaluation(
  id: string,
  patch: Record<string, unknown>,
  actorId: string,
  isManager: boolean,
):
  | { status: "not_found" }
  | { status: "forbidden" }
  | { status: "ok"; before: Record<string, unknown>; after: Record<string, unknown> } {
  const list = getMockAgentEvaluations();
  const idx = list.findIndex((e) => String(e.id) === id);
  if (idx < 0) return { status: "not_found" };
  const row = list[idx]!;
  if (!isManager && String(row.evaluator_id) !== actorId) return { status: "forbidden" };

  const before: Record<string, unknown> = { ...row };
  const after: Record<string, unknown> = { ...row };

  if (patch.chat_id !== undefined) {
    const s =
      patch.chat_id == null || patch.chat_id === "" ? null : String(patch.chat_id).trim();
    after.chat_id = s && s.length > 0 ? s : null;
  }
  if (patch.chat_topic !== undefined) {
    after.chat_topic = patch.chat_topic ? String(patch.chat_topic).trim() : null;
  }
  if (patch.contact_channel !== undefined) {
    after.contact_channel =
      patch.contact_channel == null || patch.contact_channel === ""
        ? null
        : String(patch.contact_channel).trim();
  }
  if (patch.period_type != null) {
    after.period_type = String(patch.period_type);
  }
  if (patch.period_date != null) {
    after.period_date = String(patch.period_date).slice(0, 10);
  }

  const tone = patch.tone != null ? Number(patch.tone) : null;
  const empathy_assurance =
    patch.empathy_assurance != null ? Number(patch.empathy_assurance) : null;
  const problem_solving = patch.problem_solving != null ? Number(patch.problem_solving) : null;
  const clarity = patch.clarity != null ? Number(patch.clarity) : null;

  if (tone != null) after.tone = tone;
  if (empathy_assurance != null) after.empathy_assurance = empathy_assurance;
  if (problem_solving != null) after.problem_solving = problem_solving;
  if (clarity != null) after.clarity = clarity;

  const patchFinalScore =
    tone != null && empathy_assurance != null && problem_solving != null && clarity != null
      ? mockComputeFinalScore(tone, empathy_assurance, problem_solving, clarity)
      : patch.final_score != null
        ? Number(patch.final_score)
        : null;
  if (patchFinalScore != null) after.final_score = patchFinalScore;

  if (patch.tags !== undefined) {
    after.tags =
      Array.isArray(patch.tags) && (patch.tags as string[]).length > 0
        ? JSON.stringify(patch.tags)
        : null;
  }
  if (patch.notes !== undefined) {
    after.notes = patch.notes ? String(patch.notes) : null;
  }
  if (patch.internal_notes !== undefined) {
    after.internal_notes = patch.internal_notes ? String(patch.internal_notes) : null;
  }

  list[idx] = after;
  return { status: "ok", before, after };
}

function mockProfiles(): Array<Record<string, unknown>> {
  const cfg = getLocalDevConfig();
  const now = new Date().toISOString();
  return (cfg?.accounts ?? []).map((a: LocalDevAccount) => ({
    id: a.id,
    full_name: a.full_name,
    email: a.email,
    is_active: true,
    avatar_url: null,
    created_at: now,
  }));
}

export function fetchMockProfiles(): Array<Record<string, unknown>> {
  return mockProfiles();
}

export function fetchMockSupportAgents(): Array<Record<string, unknown>> {
  const agentIds = new Set(supportAgentIds());
  return fetchMockProfiles().filter((p) => agentIds.has(String(p.id)));
}

export function fetchMockUsersDirectory(): {
  profiles: Array<Record<string, unknown>>;
  roles: Array<Record<string, unknown>>;
} {
  const cfg = getLocalDevConfig();
  const profiles = fetchMockProfiles();
  const roles = (cfg?.accounts ?? []).map((a, i) => ({
    id: `local-mock-role-${String(i + 1).padStart(2, "0")}`,
    user_id: a.id,
    role: a.role,
  }));
  return { profiles, roles };
}

export function fetchMockPresenceOnline(): {
  windowMinutes: number;
  count: number;
  users: Array<Record<string, unknown>>;
} {
  const cfg = getLocalDevConfig();
  const now = new Date().toISOString();
  const users = (cfg?.accounts ?? []).map((a) => ({
    id: a.id,
    full_name: a.full_name,
    email: a.email,
    role: a.role,
    last_seen_at: now,
  }));
  return { windowMinutes: 5, count: users.length, users };
}

type MockInstruction = {
  id: string;
  person_name: string;
  title: string;
  href: string;
  image_url: string | null;
};

function buildDefaultMockInstructions(): MockInstruction[] {
  return [
    {
      id: "local-mock-inst-01",
      person_name: "تیم QC",
      title: "راهنمای ارزیابی لحن و همدلی",
      href: "https://docs.google.com/document/d/mock-qc-tone",
      image_url: null,
    },
    {
      id: "local-mock-inst-02",
      person_name: "مدیریت",
      title: "فرآیند ثبت و پیگیری اعتراض",
      href: "https://docs.google.com/document/d/mock-objections",
      image_url: null,
    },
    {
      id: "local-mock-inst-03",
      person_name: "پشتیبانی",
      title: "چک‌لیست پاسخ‌گویی در چت",
      href: "https://docs.google.com/document/d/mock-chat-checklist",
      image_url: null,
    },
  ];
}

let cachedInstructions: MockInstruction[] | undefined;

export function fetchMockInstructions(): MockInstruction[] {
  if (cachedInstructions === undefined) cachedInstructions = buildDefaultMockInstructions();
  return [...cachedInstructions];
}

export type MockBestConversation = {
  id: string;
  title: string;
  note: string | null;
  agent_label: string | null;
  gapify_href: string | null;
  image_url: string;
  sort_order: number;
};

function buildDefaultMockBestConversations(): MockBestConversation[] {
  return [
    {
      id: "local-mock-best-01",
      title: "نمونه همدلی در پیگیری واریز",
      note: "لحن آرام، تأیید درک مشکل مشتری، و خلاصهٔ اقدام بعدی در پایان چت.",
      agent_label: "علی محمدی",
      gapify_href: "https://chat.example.com/conversations/demo-1",
      image_url: "/taraz-logo-dark.svg",
      sort_order: 1,
    },
    {
      id: "local-mock-best-02",
      title: "توضیح شفاف محدودیت‌های امنیتی",
      note: "بدون اصطلاحات پیچیده؛ گزینهٔ جایگزین هم پیشنهاد شده است.",
      agent_label: "سارا احمدی",
      gapify_href: null,
      image_url: "/taraz-logo-dark.svg",
      sort_order: 2,
    },
  ];
}

let cachedBestConversations: MockBestConversation[] | undefined;

function getMockBestConversations(): MockBestConversation[] {
  if (cachedBestConversations === undefined) {
    cachedBestConversations = buildDefaultMockBestConversations();
  }
  return cachedBestConversations;
}

export function fetchMockBestConversations(): MockBestConversation[] {
  return [...getMockBestConversations()].sort((a, b) => a.sort_order - b.sort_order);
}

export function createMockBestConversation(input: {
  title: string;
  note: string | null;
  agent_label: string | null;
  gapify_href: string | null;
  image_url: string;
  sort_order: number;
}): MockBestConversation {
  const row: MockBestConversation = {
    id: `local-mock-best-${crypto.randomUUID().slice(0, 8)}`,
    title: input.title,
    note: input.note,
    agent_label: input.agent_label,
    gapify_href: input.gapify_href,
    image_url: input.image_url,
    sort_order: input.sort_order,
  };
  cachedBestConversations = [row, ...getMockBestConversations()];
  return row;
}

export function updateMockBestConversation(
  id: string,
  input: {
    title: string;
    note: string | null;
    agent_label: string | null;
    gapify_href: string | null;
    image_url: string;
  },
): MockBestConversation | undefined {
  const list = getMockBestConversations();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return undefined;
  const updated: MockBestConversation = { ...list[idx]!, ...input, id };
  const next = [...list];
  next[idx] = updated;
  cachedBestConversations = next;
  return updated;
}

export function deleteMockBestConversation(id: string): boolean {
  const list = getMockBestConversations();
  const next = list.filter((r) => r.id !== id);
  if (next.length === list.length) return false;
  cachedBestConversations = next;
  return true;
}

type MockConversation = Record<string, unknown>;

function buildDefaultMockConversations(): MockConversation[] {
  const { agentId } = accountIds();
  const now = new Date();
  const daysAgo = (n: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() - n);
    return d.toISOString();
  };

  const sampleTranscript = (topic: string) => [
    { role: "customer", text: `سلام، درباره ${topic} سوال دارم.` },
    { role: "agent", text: "سلام، در خدمتم. لطفاً جزئیات بیشتری بفرستید." },
    { role: "customer", text: "ممنون، الان اطلاعات را ارسال می‌کنم." },
    { role: "agent", text: "دریافت شد؛ در حال بررسی هستم." },
  ];

  return [
    {
      id: "local-mock-conv-01",
      customer_name: "علی رضایی",
      customer_id: "cust-1001",
      agent_id: agentId,
      channel: "chat",
      subject: "پیگیری سفارش",
      transcript: sampleTranscript("پیگیری سفارش"),
      status: "pending",
      started_at: daysAgo(0),
      ended_at: null,
      created_at: daysAgo(0),
    },
    {
      id: "local-mock-conv-02",
      customer_name: "مریم احمدی",
      customer_id: "cust-1002",
      agent_id: agentId,
      channel: "email",
      subject: "مشکل ورود به حساب",
      transcript: sampleTranscript("مشکل ورود"),
      status: "pending",
      started_at: daysAgo(1),
      ended_at: null,
      created_at: daysAgo(1),
    },
    {
      id: "local-mock-conv-03",
      customer_name: "حسین کریمی",
      customer_id: "cust-1003",
      agent_id: agentId,
      channel: "phone",
      subject: "استرداد وجه",
      transcript: sampleTranscript("استرداد وجه"),
      status: "reviewed",
      started_at: daysAgo(4),
      ended_at: daysAgo(4),
      created_at: daysAgo(4),
    },
    {
      id: "local-mock-conv-04",
      customer_name: "سارا موسوی",
      customer_id: "cust-1004",
      agent_id: agentId,
      channel: "chat",
      subject: "راهنمای استفاده از سرویس",
      transcript: sampleTranscript("راهنمای سرویس"),
      status: "reviewed",
      started_at: daysAgo(6),
      ended_at: daysAgo(6),
      created_at: daysAgo(6),
    },
  ];
}

let cachedConversations: MockConversation[] | undefined;

export function getMockConversations(): MockConversation[] {
  if (cachedConversations === undefined) cachedConversations = buildDefaultMockConversations();
  return cachedConversations;
}

export function fetchMockConversations(opts: {
  userId: string;
  isStaff: boolean;
}): MockConversation[] {
  let rows = getMockConversations().map((c) => ({ ...c }));
  if (!opts.isStaff) {
    rows = rows.filter((c) => String(c.agent_id) === opts.userId);
  }
  return rows.sort((a, b) =>
    String(b.started_at).localeCompare(String(a.started_at)),
  );
}

export function findMockConversation(id: string): MockConversation | undefined {
  const row = getMockConversations().find((c) => String(c.id) === id);
  return row ? { ...row } : undefined;
}

type MockReview = Record<string, unknown>;

function buildDefaultMockReviews(): MockReview[] {
  const { agentId, qcId } = accountIds();
  const convs = getMockConversations().filter((c) => c.status === "reviewed");
  const now = new Date();
  const daysAgo = (n: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() - n);
    return d.toISOString();
  };

  return convs.map((c, i) => ({
    id: `local-mock-review-${String(i + 1).padStart(2, "0")}`,
    conversation_id: c.id,
    reviewer_id: qcId,
    agent_id: agentId,
    tone: i === 0 ? 8 : 7,
    empathy_assurance: i === 0 ? 9 : 7,
    problem_solving: i === 0 ? 8 : 6,
    clarity: i === 0 ? 8 : 7,
    final_score: i === 0 ? 8.25 : 6.75,
    status: i === 0 ? "approved" : "warning",
    qc_notes:
      i === 0
        ? "پاسخ‌گویی مناسب و حرفه‌ای بود."
        : "نیاز به بهبود در تشریح مراحل حل مشکل.",
    internal_notes: null,
    improvement_suggestions: i === 0 ? null : "از جملات کوتاه‌تر و شفاف‌تر استفاده کنید.",
    created_at: daysAgo(4 - i),
    updated_at: daysAgo(4 - i),
  }));
}

let cachedReviews: MockReview[] | undefined;

export function getMockReviews(): MockReview[] {
  if (cachedReviews === undefined) cachedReviews = buildDefaultMockReviews();
  return cachedReviews;
}

export function fetchMockReviews(opts: {
  userId: string;
  isStaff: boolean;
}): MockReview[] {
  let rows = getMockReviews().map((r) => ({ ...r }));
  if (!opts.isStaff) {
    rows = rows.filter((r) => String(r.agent_id) === opts.userId);
  }
  return rows.sort((a, b) =>
    String(b.created_at).localeCompare(String(a.created_at)),
  );
}

export function findMockReviewByConversationId(conversationId: string): MockReview | undefined {
  const row = getMockReviews().find((r) => String(r.conversation_id) === conversationId);
  return row ? { ...row } : undefined;
}

function isInRange(dateKey: string, startKey: string, endKey: string): boolean {
  if (startKey === "all" && endKey === "all") return true;
  return dateKey >= startKey && dateKey <= endKey;
}

export function buildMockManagerDashboard(
  _preset: DashboardPreset,
  startKey: string,
  endKey: string,
) {
  const allEvaluations = fetchMockAgentEvaluations(
    { allTime: true, view: "dashboard" },
    { isStaff: true, userId: "" },
  );
  const evaluations = fetchMockAgentEvaluations(
    { allTime: startKey === "all", start: startKey, end: endKey, view: "dashboard" },
    { isStaff: true, userId: "" },
  );
  const profiles = mockProfiles();
  const agentProfile = profiles.find((p) => p.id === accountIds().agentId);
  const qcProfile = profiles.find((p) => p.id === accountIds().qcId);
  const rangeRows = evaluations.filter((e) =>
    isInRange(String(e.period_date).slice(0, 10), startKey, endKey),
  );
  const avgScore =
    rangeRows.length > 0
      ? rangeRows.reduce((s, r) => s + Number(r.final_score ?? 0), 0) / rangeRows.length
      : 0;

  const dailyMap = new Map<string, { total: number; count: number }>();
  rangeRows.forEach((e) => {
    const key = String(e.period_date).slice(0, 10);
    const cur = dailyMap.get(key) ?? { total: 0, count: 0 };
    cur.total += Number(e.final_score ?? 0);
    cur.count += 1;
    dailyMap.set(key, cur);
  });

  const trendData = [...dailyMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, row]) => ({
      key,
      score: row.count > 0 ? Number((row.total / row.count).toFixed(2)) : 0,
      reviews: row.count,
    }));

  const agentStats = new Map<
    string,
    {
      finalTotal: number;
      toneTotal: number;
      empathyTotal: number;
      problemTotal: number;
      clarityTotal: number;
      count: number;
    }
  >();
  rangeRows.forEach((e) => {
    const agentId = String(e.agent_id);
    const cur = agentStats.get(agentId) ?? {
      finalTotal: 0,
      toneTotal: 0,
      empathyTotal: 0,
      problemTotal: 0,
      clarityTotal: 0,
      count: 0,
    };
    cur.finalTotal += Number(e.final_score ?? 0);
    cur.toneTotal += Number(e.tone ?? 0);
    cur.empathyTotal += Number(e.empathy_assurance ?? 0);
    cur.problemTotal += Number(e.problem_solving ?? 0);
    cur.clarityTotal += Number(e.clarity ?? 0);
    cur.count += 1;
    agentStats.set(agentId, cur);
  });

  const leaderboard = agentProfile
    ? (() => {
        const stats = agentStats.get(String(agentProfile.id));
        const evaluationCount = stats?.count ?? 0;
        const avg = (total: number) =>
          evaluationCount > 0 ? Number((total / evaluationCount).toFixed(2)) : null;
        return [
          {
            id: String(agentProfile.id),
            name: String(agentProfile.full_name),
            avgScore: stats ? avg(stats.finalTotal) : null,
            evaluationCount,
            paramAvgs: {
              tone: stats ? avg(stats.toneTotal) : null,
              empathy_assurance: stats ? avg(stats.empathyTotal) : null,
              problem_solving: stats ? avg(stats.problemTotal) : null,
              clarity: stats ? avg(stats.clarityTotal) : null,
            },
          },
        ];
      })()
    : [];

  return {
    supportAgentsCount: 1,
    metrics: {
      avgScore,
      lowScoreEvaluationsCount: rangeRows.filter((e) =>
        isCriticalEvaluation(e as Record<string, unknown>, DEFAULT_SCORE_THRESHOLDS),
      ).length,
      reviewsInRangeCount: rangeRows.length,
      hasRangeRows: rangeRows.length > 0,
      trendData,
      ranking: agentProfile
        ? [{ name: String(agentProfile.full_name), score: Number(avgScore.toFixed(2)) }]
        : [],
      paramBreakdown: [
        { label: "لحن", avg: 7.5 },
        { label: "همدلی و ایجاد اطمینان", avg: 7.2 },
        { label: "تشخیص و حل مسئله", avg: 7.8 },
        { label: "وضوح و شفافیت", avg: 7.4 },
      ],
      qcStats: qcProfile
        ? (() => {
            const qcId = String(qcProfile.id);
            const qcWindowRows = allEvaluations.filter(
              (e) =>
                String(e.evaluator_id) === qcId &&
                isInRange(String(e.created_at).slice(0, 10), startKey, endKey),
            );
            const qcWindowAvg =
              qcWindowRows.length > 0
                ? qcWindowRows.reduce((s, r) => s + Number(r.final_score ?? 0), 0) /
                  qcWindowRows.length
                : 0;
            const lastRegistered = allEvaluations
              .filter((e) => String(e.evaluator_id) === qcId)
              .map((e) => String(e.created_at).slice(0, 10))
              .sort((a, b) => b.localeCompare(a))[0];
            return [
              {
                id: qcId,
                name: String(qcProfile.full_name),
                windowCount: qcWindowRows.length,
                totalCount: allEvaluations.filter((e) => String(e.evaluator_id) === qcId).length,
                windowAvg: qcWindowAvg,
                lastActivity: lastRegistered ?? null,
              },
            ];
          })()
        : [],
      leaderboard,
    },
  };
}

export function buildMockQcDashboard(
  _preset: DashboardPreset,
  startKey: string,
  endKey: string,
  evaluatorUserId: string,
) {
  const evaluations = fetchMockAgentEvaluations(
    {
      allTime: startKey === "all",
      start: startKey,
      end: endKey,
      view: "dashboard",
      evaluator_id: evaluatorUserId,
    },
    { isStaff: true, userId: evaluatorUserId },
  );
  const rangeRows = evaluations.filter((e) =>
    isInRange(String(e.period_date).slice(0, 10), startKey, endKey),
  );
  const profiles = mockProfiles().map((p) => ({ id: String(p.id), full_name: String(p.full_name) }));

  const dayBuckets = new Map<string, { total: number; count: number }>();
  rangeRows.forEach((e) => {
    const key = String(e.period_date).slice(0, 10);
    const bucket = dayBuckets.get(key) ?? { total: 0, count: 0 };
    bucket.total += Number(e.final_score ?? 0);
    bucket.count += 1;
    dayBuckets.set(key, bucket);
  });

  const dailyData = [...dayBuckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, bucket]) => ({
      dateKey,
      avgScore: bucket.count > 0 ? Number((bucket.total / bucket.count).toFixed(2)) : 0,
      evaluations: bucket.count,
    }));

  const distLabels = ["۰-۲", "۳-۴", "۵-۶", "۷-۸", "۹-۱۰"];
  const distCounts = new Map(distLabels.map((l) => [l, 0]));
  rangeRows.forEach((e) => {
    const score = Number(e.final_score ?? 0);
    let bucket = "۹-۱۰";
    if (score < 3) bucket = "۰-۲";
    else if (score < 5) bucket = "۳-۴";
    else if (score < 7) bucket = "۵-۶";
    else if (score < 9) bucket = "۷-۸";
    distCounts.set(bucket, (distCounts.get(bucket) ?? 0) + 1);
  });

  const objections = getMockObjections();
  const pendingObjections = objections.filter((o) => o.status === "pending").length;

  const avgScoreGiven =
    rangeRows.length > 0
      ? Number(
          (
            rangeRows.reduce((sum, e) => sum + Number(e.final_score ?? 0), 0) / rangeRows.length
          ).toFixed(1),
        )
      : 0;

  const pendingConversations = getMockConversations().filter((c) => c.status === "pending");

  return {
    pending: pendingObjections,
    avgScoreGiven,
    critical: rangeRows.filter((e) =>
      isCriticalEvaluation(e as Record<string, unknown>, DEFAULT_SCORE_THRESHOLDS),
    ).length,
    reviewsInRange: rangeRows.length,
    dailyData,
    distData: distLabels.map((label) => ({ label, count: distCounts.get(label) ?? 0 })),
    pendingQueue: pendingConversations.slice(0, 8).map((c) => ({
      id: c.id,
      customer_name: c.customer_name,
      agent_id: c.agent_id,
      channel: c.channel,
      status: c.status,
      started_at: c.started_at,
    })),
    profiles,
  };
}

export function logLocalDevMockStatus(): void {
  if (!isLocalDevMockEnabled()) return;
  console.log(
    `[local-dev] Mock data enabled (${getMockAgentEvaluations().length} evaluations, ${getMockObjections().length} objections, ${getMockConversations().length} conversations, ${fetchMockInstructions().length} instructions, ${fetchMockBestConversations().length} best conversations — no MySQL required)`,
  );
}

type MockObjection = Record<string, unknown>;

function profileName(id: string): string | null {
  const p = mockProfiles().find((x) => String(x.id) === id);
  return p ? String(p.full_name) : null;
}

function evalFields(evaluationId: string): {
  period_date: string | null;
  final_score: number | null;
  chat_id: string | null;
  chat_topic: string | null;
  evaluator_id: string | null;
  evaluator_name: string | null;
  contact_channel: string | null;
} {
  const ev = getMockAgentEvaluations().find((e) => String(e.id) === evaluationId);
  if (!ev) {
    return {
      period_date: null,
      final_score: null,
      chat_id: null,
      chat_topic: null,
      evaluator_id: null,
      evaluator_name: null,
      contact_channel: null,
    };
  }
  const { qcId } = accountIds();
  const evaluatorId = String(ev.evaluator_id ?? qcId);
  return {
    period_date: ev.period_date != null ? String(ev.period_date) : null,
    final_score: ev.final_score != null ? Number(ev.final_score) : null,
    chat_id: ev.chat_id != null ? String(ev.chat_id) : null,
    chat_topic: ev.chat_topic != null ? String(ev.chat_topic) : null,
    evaluator_id: evaluatorId,
    evaluator_name: profileName(evaluatorId),
    contact_channel: ev.contact_channel != null ? String(ev.contact_channel) : null,
  };
}

function enrichMockObjection(o: MockObjection): MockObjection {
  const ef = evalFields(String(o.evaluation_id));
  const agentId = String(o.agent_id);
  const reviewedBy = o.reviewed_by != null ? String(o.reviewed_by) : null;
  const managerReviewedBy =
    o.manager_reviewed_by != null ? String(o.manager_reviewed_by) : null;
  return {
    ...o,
    ...ef,
    agent_name: profileName(agentId),
    reviewer_name: reviewedBy ? profileName(reviewedBy) : null,
    manager_reviewer_name: managerReviewedBy ? profileName(managerReviewedBy) : null,
  };
}

function buildDefaultMockObjections(): MockObjection[] {
  const { agentId, qcId, managerId } = accountIds();
  const evals = getMockAgentEvaluations();
  const now = new Date();
  const daysAgo = (n: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() - n);
    return d.toISOString();
  };

  const evalLow = evals[1];
  const evalCritical = evals[4];
  const evalMid = evals[3];
  const evalHigh = evals[2];

  return [
    {
      id: "local-mock-obj-01",
      evaluation_id: String(evalLow?.id ?? "local-mock-eval-02"),
      agent_id: agentId,
      message: "امتیاز لحن پایین‌تر از انتظار من بود؛ لطفاً مکالمه را دوباره بررسی کنید.",
      status: "pending",
      manager_discussed_with_agent: false,
      manager_reviewed_by: null,
      manager_reviewed_at: null,
      qc_notes: null,
      agent_satisfaction: null,
      agent_satisfaction_at: null,
      reviewed_by: null,
      reviewed_at: null,
      created_at: daysAgo(1),
      updated_at: daysAgo(1),
    },
    {
      id: "local-mock-obj-02",
      evaluation_id: String(evalCritical?.id ?? "local-mock-eval-05"),
      agent_id: agentId,
      message: "با مشتری با احترام برخورد کردم و راه‌حل ارائه دادم؛ رد این ارزیابی را قبول ندارم.",
      status: "rejected",
      manager_discussed_with_agent: false,
      manager_reviewed_by: null,
      manager_reviewed_at: null,
      qc_notes: "امتیازدهی مطابق چک‌لیست QC انجام شده؛ لحن در بخش میانی مکالمه نامناسب بود.",
      agent_satisfaction: null,
      agent_satisfaction_at: null,
      reviewed_by: qcId,
      reviewed_at: daysAgo(2),
      created_at: daysAgo(3),
      updated_at: daysAgo(2),
    },
    {
      id: "local-mock-obj-03",
      evaluation_id: String(evalMid?.id ?? "local-mock-eval-04"),
      agent_id: agentId,
      message: "پاسخ‌گویی کامل بود؛ امتیاز نهایی باید بالاتر ثبت می‌شد.",
      status: "approved",
      manager_discussed_with_agent: true,
      manager_reviewed_by: managerId,
      manager_reviewed_at: daysAgo(5),
      qc_notes: "اعتراض پذیرفته شد و امتیاز اصلاح گردید.",
      agent_satisfaction: null,
      agent_satisfaction_at: null,
      reviewed_by: qcId,
      reviewed_at: daysAgo(6),
      created_at: daysAgo(7),
      updated_at: daysAgo(5),
    },
    {
      id: "local-mock-obj-04",
      evaluation_id: String(evalHigh?.id ?? "local-mock-eval-03"),
      agent_id: agentId,
      message: "ارزیابی QC با واقعیت مکالمه همخوانی نداشت؛ درخواست بازبینی مجدد دارم.",
      status: "approved",
      manager_discussed_with_agent: true,
      manager_reviewed_by: managerId,
      manager_reviewed_at: daysAgo(3),
      qc_notes: "اعتراض بررسی شد؛ امتیاز نهایی اصلاح گردید.",
      agent_satisfaction: null,
      agent_satisfaction_at: null,
      reviewed_by: qcId,
      reviewed_at: daysAgo(4),
      created_at: daysAgo(5),
      updated_at: daysAgo(3),
    },
  ];
}

let cachedObjections: MockObjection[] | undefined;

export function getMockObjections(): MockObjection[] {
  if (cachedObjections === undefined) cachedObjections = buildDefaultMockObjections();
  return cachedObjections;
}

export function stripMockObjectionStaffIdentity(row: MockObjection): MockObjection {
  return {
    ...row,
    reviewed_by: null,
    reviewer_name: null,
    manager_reviewed_by: null,
    manager_reviewer_name: null,
    evaluator_name: null,
  };
}

export function fetchMockObjections(opts: {
  userId: string;
  isStaff: boolean;
}): MockObjection[] {
  let rows = getMockObjections().map(enrichMockObjection);
  if (!opts.isStaff) {
    rows = rows
      .filter((o) => String(o.agent_id) === opts.userId)
      .map(stripMockObjectionStaffIdentity);
  }
  return rows.sort((a, b) =>
    String(b.created_at).localeCompare(String(a.created_at)),
  );
}

export function findMockObjection(id: string): MockObjection | undefined {
  const row = getMockObjections().find((o) => String(o.id) === id);
  return row ? enrichMockObjection({ ...row }) : undefined;
}

export type MockChangeLogEntry = {
  id: string;
  objection_id: string;
  evaluation_id: string;
  changed_by: string | null;
  event_type: "baseline" | "edit";
  changes: ChangeEntry[];
  created_at: string;
};

let cachedChangeLog: MockChangeLogEntry[] = [];

export function insertMockBaseline(
  objectionId: string,
  evaluationId: string,
  evalRow: Record<string, unknown>,
): void {
  cachedChangeLog.push({
    id: `local-mock-ecl-${crypto.randomUUID().slice(0, 8)}`,
    objection_id: objectionId,
    evaluation_id: evaluationId,
    changed_by: null,
    event_type: "baseline",
    changes: buildBaselineChanges(evalRow),
    created_at: new Date().toISOString(),
  });
}

export function insertMockEditIfChanged(
  objectionId: string,
  evaluationId: string,
  changedBy: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): void {
  const changes = diffEvaluationChanges(before, after);
  if (changes.length === 0) return;
  cachedChangeLog.push({
    id: `local-mock-ecl-${crypto.randomUUID().slice(0, 8)}`,
    objection_id: objectionId,
    evaluation_id: evaluationId,
    changed_by: changedBy,
    event_type: "edit",
    changes,
    created_at: new Date().toISOString(),
  });
}

export function fetchMockChangeLog(objectionId: string): MockChangeLogEntry[] {
  return cachedChangeLog
    .filter((e) => e.objection_id === objectionId)
    .slice()
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function findLatestMockObjectionIdForEval(evaluationId: string): string | null {
  const rows = getMockObjections()
    .filter((o) => String(o.evaluation_id) === evaluationId)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return rows[0] ? String(rows[0].id) : null;
}

export function createMockObjection(
  agentId: string,
  evaluationId: string,
  message: string,
): MockObjection {
  const pending = getMockObjections().find(
    (o) => String(o.evaluation_id) === evaluationId && o.status === "pending",
  );
  if (pending) {
    throw new Error("DUPLICATE_PENDING");
  }
  const now = new Date().toISOString();
  const row: MockObjection = {
    id: `local-mock-obj-${crypto.randomUUID().slice(0, 8)}`,
    evaluation_id: evaluationId,
    agent_id: agentId,
    message,
    status: "pending",
    manager_discussed_with_agent: false,
    manager_reviewed_by: null,
    manager_reviewed_at: null,
    qc_notes: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: now,
    updated_at: now,
  };
  cachedObjections = [row, ...getMockObjections()];
  const ev = getMockAgentEvaluations().find((e) => String(e.id) === evaluationId);
  if (ev) insertMockBaseline(String(row.id), evaluationId, ev as Record<string, unknown>);
  return stripMockObjectionStaffIdentity(enrichMockObjection({ ...row }));
}

export function patchMockObjectionQc(
  id: string,
  status: "approved" | "rejected",
  qcNotes: string | null,
  reviewerId: string,
): MockObjection | undefined {
  const list = getMockObjections();
  const idx = list.findIndex((o) => String(o.id) === id);
  if (idx < 0) return undefined;
  const existing = list[idx]!;
  if (existing.status !== "pending") return undefined;
  const now = new Date().toISOString();
  const updated: MockObjection = {
    ...existing,
    status,
    qc_notes: qcNotes,
    reviewed_by: reviewerId,
    reviewed_at: now,
    updated_at: now,
  };
  cachedObjections = list.map((o, i) => (i === idx ? updated : o));
  return enrichMockObjection({ ...updated });
}

export function patchMockObjectionDiscussed(
  id: string,
  reviewerId: string,
): MockObjection | undefined {
  const list = getMockObjections();
  const idx = list.findIndex((o) => String(o.id) === id);
  if (idx < 0) return undefined;
  const existing = list[idx]!;
  if (existing.manager_discussed_with_agent === true) {
    return undefined;
  }
  const now = new Date().toISOString();
  const updated: MockObjection = {
    ...existing,
    manager_discussed_with_agent: true,
    manager_reviewed_by: reviewerId,
    manager_reviewed_at: now,
    updated_at: now,
  };
  cachedObjections = list.map((o, i) => (i === idx ? updated : o));
  return enrichMockObjection({ ...updated });
}

export function patchMockObjectionAgentSatisfaction(
  id: string,
  agentId: string,
  satisfaction: "satisfied" | "dissatisfied",
): MockObjection | undefined {
  const list = getMockObjections();
  const idx = list.findIndex((o) => String(o.id) === id);
  if (idx < 0) return undefined;
  const existing = list[idx]!;
  if (String(existing.agent_id) !== agentId) return undefined;
  if (existing.status === "pending") return undefined;
  const now = new Date().toISOString();
  const updated: MockObjection = {
    ...existing,
    agent_satisfaction: satisfaction,
    agent_satisfaction_at: now,
    updated_at: now,
  };
  cachedObjections = list.map((o, i) => (i === idx ? updated : o));
  return enrichMockObjection({ ...updated });
}

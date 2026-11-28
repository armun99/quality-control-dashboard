import { isDashboardAllTime, type DashboardDatePreset } from "@/lib/dashboard-date-range";

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Build query string for GET /api/agent-evaluations */
export function buildAgentEvaluationsQuery(parts: {
  view?: "dashboard" | "picker" | "full" | "list" | "report";
  allTime?: boolean;
  start?: string;
  end?: string;
  agent_id?: string;
  /** Substring on support agent full_name (server-side). */
  agent_name?: string;
  evaluator_id?: string;
  chat_id_contains?: string;
  period_type?: string;
  score_min?: number;
  score_max?: number;
  case?: "critical" | "excellent";
  date_by?: "conversation" | "registered";
  limit?: number;
}): string {
  const q = new URLSearchParams();
  if (parts.view) q.set("view", parts.view);
  if (parts.allTime) q.set("all", "1");

  const start = parts.start?.slice(0, 10);
  const end = parts.end?.slice(0, 10);
  if (DATE_KEY_RE.test(start ?? "") && DATE_KEY_RE.test(end ?? "") && !parts.allTime) {
    const lo = start! <= end! ? start! : end!;
    const hi = start! <= end! ? end! : start!;
    q.set("start", lo);
    q.set("end", hi);
  }

  if (parts.agent_id) q.set("agent_id", parts.agent_id);
  const agentName = parts.agent_name?.trim();
  if (agentName) q.set("agent_name", agentName);
  if (parts.evaluator_id) q.set("evaluator_id", parts.evaluator_id);

  const chat = parts.chat_id_contains?.trim();
  if (chat) q.set("chat_id", chat);

  if (parts.period_type) q.set("period_type", parts.period_type);
  if (parts.score_min != null) q.set("score_min", String(parts.score_min));
  if (parts.score_max != null) q.set("score_max", String(parts.score_max));
  if (parts.case === "critical" || parts.case === "excellent") q.set("case", parts.case);
  if (parts.date_by) q.set("date_by", parts.date_by);
  if (parts.limit != null && Number.isFinite(parts.limit) && parts.limit > 0) {
    q.set("limit", String(Math.floor(parts.limit)));
  }

  const s = q.toString();
  return s ? `?${s}` : "";
}

export function dashboardPresetToEvalParams(startKey: string, endKey: string) {
  if (isDashboardAllTime(startKey, endKey)) return { allTime: true as const };
  return { start: startKey, end: endKey };
}

export function buildDashboardApiQuery(
  preset: DashboardDatePreset,
  startKey: string,
  endKey: string,
): string {
  const q = new URLSearchParams();
  q.set("preset", preset);
  if (preset === "custom") {
    q.set("start", startKey);
    q.set("end", endKey);
  }
  return `?${q.toString()}`;
}

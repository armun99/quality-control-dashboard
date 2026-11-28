import { formatEvaluationDbId, shortRefId } from "@/lib/evaluation-ref";

import type { AgentSatisfaction } from "@/lib/agent-satisfaction";

export type ObjectionStatus = "pending" | "approved" | "rejected";

export type EvaluationObjection = {
  id: string;
  evaluation_id: string;
  agent_id: string;
  message: string;
  status: ObjectionStatus;
  manager_discussed_with_agent: boolean;
  manager_reviewed_by: string | null;
  manager_reviewed_at: string | null;
  qc_notes: string | null;
  agent_satisfaction: AgentSatisfaction | null;
  agent_satisfaction_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  period_date: string | null;
  final_score: number | null;
  chat_id: string | null;
  chat_topic: string | null;
  contact_channel: string | null;
  agent_name: string | null;
  evaluator_id?: string | null;
  evaluator_name: string | null;
  reviewer_name: string | null;
  manager_reviewer_name: string | null;
};

export const OBJECTION_STATUS_LABELS: Record<ObjectionStatus, string> = {
  pending: "در انتظار QC",
  approved: "QC: تأیید شده",
  rejected: "QC: رد شده",
};

export const MANAGER_DISCUSSED_LABELS = {
  yes: "بررسی شده",
  no: "بررسی نشده",
} as const;

export function objectionStatusVariant(
  status: ObjectionStatus,
): "default" | "secondary" | "destructive" | "outline" {
  if (status === "pending") return "secondary";
  if (status === "approved") return "default";
  return "destructive";
}

export function managerDiscussedVariant(
  o: Pick<EvaluationObjection, "manager_discussed_with_agent">,
): "default" | "secondary" | "destructive" | "outline" {
  return o.manager_discussed_with_agent ? "default" : "secondary";
}

export function managerDiscussedLabel(
  o: Pick<EvaluationObjection, "manager_discussed_with_agent">,
): string {
  return o.manager_discussed_with_agent
    ? MANAGER_DISCUSSED_LABELS.yes
    : MANAGER_DISCUSSED_LABELS.no;
}

/** کوتاه‌سازی UUID برای نمایش (مثلاً ۸ کاراکتر) */
export { shortRefId } from "@/lib/evaluation-ref";

/** برچسب شناسهٔ ارزیابی / تیکت — اولویت با chat_id */
export function evaluationTicketLabel(
  o: Pick<EvaluationObjection, "chat_id" | "evaluation_id" | "chat_topic">,
): string {
  if (o.chat_id?.trim()) return `#${o.chat_id.trim()}`;
  return formatEvaluationDbId(o.evaluation_id);
}

export type EvaluationRefFields = {
  chat_id: string | null;
  chat_topic: string | null;
  evaluation_id: string;
  period_date?: string | null;
  final_score?: number | null;
};

export function canManagerMarkDiscussed(
  o: Pick<EvaluationObjection, "manager_discussed_with_agent">,
): boolean {
  return !o.manager_discussed_with_agent;
}

export function managerReviewActionLabel(
  o: Pick<EvaluationObjection, "status" | "manager_discussed_with_agent">,
): string {
  if (canManagerMarkDiscussed(o)) return "ثبت بررسی";
  return "جزئیات";
}

export type QcStatusFilter = "all" | ObjectionStatus;
export type ManagerDiscussedFilter = "all" | "yes" | "no";

export const QC_STATUS_FILTER_OPTIONS: { value: QcStatusFilter; label: string }[] = [
  { value: "all", label: "همه" },
  { value: "pending", label: "در انتظار QC" },
  { value: "approved", label: "تأیید شده توسط QC" },
  { value: "rejected", label: "رد شده توسط QC" },
];

export const MANAGER_DISCUSSED_FILTER_OPTIONS: { value: ManagerDiscussedFilter; label: string }[] =
  [
    { value: "all", label: "همه" },
    { value: "yes", label: "بررسی شده با سرپرست" },
    { value: "no", label: "بررسی نشده با سرپرست" },
  ];

export const AGENT_FILTER_ALL = "__all__";
export const EVALUATOR_FILTER_ALL = "__all_evaluators__";

export type ObjectionListFilters = {
  qcStatus?: QcStatusFilter;
  managerDiscussed?: ManagerDiscussedFilter;
  agentId?: string;
  /** Original evaluation QC (`agent_evaluations.evaluator_id`) */
  evaluatorId?: string;
  /** Case-insensitive substring match on chat_id */
  chatIdContains?: string;
  /** Inclusive YYYY-MM-DD bounds on objection created_at */
  dateFrom?: string;
  dateTo?: string;
};

export function filterObjections(
  list: EvaluationObjection[],
  filters: ObjectionListFilters,
): EvaluationObjection[] {
  let rows = list;
  if (filters.qcStatus && filters.qcStatus !== "all") {
    rows = rows.filter((o) => o.status === filters.qcStatus);
  }
  if (filters.managerDiscussed && filters.managerDiscussed !== "all") {
    rows = rows.filter((o) =>
      filters.managerDiscussed === "yes"
        ? o.manager_discussed_with_agent
        : !o.manager_discussed_with_agent,
    );
  }
  if (filters.agentId && filters.agentId !== AGENT_FILTER_ALL) {
    rows = rows.filter((o) => o.agent_id === filters.agentId);
  }
  if (filters.evaluatorId && filters.evaluatorId !== EVALUATOR_FILTER_ALL) {
    rows = rows.filter((o) => o.evaluator_id === filters.evaluatorId);
  }
  const chatQ = filters.chatIdContains?.trim().replace(/^#/, "").toLowerCase();
  if (chatQ) {
    rows = rows.filter((o) => (o.chat_id ?? "").toLowerCase().includes(chatQ));
  }
  return rows;
}

export function objectionFilterEmptyMessage(filters: ObjectionListFilters): string {
  const parts: string[] = [];
  if (filters.qcStatus && filters.qcStatus !== "all") {
    parts.push(QC_STATUS_FILTER_OPTIONS.find((o) => o.value === filters.qcStatus)?.label ?? "");
  }
  if (filters.managerDiscussed && filters.managerDiscussed !== "all") {
    parts.push(
      MANAGER_DISCUSSED_FILTER_OPTIONS.find((o) => o.value === filters.managerDiscussed)?.label ??
        "",
    );
  }
  if (filters.agentId && filters.agentId !== AGENT_FILTER_ALL) {
    parts.push("این کارشناس");
  }
  if (filters.evaluatorId && filters.evaluatorId !== EVALUATOR_FILTER_ALL) {
    parts.push("این کارشناس QC");
  }
  const chatQ = filters.chatIdContains?.trim();
  if (chatQ) {
    parts.push(`شناسه چت «${chatQ}»`);
  }
  if (filters.dateFrom || filters.dateTo) {
    parts.push("بازه تاریخ");
  }
  if (parts.length === 0) return "اعتراضی ثبت نشده";
  return `اعتراضی با فیلتر «${parts.filter(Boolean).join(" · ")}» یافت نشد`;
}

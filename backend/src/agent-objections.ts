/**
 * Agent API: list / get / review evaluation objections.
 * Mounted under /api/agent-import/objections (same API key as CSV import).
 */
import crypto from "node:crypto";

import type { Express, Request, Response } from "express";
import rateLimit from "express-rate-limit";

import {
  agentEvaluatorIdConfigured,
  requireAgentApiKey,
} from "./agent-import.js";
import { pool, q, qOne } from "./db.js";
import { assertEvaluatorEligibility, toNum, weightedFinal } from "./eval-import-helpers.js";
import { diffEvaluationChanges } from "./evaluation-change-log.js";
import { bustDashboardCaches } from "./memory-cache.js";

type ObjectionStatus = "pending" | "approved" | "rejected";

type AgentObjectionRow = {
  id: string;
  evaluation_id: string;
  agent_id: string;
  message: string;
  status: ObjectionStatus;
  qc_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  created_at: Date;
  updated_at: Date;
  period_date: string | null;
  final_score: number | null;
  tone: number | null;
  empathy_assurance: number | null;
  problem_solving: number | null;
  clarity: number | null;
  chat_id: string | null;
  chat_topic: string | null;
  contact_channel: string | null;
  notes: string | null;
  agent_name: string | null;
  evaluator_name: string | null;
};

const LIST_SELECT = `
  SELECT
    o.id, o.evaluation_id, o.agent_id, o.message, o.status,
    o.qc_notes, o.reviewed_by, o.reviewed_at, o.created_at, o.updated_at,
    ae.period_date, ae.final_score, ae.tone, ae.empathy_assurance,
    ae.problem_solving, ae.clarity, ae.chat_id, ae.chat_topic, ae.contact_channel,
    ae.notes,
    agent.full_name AS agent_name,
    evaluator.full_name AS evaluator_name
  FROM evaluation_objections o
  INNER JOIN agent_evaluations ae ON ae.id = o.evaluation_id
  INNER JOIN profiles agent ON agent.id = o.agent_id
  INNER JOIN profiles evaluator ON evaluator.id = ae.evaluator_id
`;

function parseYmd(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function mapAgentObjection(row: AgentObjectionRow, includeNotes: boolean) {
  const base = {
    id: row.id,
    evaluation_id: row.evaluation_id,
    agent_id: row.agent_id,
    message: row.message,
    status: row.status,
    qc_notes: row.qc_notes,
    reviewed_at: row.reviewed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    period_date: row.period_date ?? null,
    final_score: row.final_score != null ? Number(row.final_score) : null,
    tone: row.tone != null ? Number(row.tone) : null,
    empathy_assurance: row.empathy_assurance != null ? Number(row.empathy_assurance) : null,
    problem_solving: row.problem_solving != null ? Number(row.problem_solving) : null,
    clarity: row.clarity != null ? Number(row.clarity) : null,
    chat_id: row.chat_id ?? null,
    chat_topic: row.chat_topic ?? null,
    contact_channel: row.contact_channel ?? null,
    agent_name: row.agent_name ?? null,
    evaluator_name: row.evaluator_name ?? null,
  };
  if (!includeNotes) return base;
  return { ...base, notes: row.notes ?? null };
}

function scoreInRange(n: number): boolean {
  return Number.isFinite(n) && n >= 0 && n <= 10;
}

async function resolveEvaluatorId(res: Response): Promise<string | null> {
  const evaluatorId = agentEvaluatorIdConfigured();
  if (!evaluatorId) {
    res.status(503).json({
      error: "ارزیاب ایجنت پیکربندی نشده است (AGENT_EVALUATOR_ID)",
    });
    return null;
  }
  try {
    await assertEvaluatorEligibility(pool, evaluatorId);
  } catch (e) {
    res.status(503).json({
      error: e instanceof Error ? e.message : "ارزیاب ایجنت معتبر نیست",
    });
    return null;
  }
  return evaluatorId;
}

export function registerAgentObjectionRoutes(app: Express): void {
  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many agent requests, please try again later." },
  });

  app.get(
    "/api/agent-import/objections",
    limiter,
    requireAgentApiKey,
    async (req: Request, res: Response) => {
      try {
        if (!(await resolveEvaluatorId(res))) return;

        const statusRaw = typeof req.query.status === "string" ? req.query.status.trim() : "";
        const statusFilter: ObjectionStatus | "all" | null =
          statusRaw === "" || statusRaw === "pending"
            ? "pending"
            : statusRaw === "approved" || statusRaw === "rejected" || statusRaw === "all"
              ? statusRaw
              : null;
        if (statusFilter === null) {
          res.status(400).json({
            error: "status نامعتبر است (pending | approved | rejected | all)",
          });
          return;
        }

        let dateFrom = parseYmd(req.query.date_from ?? req.query.from);
        let dateTo = parseYmd(req.query.date_to ?? req.query.to);
        if (dateFrom && dateTo && dateFrom > dateTo) {
          const tmp = dateFrom;
          dateFrom = dateTo;
          dateTo = tmp;
        }

        const pageRaw = Number(req.query.page);
        const pageSizeRaw = Number(req.query.pageSize ?? req.query.limit);
        const page = Math.max(
          Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1,
          1,
        );
        const pageSize = Math.min(
          Math.max(
            Number.isFinite(pageSizeRaw) && pageSizeRaw > 0 ? Math.floor(pageSizeRaw) : 20,
            1,
          ),
          100,
        );

        const where: string[] = [];
        const bind: unknown[] = [];
        if (statusFilter !== "all") {
          where.push("o.status = ?");
          bind.push(statusFilter);
        }
        if (dateFrom) {
          where.push("o.created_at >= ?");
          bind.push(`${dateFrom} 00:00:00`);
        }
        if (dateTo) {
          where.push("o.created_at < DATE_ADD(?, INTERVAL 1 DAY)");
          bind.push(dateTo);
        }
        const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

        const countRow = await qOne<{ total: number }>(
          `SELECT COUNT(*) AS total
           FROM evaluation_objections o
           ${whereSql}`,
          bind,
        );
        const total = Number(countRow?.total ?? 0);
        const offset = (page - 1) * pageSize;
        // Inline LIMIT/OFFSET — mysql2 prepare() rejects bound LIMIT placeholders.
        const take = Math.floor(pageSize);
        const skip = Math.floor(offset);

        const rows = await q<AgentObjectionRow>(
          `${LIST_SELECT}
           ${whereSql}
           ORDER BY o.created_at DESC
           LIMIT ${take} OFFSET ${skip}`,
          bind,
        );

        res.json({
          page,
          pageSize,
          total,
          items: rows.map((r) => mapAgentObjection(r, false)),
        });
      } catch (e) {
        console.error("[agent-import/objections list]", e);
        res.status(500).json({ error: "خطا در دریافت اعتراض‌ها" });
      }
    },
  );

  app.get(
    "/api/agent-import/objections/:id",
    limiter,
    requireAgentApiKey,
    async (req: Request, res: Response) => {
      try {
        if (!(await resolveEvaluatorId(res))) return;

        const id = String(req.params.id);
        const row = await qOne<AgentObjectionRow>(`${LIST_SELECT} WHERE o.id = ?`, [id]);
        if (!row) {
          res.status(404).json({ error: "Not found" });
          return;
        }
        res.json(mapAgentObjection(row, true));
      } catch (e) {
        console.error("[agent-import/objections get]", e);
        res.status(500).json({ error: "خطا در دریافت اعتراض" });
      }
    },
  );

  app.patch(
    "/api/agent-import/objections/:id",
    limiter,
    requireAgentApiKey,
    async (req: Request, res: Response) => {
      try {
        const evaluatorId = await resolveEvaluatorId(res);
        if (!evaluatorId) return;

        const id = String(req.params.id);
        const status = String(req.body?.status ?? "").trim() as ObjectionStatus;
        const qc_notes = String(req.body?.qc_notes ?? "").trim();

        if (status !== "approved" && status !== "rejected") {
          res.status(400).json({ error: "وضعیت باید approved یا rejected باشد" });
          return;
        }
        if (!qc_notes) {
          res.status(400).json({ error: "qc_notes الزامی است" });
          return;
        }

        const body = req.body as Record<string, unknown>;
        const scoreKeys = ["tone", "empathy_assurance", "problem_solving", "clarity"] as const;
        const anyScoreSent = scoreKeys.some((k) => body[k] != null && body[k] !== "");

        if (status === "rejected" && anyScoreSent) {
          res.status(400).json({ error: "تغییر نمره فقط هنگام تأیید اعتراض مجاز است" });
          return;
        }

        let newScores: {
          tone: number;
          empathy_assurance: number;
          problem_solving: number;
          clarity: number;
          final_score: number;
        } | null = null;

        if (status === "approved" && anyScoreSent) {
          const missing = scoreKeys.filter((k) => body[k] == null || body[k] === "");
          if (missing.length) {
            res.status(400).json({
              error: "در صورت ارسال نمره، هر چهار نمره الزامی است",
            });
            return;
          }
          const tone = toNum(body.tone);
          const empathy_assurance = toNum(body.empathy_assurance);
          const problem_solving = toNum(body.problem_solving);
          const clarity = toNum(body.clarity);
          if (
            ![tone, empathy_assurance, problem_solving, clarity].every(scoreInRange)
          ) {
            res.status(400).json({ error: "نمرات باید عدد بین ۰ تا ۱۰ باشند" });
            return;
          }
          newScores = {
            tone,
            empathy_assurance,
            problem_solving,
            clarity,
            final_score: weightedFinal(tone, empathy_assurance, problem_solving, clarity),
          };
        }

        const conn = await pool.getConnection();
        try {
          await conn.beginTransaction();

          const [existingRows] = await conn.execute(
            "SELECT id, status, evaluation_id FROM evaluation_objections WHERE id = ? FOR UPDATE",
            [id],
          );
          const existing = (existingRows as Array<{
            id: string;
            status: ObjectionStatus;
            evaluation_id: string;
          }>)[0];

          if (!existing) {
            await conn.rollback();
            res.status(404).json({ error: "Not found" });
            return;
          }
          if (existing.status !== "pending") {
            await conn.rollback();
            res.status(409).json({ error: "این اعتراض قبلاً بررسی شده است" });
            return;
          }

          if (newScores) {
            const [beforeRows] = await conn.execute(
              `SELECT tone, empathy_assurance, problem_solving, clarity, final_score,
                      notes, internal_notes, tags, chat_id, chat_topic, contact_channel,
                      period_type, period_date
               FROM agent_evaluations WHERE id = ? FOR UPDATE`,
              [existing.evaluation_id],
            );
            const before = (beforeRows as Record<string, unknown>[])[0];
            if (!before) {
              await conn.rollback();
              res.status(404).json({ error: "ارزیابی مرتبط یافت نشد" });
              return;
            }

            await conn.execute(
              `UPDATE agent_evaluations
               SET tone = ?, empathy_assurance = ?, problem_solving = ?, clarity = ?, final_score = ?
               WHERE id = ?`,
              [
                newScores.tone,
                newScores.empathy_assurance,
                newScores.problem_solving,
                newScores.clarity,
                newScores.final_score,
                existing.evaluation_id,
              ],
            );

            const [afterRows] = await conn.execute(
              `SELECT tone, empathy_assurance, problem_solving, clarity, final_score,
                      notes, internal_notes, tags, chat_id, chat_topic, contact_channel,
                      period_type, period_date
               FROM agent_evaluations WHERE id = ?`,
              [existing.evaluation_id],
            );
            const after = (afterRows as Record<string, unknown>[])[0] ?? before;
            const changes = diffEvaluationChanges(before, after);
            if (changes.length > 0) {
              await conn.execute(
                `INSERT INTO evaluation_change_log (id, objection_id, evaluation_id, changed_by, event_type, changes)
                 VALUES (?, ?, ?, ?, 'edit', ?)`,
                [
                  crypto.randomUUID(),
                  id,
                  existing.evaluation_id,
                  evaluatorId,
                  JSON.stringify(changes),
                ],
              );
            }
          }

          const [updResult] = await conn.execute(
            `UPDATE evaluation_objections
             SET status = ?, qc_notes = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP(3)
             WHERE id = ? AND status = 'pending'`,
            [status, qc_notes, evaluatorId, id],
          );
          const affected = Number((updResult as { affectedRows?: number }).affectedRows ?? 0);
          if (affected !== 1) {
            await conn.rollback();
            res.status(409).json({ error: "این اعتراض قبلاً بررسی شده است" });
            return;
          }

          await conn.commit();
        } catch (e) {
          await conn.rollback();
          throw e;
        } finally {
          conn.release();
        }

        bustDashboardCaches();

        const row = await qOne<AgentObjectionRow>(`${LIST_SELECT} WHERE o.id = ?`, [id]);
        res.json(mapAgentObjection(row!, true));
      } catch (e) {
        console.error("[agent-import/objections patch]", e);
        res.status(500).json({ error: "خطا در بررسی اعتراض" });
      }
    },
  );
}

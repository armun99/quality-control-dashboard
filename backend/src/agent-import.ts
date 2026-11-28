/**
 * API-key routes for ایجنت هوشمند تراز.
 * POST /api/agent-import/evaluations — multipart field `file`.
 * Objections live in agent-objections.ts (same API key / prefix).
 */
import crypto from "node:crypto";

import type { Express, NextFunction, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import XLSX from "xlsx";

import { pool, q } from "./db.js";
import {
  assertEvaluatorEligibility,
  cellToAgentId,
  cellToMysqlPeriodDate,
  detectSheetLayout,
  mapNormNameToProfileId,
  normalizeContactChannel,
  persianDigitsToAscii,
  rowGet,
  rowGetCoalesce,
  tagsFromKeysRow,
  toNum,
  weightedFinal,
} from "./eval-import-helpers.js";
import { bustDashboardCaches } from "./memory-cache.js";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;
const BATCH_SIZE = 150;
const AGENT_KEY_HEADER = "x-agent-api-key";

type RowError = { row: number; reason: string };

type ParsedEvalRow = {
  sheetRow: number;
  agent_id: string;
  chat_id: string | null;
  chat_topic: string | null;
  contact_channel: string | null;
  period_type: "daily" | "weekly";
  period_date: string;
  tone: number;
  empathy_assurance: number;
  problem_solving: number;
  clarity: number;
  final_score: number;
  tags: string | null;
  notes: string | null;
  internal_notes: string | null;
};

function agentApiKeyConfigured(): string | null {
  const key = (process.env.AGENT_API_KEY ?? "").trim();
  return key.length >= 16 ? key : null;
}

export function agentEvaluatorIdConfigured(): string | null {
  const id = (process.env.AGENT_EVALUATOR_ID ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) {
    return null;
  }
  return id;
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    // Still run compare on equal-length buffers to reduce timing leak on length.
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function requireAgentApiKey(req: Request, res: Response, next: NextFunction): void {
  const expected = agentApiKeyConfigured();
  if (!expected) {
    res.status(503).json({
      error: "ورود ایجنت پیکربندی نشده است (AGENT_API_KEY)",
    });
    return;
  }

  const provided = String(req.header(AGENT_KEY_HEADER) ?? "").trim();
  if (!provided || !timingSafeEqualString(provided, expected)) {
    res.status(401).json({ error: "کلید API نامعتبر است" });
    return;
  }
  next();
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const name = (file.originalname || "").toLowerCase();
    const ok =
      name.endsWith(".csv") ||
      file.mimetype === "text/csv" ||
      file.mimetype === "application/csv" ||
      file.mimetype === "application/vnd.ms-excel" ||
      file.mimetype === "text/plain" ||
      file.mimetype === "application/octet-stream";
    if (!ok) {
      cb(new Error("فقط فایل CSV پذیرفته می‌شود"));
      return;
    }
    cb(null, true);
  },
});

/** XLSX + codepage can mangle the first header when a UTF-8 BOM is present. */
function stripUtf8Bom(buf: Buffer): Buffer {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3);
  }
  // UTF-16 LE BOM
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2);
  }
  return buf;
}

function parseCsvBuffer(buf: Buffer): unknown[][] {
  // raw:true keeps ISO dates like 2025-10-15 (raw:false can turn them into 10/15/25).
  const wb = XLSX.read(stripUtf8Bom(buf), { type: "buffer", raw: true, codepage: 65001 });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    raw: true,
  }) as unknown[][];
}

function scoreOk(n: number): boolean {
  return Number.isFinite(n) && n >= 0 && n <= 10;
}

async function parseAndValidateRows(
  matrix: unknown[][],
  byName: Map<string, string>,
): Promise<{ rows: ParsedEvalRow[]; errors: RowError[] }> {
  const layout = detectSheetLayout(matrix);
  if (layout.mode !== "keys") {
    throw Object.assign(new Error("CSV باید سطر اول هدر داشته باشد (period_date/date و agent_id/full_name)"), {
      status: 400,
    });
  }

  const col = layout.col;
  const rows: ParsedEvalRow[] = [];
  const errors: RowError[] = [];
  const dataRowCount = Math.max(0, matrix.length - 1);
  if (dataRowCount > MAX_ROWS) {
    throw Object.assign(
      new Error(`حداکثر ${MAX_ROWS} ردیف داده مجاز است (الان ${dataRowCount})`),
      { status: 400 },
    );
  }

  for (let i = 1; i < matrix.length; i++) {
    const sheetRow = i + 1; // 1-based including header for human messages
    const row = matrix[i];
    if (!Array.isArray(row)) {
      errors.push({ row: sheetRow, reason: "ردیف نامعتبر" });
      continue;
    }
    if (row.every((c) => c === "" || c === null || c === undefined)) {
      continue;
    }

    const periodDate = cellToMysqlPeriodDate(rowGetCoalesce(row, col, ["period_date", "date"]));
    const agentCell = rowGet(row, col, "agent_id") ?? rowGet(row, col, "full_name");
    const agentId = cellToAgentId(agentCell, byName);
    const tone = toNum(rowGet(row, col, "tone"));
    const empathy = toNum(rowGet(row, col, "empathy_assurance") ?? rowGet(row, col, "empathy"));
    const problem = toNum(rowGet(row, col, "problem_solving") ?? rowGet(row, col, "problem"));
    const clarity = toNum(rowGet(row, col, "clarity"));

    const chatRaw = rowGet(row, col, "chat_id");
    const chatId =
      chatRaw === "" || chatRaw === null || chatRaw === undefined
        ? null
        : String(persianDigitsToAscii(String(chatRaw)))
            .trim()
            .slice(0, 255) || null;

    const topicRaw = String(rowGet(row, col, "chat_topic") ?? "").trim();
    const chatTopic = topicRaw ? topicRaw.slice(0, 100) : null;

    const notesRaw = String(rowGet(row, col, "notes") ?? "").trim();
    const notes = notesRaw ? notesRaw.slice(0, 65000) : null;

    const intRaw = rowGet(row, col, "internal_notes");
    const intStr = String(intRaw ?? "").trim();
    const internalNotes = intStr ? intStr.slice(0, 65000) : null;

    const pt = String(rowGet(row, col, "period_type") ?? "")
      .trim()
      .toLowerCase();
    const periodType: "daily" | "weekly" = pt === "weekly" ? "weekly" : "daily";

    const tagList = tagsFromKeysRow(row, col);
    const tagsJson = tagList.length > 0 ? JSON.stringify(tagList) : null;

    let contactChannel: string | null = null;
    if (col.has("contact_channel")) {
      const rawCh = rowGet(row, col, "contact_channel");
      if (rawCh !== undefined && rawCh !== null && String(rawCh).trim() !== "") {
        contactChannel = normalizeContactChannel(rawCh);
        if (!contactChannel) {
          errors.push({
            row: sheetRow,
            reason: "کانال ارتباطی نامعتبر (باید چت، تیکت یا تماس باشد)",
          });
          continue;
        }
      }
    }

    if (!periodDate) {
      errors.push({ row: sheetRow, reason: "تاریخ نامعتبر (period_date/date)" });
      continue;
    }
    if (!agentId) {
      errors.push({ row: sheetRow, reason: "کارشناس پیدا نشد (agent_id/full_name)" });
      continue;
    }
    if (![tone, empathy, problem, clarity].every(scoreOk)) {
      errors.push({ row: sheetRow, reason: "نمرات باید عدد بین ۰ تا ۱۰ باشند" });
      continue;
    }

    rows.push({
      sheetRow,
      agent_id: agentId,
      chat_id: chatId,
      chat_topic: chatTopic,
      contact_channel: contactChannel,
      period_type: periodType,
      period_date: periodDate,
      tone,
      empathy_assurance: empathy,
      problem_solving: problem,
      clarity,
      final_score: weightedFinal(tone, empathy, problem, clarity),
      tags: tagsJson,
      notes,
      internal_notes: internalNotes,
    });
  }

  return { rows, errors };
}

async function existingChatIds(chatIds: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  if (chatIds.length === 0) return found;
  const uniq = [...new Set(chatIds)];
  const CHUNK = 400;
  for (let i = 0; i < uniq.length; i += CHUNK) {
    const chunk = uniq.slice(i, i + CHUNK);
    const placeholders = chunk.map(() => "?").join(",");
    const rows = await q<{ chat_id: string }>(
      `SELECT chat_id FROM agent_evaluations WHERE chat_id IN (${placeholders})`,
      chunk,
    );
    for (const r of rows) {
      if (r.chat_id) found.add(r.chat_id);
    }
  }
  return found;
}

async function insertBatch(
  evaluatorId: string,
  rows: ParsedEvalRow[],
): Promise<{ inserted: number; raceDuplicates: RowError[] }> {
  const raceDuplicates: RowError[] = [];
  let inserted = 0;

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const slice = rows.slice(i, i + BATCH_SIZE);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const r of slice) {
        const id = crypto.randomUUID();
        try {
          await conn.execute(
            `INSERT INTO agent_evaluations (
              id, agent_id, evaluator_id, chat_id, chat_topic, contact_channel, period_type, period_date,
              tone, empathy_assurance, problem_solving, clarity,
              final_score, tags, notes, internal_notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              id,
              r.agent_id,
              evaluatorId,
              r.chat_id,
              r.chat_topic,
              r.contact_channel,
              r.period_type,
              r.period_date,
              r.tone,
              r.empathy_assurance,
              r.problem_solving,
              r.clarity,
              r.final_score,
              r.tags,
              r.notes,
              r.internal_notes,
            ],
          );
          inserted += 1;
        } catch (e: unknown) {
          const err = e as { code?: string; errno?: number };
          // MySQL duplicate key
          if (err.code === "ER_DUP_ENTRY" || err.errno === 1062) {
            raceDuplicates.push({
              row: r.sheetRow,
              reason: "چت با این ایدی از قبل ثبت شده است",
            });
            continue;
          }
          throw e;
        }
      }
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  }

  return { inserted, raceDuplicates };
}

export function registerAgentImportRoutes(app: Express): void {
  const agentImportLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many import requests, please try again later." },
  });

  app.post(
    "/api/agent-import/evaluations",
    agentImportLimiter,
    requireAgentApiKey,
    (req, res, next) => {
      upload.single("file")(req, res, (err: unknown) => {
        if (err) {
          const msg = err instanceof Error ? err.message : "آپلود ناموفق";
          if (msg.includes("File too large") || (err as { code?: string }).code === "LIMIT_FILE_SIZE") {
            res.status(400).json({ error: "حجم فایل بیش از ۵ مگابایت است" });
            return;
          }
          res.status(400).json({ error: msg });
          return;
        }
        next();
      });
    },
    async (req, res) => {
      try {
        const evaluatorId = agentEvaluatorIdConfigured();
        if (!evaluatorId) {
          res.status(503).json({
            error: "ارزیاب ایجنت پیکربندی نشده است (AGENT_EVALUATOR_ID)",
          });
          return;
        }

        try {
          await assertEvaluatorEligibility(pool, evaluatorId);
        } catch (e) {
          res.status(503).json({
            error: e instanceof Error ? e.message : "ارزیاب ایجنت معتبر نیست",
          });
          return;
        }

        const file = req.file;
        if (!file?.buffer?.length) {
          res.status(400).json({ error: "فایل CSV الزامی است (فیلد file)" });
          return;
        }

        const dryRun =
          req.query.dry_run === "1" ||
          req.query.dry_run === "true" ||
          String(req.query.dry_run ?? "").toLowerCase() === "yes";

        let matrix: unknown[][];
        try {
          matrix = parseCsvBuffer(file.buffer);
        } catch {
          res.status(400).json({ error: "خواندن CSV ناموفق بود" });
          return;
        }

        if (matrix.length < 2) {
          res.status(400).json({ error: "CSV خالی است یا فقط هدر دارد" });
          return;
        }

        const byName = await mapNormNameToProfileId(pool);

        let parsed: { rows: ParsedEvalRow[]; errors: RowError[] };
        try {
          parsed = await parseAndValidateRows(matrix, byName);
        } catch (e) {
          const status = (e as { status?: number }).status ?? 500;
          res.status(status).json({
            error: e instanceof Error ? e.message : "خطا در پردازش CSV",
          });
          return;
        }

        const chatIds = parsed.rows
          .map((r) => r.chat_id)
          .filter((id): id is string => Boolean(id));
        const existing = await existingChatIds(chatIds);

        const toInsert: ParsedEvalRow[] = [];
        const skipErrors: RowError[] = [];
        for (const r of parsed.rows) {
          if (r.chat_id && existing.has(r.chat_id)) {
            skipErrors.push({
              row: r.sheetRow,
              reason: "چت با این ایدی از قبل ثبت شده است",
            });
            continue;
          }
          toInsert.push(r);
        }

        if (dryRun) {
          res.json({
            dry_run: true,
            imported: 0,
            would_import: toInsert.length,
            skipped_duplicates: skipErrors.length,
            failed: parsed.errors.length,
            errors: [...parsed.errors, ...skipErrors],
          });
          return;
        }

        const { inserted, raceDuplicates } = await insertBatch(evaluatorId, toInsert);
        if (inserted > 0) {
          bustDashboardCaches();
        }

        const allDup = [...skipErrors, ...raceDuplicates];
        res.json({
          dry_run: false,
          imported: inserted,
          skipped_duplicates: allDup.length,
          failed: parsed.errors.length,
          errors: [...parsed.errors, ...allDup],
        });
      } catch (e) {
        console.error("[agent-import]", e);
        res.status(500).json({ error: "خطا در واردسازی ارزیابی‌ها" });
      }
    },
  );
}

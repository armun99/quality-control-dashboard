/**
 * یک‌بار وارد کردن ردیف‌های اکسل به جدول agent_evaluations.
 *
 * فایل پیش‌فرض: `datakeys.xlsx` (یک پوشه بالاتر از backend). با `--file=` عوض کنید.
 *
 * دو حالت:
 * 1) **datakeys** — سطر اول هدر با نام ستون‌های DB مثل `period_date`, `agent_id`, `tone`, …
 * 2) **قدیمی** — همان ترتیب ستونی قبلی (بدون هدر تشخیص keys)
 *
 * `agent_id`: UUID یا `full_name` (اگر ستون `full_name` باشد به‌جای `agent_id`).
 * `date` یا `period_date` برای تاریخ؛ `chat id` و `chat_id` هر دو → `chat_id`.
 * `internal_notes` و `tags` (JSON، چندتایی با کاما، یا یک برچسب تکی) → همان ستون‌های DB.
 *
 * اجرا از پوشهٔ **backend** (با `.env` و اتصال به MySQL):
 *   npx tsx scripts/import-evaluations-from-xlsx.ts --dry-run
 *   npx tsx scripts/import-evaluations-from-xlsx.ts
 *
 * اگر ستون `evaluator_id` در اکسل پر است، می‌توانید `--evaluator` را نزنید؛ وگرنه `--evaluator=UUID` پیش‌فرض است.
 *   npm run import:datakeys
 */
import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import XLSX from "xlsx";

import { importPool as pool, logMysqlAccessDeniedHint } from "./import-db-pool.js";
import {
  COL,
  assertEvaluatorEligibility,
  cellToAgentId,
  cellToMysqlPeriodDate,
  detectSheetLayout,
  jalaliCellToMysqlDate,
  mapNormNameToProfileId,
  parseStrictUuidCell,
  persianDigitsToAscii,
  rowGet,
  rowGetCoalesce,
  tagsFromKeysRow,
  tagsFromRow,
  toNum,
  weightedFinal,
} from "./xlsx-agent-eval-helpers.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv: string[]): {
  file: string;
  evaluatorId: string;
  dryRun: boolean;
} {
  let file = path.resolve(__dirname, "../../datakeys.xlsx");
  let evaluatorId = "";
  let dryRun = false;
  for (const a of argv) {
    if (a === "--dry-run") dryRun = true;
    else if (a.startsWith("--file=")) file = path.resolve(a.slice("--file=".length));
    else if (a.startsWith("--evaluator=")) evaluatorId = a.slice("--evaluator=".length).trim();
  }
  return { file, evaluatorId, dryRun };
}

function maxColIndex(col: Map<string, number>): number {
  let m = -1;
  for (const v of col.values()) {
    if (v > m) m = v;
  }
  return m;
}

async function main() {
  const { file, evaluatorId, dryRun } = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(file)) {
    console.error("فایل پیدا نشد:", file);
    process.exit(1);
  }

  const wb = XLSX.readFile(file);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    raw: true,
  }) as unknown[][];

  if (matrix.length < 2) {
    console.error("اکسل خالی است.");
    process.exit(1);
  }

  const layout = detectSheetLayout(matrix);

  if (layout.mode === "legacy" && !evaluatorId) {
    console.error("در قالب قدیمی اکسل باید --evaluator=UUID بزنید.");
    process.exit(1);
  }

  const evaluatorsToCheck = new Set<string>();
  if (evaluatorId) evaluatorsToCheck.add(evaluatorId);
  if (layout.mode === "keys" && layout.col.has("evaluator_id")) {
    const col = layout.col;
    for (let i = 1; i < matrix.length; i++) {
      const row = matrix[i];
      if (!Array.isArray(row)) continue;
      if (row.every((c) => c === "" || c === null || c === undefined)) continue;
      const e = parseStrictUuidCell(rowGet(row, col, "evaluator_id"));
      if (e) evaluatorsToCheck.add(e);
    }
  }

  if (evaluatorsToCheck.size === 0) {
    console.error(
      "هیچ UUID ارزیاب برای اعتبارسنجی نیست.\n" +
        "  یا --evaluator=UUID بزنید، یا در اکسل ستون evaluator_id را حداقل برای بعضی ردیف‌ها پر کنید.",
    );
    process.exit(1);
  }

  try {
    for (const id of evaluatorsToCheck) {
      await assertEvaluatorEligibility(pool, id);
    }
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }

  const byName = await mapNormNameToProfileId(pool);

  if (layout.mode === "keys") {
    console.error("[import] حالت: هدر DB (سطر اول = نام ستون‌ها)");
  } else {
    console.error("[import] حالت: قالب قدیمی (ستون‌های ثابت)");
  }

  let inserted = 0;
  let wouldInsert = 0;
  let skipped = 0;
  const skipReasons: Record<string, number> = {};

  function bump(reason: string) {
    skipped += 1;
    skipReasons[reason] = (skipReasons[reason] ?? 0) + 1;
  }

  const batch: (string | number | null)[][] = [];
  const BATCH_SIZE = 150;

  async function flushBatch() {
    if (batch.length === 0) return;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const params of batch) {
        await conn.execute(
          `INSERT INTO agent_evaluations (
            id, agent_id, evaluator_id, chat_id, chat_topic, period_type, period_date,
            tone, empathy_assurance, problem_solving, clarity,
            final_score, tags, notes, internal_notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          params,
        );
      }
      await conn.commit();
      inserted += batch.length;
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
      batch.length = 0;
    }
  }

  const needLen = layout.mode === "keys" ? maxColIndex(layout.col) + 1 : COL.clarity + 1;

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) {
      bump("row_too_short");
      continue;
    }
    if (layout.mode === "keys" && row.every((c) => c === "" || c === null || c === undefined)) {
      continue;
    }
    if (row.length < needLen) {
      bump("row_too_short");
      continue;
    }

    let periodDate: string | null;
    let agentId: string | null;
    let tone: number;
    let empathy: number;
    let problem: number;
    let clarity: number;
    let chatId: string | null;
    let chatTopic: string | null;
    let notes: string | null;
    let tagsJson: string | null;
    let periodType: "daily" | "weekly" = "daily";
    let internalNotes: string | null = null;
    let rowEvaluatorId = evaluatorId;

    if (layout.mode === "keys") {
      const col = layout.col;
      periodDate = cellToMysqlPeriodDate(rowGetCoalesce(row, col, ["period_date", "date"]));
      const agentCell = rowGet(row, col, "agent_id") ?? rowGet(row, col, "full_name");
      agentId = cellToAgentId(agentCell, byName);
      tone = toNum(rowGet(row, col, "tone"));
      empathy = toNum(rowGet(row, col, "empathy_assurance") ?? rowGet(row, col, "empathy"));
      problem = toNum(rowGet(row, col, "problem_solving") ?? rowGet(row, col, "problem"));
      clarity = toNum(rowGet(row, col, "clarity"));

      const chatRaw = rowGet(row, col, "chat_id");
      chatId =
        chatRaw === "" || chatRaw === null || chatRaw === undefined
          ? null
          : String(persianDigitsToAscii(String(chatRaw)))
              .trim()
              .slice(0, 255) || null;

      const topicRaw = String(rowGet(row, col, "chat_topic") ?? "").trim();
      chatTopic = topicRaw ? topicRaw.slice(0, 100) : null;

      const notesRaw = String(rowGet(row, col, "notes") ?? "").trim();
      notes = notesRaw ? notesRaw.slice(0, 65000) : null;

      const intRaw = rowGet(row, col, "internal_notes");
      const intStr = String(intRaw ?? "").trim();
      internalNotes = intStr ? intStr.slice(0, 65000) : null;

      const pt = String(rowGet(row, col, "period_type") ?? "")
        .trim()
        .toLowerCase();
      if (pt === "weekly") periodType = "weekly";

      const tagList = tagsFromKeysRow(row, col);
      tagsJson = tagList.length > 0 ? JSON.stringify(tagList) : null;

      if (col.has("evaluator_id")) {
        const evRaw = rowGet(row, col, "evaluator_id");
        const parsedEv = parseStrictUuidCell(evRaw);
        const evStr = String(evRaw ?? "").trim();
        if (evStr && !parsedEv) {
          bump("bad_evaluator_id");
          continue;
        }
        rowEvaluatorId = parsedEv ?? evaluatorId;
      }
    } else {
      rowEvaluatorId = evaluatorId;
      periodDate = jalaliCellToMysqlDate(row[COL.date]);
      agentId = cellToAgentId(row[COL.agentName], byName);
      tone = toNum(row[COL.tone]);
      empathy = toNum(row[COL.empathy]);
      problem = toNum(row[COL.problem]);
      clarity = toNum(row[COL.clarity]);

      const chatRaw = row[COL.chatId];
      chatId =
        chatRaw === "" || chatRaw === null || chatRaw === undefined
          ? null
          : String(persianDigitsToAscii(String(chatRaw)))
              .trim()
              .slice(0, 255) || null;

      const topicRaw = String(row[COL.topic] ?? "").trim();
      chatTopic = topicRaw ? topicRaw.slice(0, 100) : null;

      const notesRaw = String(row[COL.notes] ?? "").trim();
      notes = notesRaw ? notesRaw.slice(0, 65000) : null;

      const tagList = tagsFromRow(row);
      tagsJson = tagList.length > 0 ? JSON.stringify(tagList) : null;
    }

    if (!periodDate) {
      bump("bad_date");
      continue;
    }
    if (!agentId) {
      bump("no_agent_id");
      continue;
    }
    if (!rowEvaluatorId || !parseStrictUuidCell(rowEvaluatorId)) {
      bump("missing_evaluator_id");
      continue;
    }
    if ([tone, empathy, problem, clarity].some((n) => !Number.isFinite(n) || n < 0 || n > 10)) {
      bump("bad_scores");
      continue;
    }

    const finalScore = weightedFinal(tone, empathy, problem, clarity);
    const id = crypto.randomUUID();

    const params: (string | number | null)[] = [
      id,
      agentId,
      rowEvaluatorId,
      chatId,
      chatTopic,
      periodType,
      periodDate,
      tone,
      empathy,
      problem,
      clarity,
      finalScore,
      tagsJson,
      notes,
      internalNotes,
    ];

    if (dryRun) {
      wouldInsert += 1;
      continue;
    }

    batch.push(params);

    if (batch.length >= BATCH_SIZE) await flushBatch();
  }

  await flushBatch();

  if (dryRun) {
    console.log(`[dry-run] ردیف معتبر (بدون درج): ${wouldInsert}`);
  } else {
    console.log(`درج شد: ${inserted}`);
  }
  console.log("رد شد:", skipped, skipReasons);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  logMysqlAccessDeniedHint(e);
  process.exit(1);
});

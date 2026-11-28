/**
 * Offline smoke test for CSV layout + row parsing helpers used by agent-import.
 * Run: npx tsx scripts/smoke-agent-import-csv.ts
 */
import XLSX from "xlsx";

import {
  cellToAgentId,
  cellToMysqlPeriodDate,
  detectSheetLayout,
  normalizeContactChannel,
  persianDigitsToAscii,
  rowGet,
  rowGetCoalesce,
  tagsFromKeysRow,
  toNum,
  weightedFinal,
} from "../src/eval-import-helpers.js";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const csvBody = `period_date,full_name,chat_id,contact_channel,tone,empathy,problem_solving,clarity,tags
2025-10-15,Ali Test,123456,چت,8,9,7,8,"a,b"
۱۴۰۳-۰۷-۰۱,Ali Test,۷۸۹,تیکت,۷,۸,۹,۸,
2025-10-16,Ali Test,999,sms,5,5,5,5,
bad-date,Ali Test,111,چت,5,5,5,5,
`;
// Real UTF-8 BOM bytes (Excel CSV UTF-8) — agent-import strips these before parse.
const withBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(csvBody, "utf8")]);

function stripUtf8Bom(buf: Buffer): Buffer {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3);
  }
  return buf;
}

const wb = XLSX.read(stripUtf8Bom(withBom), { type: "buffer", raw: true, codepage: 65001 });
const matrix = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]!], {
  header: 1,
  defval: "",
  raw: true,
}) as unknown[][];

const layout = detectSheetLayout(matrix);
assert(layout.mode === "keys", "expected keys layout");
const col = layout.col;

const byName = new Map([["Ali Test", "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"]]);

// Row 2 (index 1): gregorian
{
  const row = matrix[1]!;
  const d = cellToMysqlPeriodDate(rowGetCoalesce(row, col, ["period_date", "date"]));
  assert(d === "2025-10-15", `gregorian date got ${d}`);
  const agent = cellToAgentId(rowGet(row, col, "full_name"), byName);
  assert(agent?.startsWith("aaaaaaaa"), "agent resolve");
  assert(normalizeContactChannel(rowGet(row, col, "contact_channel")) === "چت", "channel چت");
  const tone = toNum(rowGet(row, col, "tone"));
  const empathy = toNum(rowGet(row, col, "empathy"));
  const problem = toNum(rowGet(row, col, "problem_solving"));
  const clarity = toNum(rowGet(row, col, "clarity"));
  assert(weightedFinal(tone, empathy, problem, clarity) === 8, "weighted score");
  const tags = tagsFromKeysRow(row, col);
  assert(tags.length === 2, `tags ${JSON.stringify(tags)}`);
}

// Row 3: Jalali + Persian digits chat id
{
  const row = matrix[2]!;
  const d = cellToMysqlPeriodDate(rowGetCoalesce(row, col, ["period_date", "date"]));
  assert(d === "2024-09-22", `jalali date got ${d}`);
  const chat = persianDigitsToAscii(String(rowGet(row, col, "chat_id"))).trim();
  assert(chat === "789", `persian chat id got ${chat}`);
  assert(normalizeContactChannel(rowGet(row, col, "contact_channel")) === "تیکت", "channel تیکت");
}

// Row 4: bad channel
{
  const row = matrix[3]!;
  assert(normalizeContactChannel(rowGet(row, col, "contact_channel")) === null, "bad channel");
}

// Row 5: bad date
{
  const row = matrix[4]!;
  assert(cellToMysqlPeriodDate(rowGetCoalesce(row, col, ["period_date", "date"])) === null, "bad date");
}

// Legacy headers rejected for keys mode
{
  const legacy = XLSX.utils.sheet_to_json<unknown[]>(
    XLSX.read(Buffer.from("a,b,c\n1,2,3\n", "utf8"), { type: "buffer" }).Sheets.Sheet1!,
    { header: 1, defval: "" },
  ) as unknown[][];
  assert(detectSheetLayout(legacy).mode === "legacy", "legacy detect");
}

console.log("smoke-agent-import-csv: OK");

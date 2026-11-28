import assert from "node:assert/strict";
import {
  buildBaselineChanges,
  diffEvaluationChanges,
  filterChangesForAgent,
  normalizeEvalValue,
} from "./evaluation-change-log.js";

const sample = {
  tone: 7,
  empathy_assurance: 8,
  problem_solving: 6,
  clarity: 7,
  final_score: 7.1,
  notes: "خوب",
  internal_notes: "داخلی",
  tags: ["تگ۱"],
  chat_id: "100",
  chat_topic: "واریز",
  contact_channel: "چت",
  period_type: "daily",
  period_date: "2026-09-01",
};

const baseline = buildBaselineChanges(sample);
assert.equal(baseline.length, 13);
assert.ok(baseline.every((c) => c.from === null));
assert.equal(baseline.find((c) => c.field === "tone")?.to, 7);

const after = { ...sample, tone: 9, notes: "بهتر", internal_notes: "مخفی" };
const diffs = diffEvaluationChanges(sample, after);
assert.equal(diffs.length, 3);
assert.deepEqual(
  diffs.find((c) => c.field === "tone"),
  { field: "tone", from: 7, to: 9 },
);

const forAgent = filterChangesForAgent(diffs);
assert.equal(forAgent.length, 2);
assert.ok(!forAgent.some((c) => c.field === "internal_notes"));

assert.deepEqual(diffEvaluationChanges(sample, sample), []);

assert.equal(
  normalizeEvalValue("period_date", new Date(2026, 8, 1)),
  "2026-09-01",
);
assert.equal(normalizeEvalValue("period_date", "2026-09-01T00:00:00.000Z"), "2026-09-01");
assert.equal(normalizeEvalValue("period_date", null), null);

console.log("evaluation-change-log.selftest: OK");

# Objection Evaluation Change History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Snapshot an evaluation when an objection is filed, log every later QC/manager edit as field diffs, and show a timeline dialog from objection cards for agent, QC, and manager (agents never see `internal_notes`).

**Architecture:** New MySQL table `evaluation_change_log` plus pure helpers in `backend/src/evaluation-change-log.ts`. `POST /api/objections` writes a `baseline` row; `PATCH /api/agent-evaluations/:id` diffs against the pre-update row and appends an `edit` on the most recent objection for that evaluation. `GET /api/objections/:id/history` returns the timeline. Frontend shared dialog component is wired into `/objections` and `/objections-review`.

**Tech Stack:** Express + MySQL2, local-dev mock in `local-dev-mock.ts`, React + TanStack Query + shadcn Dialog, Lucide `History` icon.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-09-21-objection-evaluation-history-design.md`
- Baseline `changed_by` is `null` (system snapshot).
- Attach edits to the **most recent** objection for that `evaluation_id`.
- Skip insert when edit `changes` array is empty.
- Agents: strip `internal_notes`; omit edit entries that become empty after strip.
- No Jest — verify pure helpers with `npx tsx` assert scripts; verify API/UI manually in local mock.
- Persian UI copy from the spec (button, dialog titles, field labels).

## File map

| File | Responsibility |
|------|----------------|
| `backend/migrations/018_evaluation_change_log.sql` | Create table |
| `backend/schema.sql` | Keep canonical schema in sync |
| `backend/src/evaluation-change-log.ts` | Tracked fields, snapshot/diff, filter for agents, types |
| `backend/src/evaluation-change-log.selftest.ts` | Runnable asserts for helpers |
| `backend/src/local-dev-mock.ts` | In-memory change log + `updateMockAgentEvaluation` |
| `backend/src/server.ts` | Baseline on POST objection; load-before + log on PATCH eval; GET history |
| `src/lib/evaluation-change-history.ts` | Types, field labels, formatters, fetch helper |
| `src/components/objection-change-history-dialog.tsx` | Timeline dialog + trigger button |
| `src/routes/_app/objections.tsx` | Wire button on list + detail |
| `src/routes/_app/objections-review.tsx` | Wire button on list + detail |

---

### Task 1: Pure helpers + selftest

**Files:**
- Create: `backend/src/evaluation-change-log.ts`
- Create: `backend/src/evaluation-change-log.selftest.ts`

**Interfaces:**
- Produces:
  - `TRACKED_EVAL_FIELDS` readonly string array
  - `EvalChangeField` union of those fields
  - `ChangeEntry = { field: EvalChangeField; from: unknown; to: unknown }`
  - `buildBaselineChanges(evalRow: Record<string, unknown>): ChangeEntry[]`
  - `diffEvaluationChanges(before: Record<string, unknown>, after: Record<string, unknown>): ChangeEntry[]`
  - `filterChangesForAgent(changes: ChangeEntry[]): ChangeEntry[]`
  - `normalizeEvalValue(field: EvalChangeField, value: unknown): unknown` (tags → sorted string[] or null; numbers as numbers; empty string notes → null)

- [ ] **Step 1: Write selftest (fails until module exists)**

Create `backend/src/evaluation-change-log.selftest.ts`:

```ts
import assert from "node:assert/strict";
import {
  buildBaselineChanges,
  diffEvaluationChanges,
  filterChangesForAgent,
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

console.log("evaluation-change-log.selftest: OK");
```

- [ ] **Step 2: Run selftest — expect FAIL (module missing)**

Run: `cd backend && npx tsx src/evaluation-change-log.selftest.ts`  
Expected: error resolving `./evaluation-change-log.js`

- [ ] **Step 3: Implement helpers**

Create `backend/src/evaluation-change-log.ts` with:

```ts
export const TRACKED_EVAL_FIELDS = [
  "tone",
  "empathy_assurance",
  "problem_solving",
  "clarity",
  "final_score",
  "notes",
  "internal_notes",
  "tags",
  "chat_id",
  "chat_topic",
  "contact_channel",
  "period_type",
  "period_date",
] as const;

export type EvalChangeField = (typeof TRACKED_EVAL_FIELDS)[number];

export type ChangeEntry = {
  field: EvalChangeField;
  from: unknown;
  to: unknown;
};

function normalizeTags(value: unknown): string[] | null {
  if (value == null) return null;
  let arr: unknown[] = [];
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      return null;
    }
  } else if (Array.isArray(value)) {
    arr = value;
  } else {
    return null;
  }
  const tags = arr.map(String).filter(Boolean).sort();
  return tags.length ? tags : null;
}

export function normalizeEvalValue(field: EvalChangeField, value: unknown): unknown {
  if (field === "tags") return normalizeTags(value);
  if (
    field === "tone" ||
    field === "empathy_assurance" ||
    field === "problem_solving" ||
    field === "clarity" ||
    field === "final_score"
  ) {
    if (value == null || value === "") return null;
    return Number(value);
  }
  if (field === "period_date" && value != null) return String(value).slice(0, 10);
  if (value == null) return null;
  const s = String(value).trim();
  return s.length ? s : null;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return Object.is(a, b);
}

export function buildBaselineChanges(evalRow: Record<string, unknown>): ChangeEntry[] {
  return TRACKED_EVAL_FIELDS.map((field) => ({
    field,
    from: null,
    to: normalizeEvalValue(field, evalRow[field]),
  }));
}

export function diffEvaluationChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): ChangeEntry[] {
  const out: ChangeEntry[] = [];
  for (const field of TRACKED_EVAL_FIELDS) {
    const from = normalizeEvalValue(field, before[field]);
    const to = normalizeEvalValue(field, after[field]);
    if (!valuesEqual(from, to)) out.push({ field, from, to });
  }
  return out;
}

export function filterChangesForAgent(changes: ChangeEntry[]): ChangeEntry[] {
  return changes.filter((c) => c.field !== "internal_notes");
}
```

- [ ] **Step 4: Run selftest — expect PASS**

Run: `cd backend && npx tsx src/evaluation-change-log.selftest.ts`  
Expected: `evaluation-change-log.selftest: OK`

- [ ] **Step 5: Commit**

```bash
git add backend/src/evaluation-change-log.ts backend/src/evaluation-change-log.selftest.ts
git commit -m "Add evaluation change-log helpers and selftest."
```

---

### Task 2: Migration + schema

**Files:**
- Create: `backend/migrations/018_evaluation_change_log.sql`
- Modify: `backend/schema.sql` (after `evaluation_objections` block)

**Interfaces:**
- Consumes: none
- Produces: table `evaluation_change_log` as in the spec

- [ ] **Step 1: Write migration SQL**

```sql
CREATE TABLE evaluation_change_log (
  id CHAR(36) NOT NULL PRIMARY KEY,
  objection_id CHAR(36) NOT NULL,
  evaluation_id CHAR(36) NOT NULL,
  changed_by CHAR(36) NULL,
  event_type ENUM('baseline', 'edit') NOT NULL,
  changes JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_ecl_objection_created (objection_id, created_at),
  KEY idx_ecl_evaluation (evaluation_id),
  CONSTRAINT fk_ecl_objection FOREIGN KEY (objection_id) REFERENCES evaluation_objections(id) ON DELETE CASCADE,
  CONSTRAINT fk_ecl_evaluation FOREIGN KEY (evaluation_id) REFERENCES agent_evaluations(id) ON DELETE CASCADE,
  CONSTRAINT fk_ecl_changed_by FOREIGN KEY (changed_by) REFERENCES profiles(id) ON DELETE SET NULL
);
```

- [ ] **Step 2: Append the same `CREATE TABLE` to `backend/schema.sql` after `evaluation_objections`**

- [ ] **Step 3: Commit**

```bash
git add backend/migrations/018_evaluation_change_log.sql backend/schema.sql
git commit -m "Add evaluation_change_log table migration."
```

---

### Task 3: Local mock history + evaluation update

**Files:**
- Modify: `backend/src/local-dev-mock.ts`

**Interfaces:**
- Consumes: `buildBaselineChanges`, `diffEvaluationChanges`, `ChangeEntry` from `./evaluation-change-log.js`
- Produces:
  - `MockChangeLogEntry = { id, objection_id, evaluation_id, changed_by, event_type, changes, created_at }`
  - `insertMockBaseline(objectionId, evaluationId, evalRow): void`
  - `insertMockEditIfChanged(objectionId, evaluationId, changedBy, before, after): void`
  - `fetchMockChangeLog(objectionId): MockChangeLogEntry[]` (ASC by created_at)
  - `findLatestMockObjectionIdForEval(evaluationId): string | null`
  - `updateMockAgentEvaluation(id, patch, actorId, isManager): "ok" | "not_found" | "forbidden"` — mutates cached evaluations and returns status; caller logs history

- [ ] **Step 1: Add in-memory store and helpers near other mock objection code**

```ts
import {
  buildBaselineChanges,
  diffEvaluationChanges,
  type ChangeEntry,
} from "./evaluation-change-log.js";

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
```

- [ ] **Step 2: Call `insertMockBaseline` at end of `createMockObjection` using the evaluation row from `getMockAgentEvaluations()`**

After pushing the objection:

```ts
const ev = getMockAgentEvaluations().find((e) => String(e.id) === evaluationId);
if (ev) insertMockBaseline(row.id, evaluationId, ev as Record<string, unknown>);
```

- [ ] **Step 3: Implement `updateMockAgentEvaluation`**

Mirror ownership rules from `deleteMockAgentEvaluation`: find eval by id; if missing → `not_found`; if not manager and `evaluator_id !== actorId` → `forbidden`; merge patchable fields into the cached row; return `{ status: "ok", before, after }` so the server can log.

Exact signature preferred:

```ts
export function updateMockAgentEvaluation(
  id: string,
  patch: Record<string, unknown>,
  actorId: string,
  isManager: boolean,
):
  | { status: "not_found" }
  | { status: "forbidden" }
  | { status: "ok"; before: Record<string, unknown>; after: Record<string, unknown> }
```

Apply only keys present in `patch` among tracked + ownership-safe fields (same set as MySQL PATCH). Recompute `final_score` when all four scores present.

- [ ] **Step 4: Commit**

```bash
git add backend/src/local-dev-mock.ts
git commit -m "Add mock evaluation change log and update helper."
```

---

### Task 4: Wire server — baseline, PATCH log, GET history, mock PATCH

**Files:**
- Modify: `backend/src/server.ts`

**Interfaces:**
- Consumes: helpers from Task 1 + mock helpers from Task 3
- Produces: `GET /api/objections/:id/history`

- [ ] **Step 1: Import helpers**

Import from `./evaluation-change-log.js` and extend mock imports:
`insertMockBaseline`, `insertMockEditIfChanged`, `fetchMockChangeLog`, `findLatestMockObjectionIdForEval`, `updateMockAgentEvaluation`.

- [ ] **Step 2: After successful MySQL `INSERT` in `POST /api/objections`**

Load full evaluation row, then:

```ts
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
```

Mock path already baselines inside `createMockObjection` (Task 3).

- [ ] **Step 3: Fix `PATCH /api/agent-evaluations/:id` for mock + history**

At the start of the handler (after auth), if `shouldUseLocalMock(req.auth.userId)`:

1. Resolve `isManager` via `rolesFor`.
2. Build `patch` object from `req.body` (same fields as MySQL path).
3. `const result = updateMockAgentEvaluation(id, patch, req.auth.userId, isManager)`.
4. Handle not_found / forbidden.
5. `const objectionId = findLatestMockObjectionIdForEval(id)`; if present, `insertMockEditIfChanged(objectionId, id, req.auth.userId, result.before, result.after)`.
6. `res.json({ ok: true }); return;`

For MySQL path, **before** building SET:

```ts
const before = await qOne<Record<string, unknown>>(
  `SELECT tone, empathy_assurance, problem_solving, clarity, final_score,
          notes, internal_notes, tags, chat_id, chat_topic, contact_channel,
          period_type, period_date, evaluator_id
   FROM agent_evaluations WHERE id = ?`,
  [id],
);
```

(Reuse this instead of the narrow `SELECT id, evaluator_id` — keep ownership checks.)

After successful `UPDATE`:

```ts
const after = await qOne<Record<string, unknown>>(/* same SELECT without evaluator_id */, [id]);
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
```

- [ ] **Step 4: Add `GET /api/objections/:id/history`**

```ts
app.get("/api/objections/:id/history", requireAuth, async (req, res) => {
  if (!req.auth) return;
  const id = String(req.params.id);
  const userRoles = await rolesFor(req.auth.userId);
  const isStaff = hasAny(userRoles, ["manager", "qc_expert"]);
  const isAgent = hasAny(userRoles, ["support_agent"]);

  // load objection; 404 if missing
  // if !isStaff: require agent_id === auth.userId (403 otherwise)
  // if mock: map fetchMockChangeLog + resolve changed_by_name from mock profiles
  // else SQL join profiles for changed_by_name
  // if !isStaff: map entries through filterChangesForAgent; drop edit entries with empty changes
  // res.json({ objection_id, evaluation_id, entries })
});
```

Entry shape:

```ts
{
  id: string;
  event_type: "baseline" | "edit";
  changed_by: string | null;
  changed_by_name: string | null;
  created_at: string;
  changes: ChangeEntry[];
}
```

Parse `changes` if MySQL returns a string.

- [ ] **Step 5: Manual smoke (local mock)**

1. Restart backend.
2. Login as support agent → create objection on an evaluation.
3. `GET /api/objections/{id}/history` → baseline only.
4. Login as QC who owns that eval → edit a score on conversations.
5. History → baseline + edit with that field.
6. As agent, confirm `internal_notes` absent.

- [ ] **Step 6: Commit**

```bash
git add backend/src/server.ts backend/src/local-dev-mock.ts
git commit -m "Wire evaluation change history into objection and eval APIs."
```

---

### Task 5: Frontend lib + history dialog

**Files:**
- Create: `src/lib/evaluation-change-history.ts`
- Create: `src/components/objection-change-history-dialog.tsx`

**Interfaces:**
- Consumes: `GET /api/objections/:id/history` via `apiGet`
- Produces:
  - Types `ObjectionHistoryResponse`, `HistoryEntry`, `HistoryChange`
  - `EVAL_HISTORY_FIELD_LABELS: Record<string, string>` (Persian labels from spec)
  - `formatHistoryValue(field, value): string`
  - Component `ObjectionChangeHistoryButton({ objectionId }: { objectionId: string })`

- [ ] **Step 1: Create `src/lib/evaluation-change-history.ts`**

Include labels map from the spec and:

```ts
export function formatHistoryValue(field: string, value: unknown): string {
  if (value == null || value === "") return "—";
  if (field === "tags" && Array.isArray(value)) {
    return value.length ? value.map(String).join("، ") : "—";
  }
  if (typeof value === "number") return String(value); // UI layer can wrap with toPersianDigits
  return String(value);
}
```

- [ ] **Step 2: Create dialog component**

`ObjectionChangeHistoryButton`:
- Button outline/ghost `size="sm"` with `History` icon + text `تاریخچه تغییرات`
- On click open Dialog; `useApiQuery` with key `["objection-history", objectionId]` enabled when open
- Title: `تاریخچه تغییرات ارزیابی`
- Loading / error / empty states via existing Data* patterns or simple text
- Timeline:
  - `baseline`: heading `وضعیت هنگام ثبت اعتراض` + list of field label → formatted `to`
  - `edit`: heading `ویرایش توسط {changed_by_name ?? "—"} · {formatJalaliDateTime(created_at)}` + each change `label: format(from) → format(to)`
- If only baseline (no edits): show baseline + muted line `هنوز تغییری پس از اعتراض ثبت نشده است`
- `dir="rtl"`

Use `toPersianDigits` for numeric display in the component.

- [ ] **Step 3: Commit**

```bash
git add src/lib/evaluation-change-history.ts src/components/objection-change-history-dialog.tsx
git commit -m "Add objection evaluation history dialog UI."
```

---

### Task 6: Wire buttons on objection pages

**Files:**
- Modify: `src/routes/_app/objections.tsx`
- Modify: `src/routes/_app/objections-review.tsx`

**Interfaces:**
- Consumes: `ObjectionChangeHistoryButton`

- [ ] **Step 1: Agent page**

In list action cell next to «جزئیات», render `<ObjectionChangeHistoryButton objectionId={o.id} />`.  
In `ObjectionDetailDialog` header/footer actions, render the same button with `objection.id`.

- [ ] **Step 2: Staff page**

Same in `objections-review.tsx` list actions and detail dialog.

- [ ] **Step 3: Manual UI check**

- Agent: open history after objection → baseline visible.  
- QC: edit eval → reopen history → diffs visible.  
- Agent: edit that only changed `internal_notes` → agent history should omit that edit entry.

- [ ] **Step 4: Commit**

```bash
git add src/routes/_app/objections.tsx src/routes/_app/objections-review.tsx
git commit -m "Show evaluation change history on objection cards."
```

---

## Spec coverage self-check

| Spec requirement | Task |
|------------------|------|
| Table `evaluation_change_log` | 2 |
| Baseline on objection create | 3 (mock), 4 (MySQL) |
| Edit diffs on PATCH eval | 3–4 |
| Most recent objection attach | 4 |
| Skip empty diffs | 1 + 4 |
| GET history + auth | 4 |
| Strip internal_notes for agents | 1 + 4 |
| UI button + dialog on both pages | 5–6 |
| Persian labels | 5 |
| Mock parity | 3–4 |
| Migration 018 | 2 |

## Placeholder scan

No TBD / “implement later” left. Mock PATCH gap is explicitly Task 3–4.

## Type consistency

- `ChangeEntry` / `event_type` shared backend → API JSON → frontend types.  
- `ObjectionChangeHistoryButton` only needs `objectionId: string`.

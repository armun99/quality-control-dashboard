# Objection evaluation change history

**Date:** 2026-09-21  
**Status:** Approved for planning (Approach 1)  
**Product:** QC Dashboard (تراز پنل)

## Problem

When a support agent submits an objection, QC (or manager) may edit the linked evaluation (scores, notes, tags, chat metadata). Today those edits overwrite the row with no audit trail, so nobody can see what the evaluation looked like at objection time or what changed afterward.

## Goals

- Snapshot the evaluation **when the objection is created**.
- Log every subsequent evaluation edit that affects that case.
- Show a **history timeline** from the objection card (button → dialog).
- Visible to **support agent + QC + manager**.
- **Hide `internal_notes`** from agents in the history API/UI; staff still see them.

## Non-goals

- Full system-wide audit of all evaluations (only objection-linked history).
- Auto-changing objection status when QC edits scores.
- Diffing QC approve/reject notes as evaluation history (that stays on the objection itself).

## Decisions

| Topic | Choice |
|-------|--------|
| Capture model | B — baseline at objection + edit events after |
| Visibility | A — agent, QC, manager |
| Internal notes | A — strip for agents |
| Storage | Approach 1 — `evaluation_change_log` with field-level diffs |

## Data model

### Table `evaluation_change_log`

| Column | Type | Notes |
|--------|------|-------|
| `id` | `CHAR(36)` PK | UUID |
| `objection_id` | `CHAR(36)` NOT NULL | FK → `evaluation_objections(id)` ON DELETE CASCADE |
| `evaluation_id` | `CHAR(36)` NOT NULL | FK → `agent_evaluations(id)` ON DELETE CASCADE |
| `changed_by` | `CHAR(36)` NULL | FK → `profiles(id)` ON DELETE SET NULL; null for baseline system snapshot |
| `event_type` | `ENUM('baseline','edit')` | |
| `changes` | `JSON` NOT NULL | Array of `{ "field": string, "from": any, "to": any }` |
| `created_at` | `DATETIME(3)` | Default CURRENT_TIMESTAMP(3) |

Indexes:

- `idx_ecl_objection_created (objection_id, created_at)`
- `idx_ecl_evaluation (evaluation_id)`

### Tracked fields

`tone`, `empathy_assurance`, `problem_solving`, `clarity`, `final_score`, `notes`, `internal_notes`, `tags`, `chat_id`, `chat_topic`, `contact_channel`, `period_type`, `period_date`

### `changes` JSON shapes

**Baseline** (`event_type = 'baseline'`): one entry per tracked field with `from: null` and `to: <value at objection time>`.

**Edit** (`event_type = 'edit'`): only fields that actually changed; skip no-op PATCHes (empty `changes` → do not insert a row).

## Write rules

1. **On `POST /api/objections` (success)**  
   After creating the objection, load the evaluation and insert one `baseline` row (`changed_by = null` or the agent id — prefer `null` to mean “system snapshot at objection”).

2. **On `PATCH /api/agent-evaluations/:id` (success)**  
   - Find the **most recent** objection for that `evaluation_id` (`ORDER BY created_at DESC LIMIT 1`).  
   - If none → do nothing (no history outside objections).  
   - Diff old row vs applied patch for tracked fields.  
   - If any diffs → insert `edit` with `changed_by = req.auth.userId`, linked to that objection.  
   - Works for both pending and already-resolved objections (edits after resolve still land on the latest objection card).

3. **Local mock**  
   Mirror the same behavior in `local-dev-mock.ts` so local QA works without MySQL history gaps.

## API

### `GET /api/objections/:id/history`

**Auth:**

- `manager` / `qc_expert`: any objection  
- `support_agent`: only if `objection.agent_id === auth.userId`

**Response:**

```json
{
  "objection_id": "...",
  "evaluation_id": "...",
  "entries": [
    {
      "id": "...",
      "event_type": "baseline",
      "changed_by": null,
      "changed_by_name": null,
      "created_at": "...",
      "changes": [{ "field": "tone", "from": null, "to": 7 }, ...]
    },
    {
      "id": "...",
      "event_type": "edit",
      "changed_by": "...",
      "changed_by_name": "نام QC",
      "created_at": "...",
      "changes": [{ "field": "tone", "from": 7, "to": 8 }, { "field": "notes", "from": "...", "to": "..." }]
    }
  ]
}
```

Order: `created_at ASC` (baseline first).

**Agent filtering:** remove any change object where `field === 'internal_notes'`. If an edit entry becomes empty after filtering, still return the entry with empty `changes` only if other staff-only fields were the sole changes — better: omit that entry for agents entirely when no remaining fields.

## UI

### Where

- Agent: `/objections` — list row actions + detail dialog  
- Staff: `/objections-review` — list row actions + detail dialog  

### Control

Button: **تاریخچه تغییرات** (History / `History` Lucide icon). Always available for existing objections.

### Dialog

- Title: تاریخچه تغییرات ارزیابی  
- Timeline:
  - Baseline: «وضعیت هنگام ثبت اعتراض» — show field values (labels in Persian)  
  - Edit: «ویرایش توسط {name} · {jalali datetime}» — each field as `قدیم → جدید`  
- Empty edits after baseline only: «هنوز تغییری پس از اعتراض ثبت نشده است»  
- Agents never see internal-notes lines  
- Tags: display as readable lists (join), not raw JSON

### Field labels (Persian)

| field | label |
|-------|--------|
| tone | لحن |
| empathy_assurance | همدلی و ایجاد اطمینان |
| problem_solving | تشخیص و حل مسئله |
| clarity | وضوح و شفافیت |
| final_score | امتیاز نهایی |
| notes | بازخورد |
| internal_notes | یادداشت داخلی |
| tags | تگ‌ها |
| chat_id | شناسه چت |
| chat_topic | موضوع چت |
| contact_channel | کانال |
| period_type | نوع دوره |
| period_date | تاریخ گفتگو |

## Edge cases

- Evaluation deleted → CASCADE removes log (objection also cascades from eval today).  
- Objection deleted → CASCADE removes log.  
- PATCH with no tracked-field change → no log row.  
- Second objection on same evaluation (after first resolved) → new baseline; later edits attach to the newer objection.  
- Historical objections keep their own baseline + edits that were attached to them (edits only go to *most recent* at write time, so older cards freeze after a newer objection exists — acceptable).

## Migration / deploy

- Add `backend/migrations/018_evaluation_change_log.sql`  
- Update `backend/schema.sql`  
- Redeploy backend; no frontend env changes  

## Success criteria

- Creating an objection creates a baseline snapshot.  
- Editing an evaluation after an objection shows diffs in history for agent and staff.  
- Agents cannot see internal_notes in history.  
- Button on objection cards opens the timeline dialog.

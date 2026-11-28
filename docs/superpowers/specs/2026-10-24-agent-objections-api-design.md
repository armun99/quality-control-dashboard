# Agent Objections API — Design

**Date:** 2026-10-24  
**Status:** Approved for implementation

## Goal

Let ایجنت هوشمند تراز list pending objections and approve/reject them (with optional score updates on approve) via the same API-key auth as CSV import — no browser login.

## Locked decisions

- Auth: existing `X-Agent-Api-Key` (`AGENT_API_KEY`)
- Reviewer / score editor: `AGENT_EVALUATOR_ID`
- Routes under `/api/agent-import/` (reuse CF WAF Skip)
- List: default `status=pending`; allow `approved` | `rejected` | `all`
- Approve: optional all-four scores → update evaluation + change log; reject: notes only
- `qc_notes` required on review

## Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/agent-import/objections` | Paginated list |
| GET | `/api/agent-import/objections/:id` | Detail |
| PATCH | `/api/agent-import/objections/:id` | Approve / reject |

### List query

- `status` — default `pending`; `approved` \| `rejected` \| `all`
- `page` (default 1), `pageSize` (default 20, max 100)
- `date_from` / `date_to` — `YYYY-MM-DD` on `o.created_at`

### PATCH body

```json
{
  "status": "approved" | "rejected",
  "qc_notes": "…",
  "tone": 7,
  "empathy_assurance": 8,
  "problem_solving": 7,
  "clarity": 8
}
```

Rules: pending only (else 409); scores only on approve and all-or-nothing; `final_score` via weighted formula; `reviewed_by = AGENT_EVALUATOR_ID`.

## Out of scope

- General evaluation edit API
- Manager discuss / agent satisfaction
- Mock-mode paths for local demo users

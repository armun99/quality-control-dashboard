# Agent API (automation / smart agent)

> Use these HTTP endpoints with the API key — do **not** use the website login UI for bulk import or objection review.

Authenticated with an API key (no browser login). Designed to work with a Cloudflare WAF Skip rule so Bot Fight Mode does not challenge the agent.

- **Base URL:** `https://your-domain.example` (replace with your deployment)
- **Identity:** imports and objection reviews are attributed to the configured agent evaluator (`AGENT_EVALUATOR_ID`) — server-side.
- **API key:** provided separately (secret — never commit it, print it in logs, or put it in CSV/JSON bodies). Send it only in the `X-Agent-Api-Key` header.

---

## Objections (list / answer)

### List pending (default) or filter

```
GET https://your-domain.example/api/agent-import/objections
```

| Item | Value |
|------|--------|
| Auth | Header `X-Agent-Api-Key` |
| User-Agent | e.g. `TarazSmartAgent/1.0` |
| Query `status` | Default `pending`. Also: `approved` \| `rejected` \| `all` |
| Query `page` | Default `1` |
| Query `pageSize` | Default `20`, max `100` |
| Query `date_from` / `date_to` | Optional `YYYY-MM-DD` on objection `created_at` |
| Rate limit | 60 requests / minute |

### Success (`200`)

```json
{
  "page": 1,
  "pageSize": 20,
  "total": 42,
  "items": [
    {
      "id": "uuid",
      "evaluation_id": "uuid",
      "status": "pending",
      "message": "متن اعتراض کارشناس",
      "created_at": "…",
      "agent_id": "uuid",
      "agent_name": "…",
      "period_date": "2025-10-20",
      "final_score": 6.2,
      "tone": 6,
      "empathy_assurance": 5,
      "problem_solving": 7,
      "clarity": 6,
      "chat_id": "…",
      "chat_topic": "…",
      "contact_channel": "چت",
      "qc_notes": null,
      "reviewed_at": null,
      "evaluator_name": "…"
    }
  ]
}
```

### Get one

```
GET https://your-domain.example/api/agent-import/objections/:id
```

Same fields as a list item, plus evaluation `notes`. `404` if missing.

### Approve or reject

```
PATCH https://your-domain.example/api/agent-import/objections/:id
Content-Type: application/json
```

```json
{
  "status": "approved",
  "qc_notes": "پاسخ فارسی به کارشناس…",
  "tone": 7,
  "empathy_assurance": 8,
  "problem_solving": 7,
  "clarity": 8
}
```

| Rule | Detail |
|------|--------|
| `status` | `approved` or `rejected` only |
| `qc_notes` | **Required** (non-empty) — answer shown to the support agent |
| Scores | Optional, **only on approve**. If any score is sent, **all four** are required (0–10). `final_score` is computed server-side |
| Reject + scores | **400** — do not send scores when rejecting |
| Already reviewed | **409** |
| Attribution | `reviewed_by` / change-log = `AGENT_EVALUATOR_ID` |

Approve with scores updates the linked evaluation and writes `evaluation_change_log`. This is **not** a general evaluation edit API — only via approve on a pending objection.

Example reject:

```bash
curl -sS -X PATCH \
  -H "X-Agent-Api-Key: $AGENT_API_KEY" \
  -H "User-Agent: TarazSmartAgent/1.0" \
  -H "Content-Type: application/json" \
  -d '{"status":"rejected","qc_notes":"نمرات صحیح است؛ توضیح در ضبط موجود است."}' \
  "https://your-domain.example/api/agent-import/objections/<id>"
```

---

## CSV evaluation import

```
POST https://your-domain.example/api/agent-import/evaluations
```

| Item | Value |
|------|--------|
| Auth | Header `X-Agent-Api-Key: <key provided separately>` |
| User-Agent | Send a normal UA, e.g. `TarazSmartAgent/1.0` |
| Body | `multipart/form-data`, field name **`file`** (CSV, max 5 MB, max 5000 data rows) |
| Dry-run | Query `?dry_run=1` — validate and report only, no inserts |
| Rate limit | 30 requests / minute (plus general `/api/` limit) |

### Success response (`200`)

```json
{
  "dry_run": false,
  "imported": 12,
  "skipped_duplicates": 2,
  "failed": 1,
  "errors": [
    { "row": 4, "reason": "چت با این ایدی از قبل ثبت شده است" },
    { "row": 7, "reason": "نمرات باید عدد بین ۰ تا ۱۰ باشند" }
  ]
}
```

Dry-run also includes `would_import` (rows that would be inserted).

### Error statuses

| Status | Meaning |
|--------|---------|
| 401 | Missing/wrong API key |
| 400 | Missing file, bad CSV, wrong headers, too many rows, file too large |
| 503 | `AGENT_API_KEY` / `AGENT_EVALUATOR_ID` not set, or evaluator not eligible |
| 500 | Unexpected server error |

## Server env

```env
AGENT_API_KEY=<64 hex chars>
AGENT_EVALUATOR_ID=<uuid of qc_expert or manager profile>
```

Generate a key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Create a normal QC/manager user in the panel first, then put that user's `profiles.id` in `AGENT_EVALUATOR_ID`. Every imported row uses that UUID as `evaluator_id`.

## CSV format

- UTF-8, comma-separated (Excel “CSV UTF-8” is fine).
- **Row 1 = headers** (DB-style names). Legacy fixed-column XLSX layout is **not** accepted here.
- Required headers: `period_date` **or** `date`, and `agent_id` **or** `full_name`.
- Scores: `tone`, `empathy_assurance` (or `empathy`), `problem_solving` (or `problem`), `clarity` — numbers 0–10.
- Dates: Gregorian `YYYY-MM-DD`, Jalali `1403-07-01` / `1403/07/01`, Persian digits OK.
- `agent_id`: UUID **or** agent display name matching `profiles.full_name`.
- `chat_id`: unique when set; existing IDs are **skipped** (other rows still import).
- `contact_channel` (optional): `چت` | `تیکت` | `تماس`.
- `period_type` (optional): `daily` (default) or `weekly`.
- `tags`: JSON array, comma-separated list, or single tag; or `tag_1`…`tag_3` for known tags.
- `notes`, `internal_notes`, `chat_topic` optional.

### Sample CSV

```csv
period_date,full_name,chat_id,chat_topic,contact_channel,tone,empathy_assurance,problem_solving,clarity,tags,notes
2025-10-15,علی احمدی,123456,برداشت,چت,8,9,7,8,"عدم همدلی یا دلجویی",نمونه یادداشت
۱۴۰۴-۰۷-۲۰,علی احمدی,۷۸۹۰۱۲,واریز,تیکت,۷,۸,۹,۸,,
2025-10-16,unknown agent,999,تست,چت,11,5,5,5,,
```

Row 3 fails validation (score > 10). Duplicate `chat_id` rows are reported under `skipped_duplicates`.

## Quick start (do this every import)

1. Build the CSV exactly per [CSV format](#csv-format).
2. **Dry-run first** and check the JSON response:

   ```bash
   curl -sS -X POST \
     -H "X-Agent-Api-Key: $AGENT_API_KEY" \
     -H "User-Agent: TarazSmartAgent/1.0" \
     -F "file=@./evaluations.csv;type=text/csv" \
     "https://your-domain.example/api/agent-import/evaluations?dry_run=1"
   ```

3. If `failed` / `errors` look wrong, fix the CSV rows and dry-run again.
4. Real import: same request **without** `?dry_run=1`.
5. Read `imported` / `skipped_duplicates` / `failed` and report them — do not assume success from HTTP 200 alone.
6. If the response is an HTML Cloudflare challenge page instead of JSON, stop and tell the panel admin (WAF rule missing) — do not retry as a browser login.

## Cloudflare WAF (deploy checklist)

Bot Fight Mode often blocks non-browser clients. Allow this path through when the API key header is present:

1. Cloudflare → **Security** → **WAF** → **Custom rules** → Create rule.
2. Expression (adjust if your CF expression language differs slightly):

   ```
   (http.request.uri.path contains "/api/agent-import/")
   and (len(http.request.headers["x-agent-api-key"][0]) > 0)
   ```

3. Action: **Skip** → enable skipping **Bot Fight Mode** / managed bot / Super Bot Fight as available for your plan.
4. Confirm the agent always sends `X-Agent-Api-Key` and a normal `User-Agent`.
5. From the agent host, run the dry-run `curl` above — response must be JSON, not an HTML challenge page.

## Notes

- Final score is computed server-side (20% tone + 30% empathy + 30% problem + 20% clarity).
- No JWT/cookie required for agent-import routes.
- Dashboard UI upload and per-user API keys are out of scope (env-managed key only).
- Objection approve-with-scores is the only way this API edits an evaluation; there is no general PATCH evaluations endpoint for the agent.

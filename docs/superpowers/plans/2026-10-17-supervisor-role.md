# Supervisor Role Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `supervisor` role (below manager) with manager-like access, while API-redacting all QC identity so supervisors cannot see which QC expert scored, reviewed, or edited evaluations.

**Architecture:** Extend MySQL `user_roles.role` ENUM with `supervisor`. Shared helpers `isManagerLike` / `canSeeQcIdentity` / `canManageRoles` drive authz. Objection/evaluation/history mappers redact QC fields for supervisors. Frontend treats supervisor like manager for nav and gates, with «کارشناس QC» fallback when names are null. Four Bitpin emails are migrated off `manager`.

**Tech Stack:** Express + MySQL2, React + TanStack Start, existing `*.selftest.ts` assert scripts (no Jest).

## Global Constraints

- Spec: `docs/superpowers/specs/2026-10-17-supervisor-role-design.md`
- Hierarchy: `manager` > `supervisor` > `qc_expert` > `support_agent`
- Supervisors: manager-like operational access; **no** role-admin (change/delete users roles stays manager-only)
- Redact on **server**; UI fallback «کارشناس QC» when name null
- Keep `manager_reviewer_name` visible; redact QC `evaluator_*` / `reviewer_*` / QC `changed_by*`
- Also null `evaluator_id` / QC `reviewed_by` / QC `changed_by` in API payloads for supervisors (frontend resolves names via `profileMap` + ids today)
- Migrate: `m.pourahmad@bitpin.co`, `m.hosseini@bitpin.co`, `m.hosseinzadeh@bitpin.co`, `m.jafari@bitpin.co`
- No Jest — pure helpers via `npx tsx` selftests; API/UI manual check

## File map

| File | Responsibility |
|------|----------------|
| `backend/migrations/020_supervisor_role.sql` | ENUM + data migration for 4 emails |
| `backend/schema.sql` | Canonical ENUM includes `supervisor` |
| `backend/src/roles.ts` | `AppRole`, `isManagerLike`, `canSeeQcIdentity`, `canManageRoles`, `primaryRole`, `MANAGER_LIKE_ROLES` |
| `backend/src/roles.selftest.ts` | Asserts for role helpers |
| `backend/src/qc-identity.ts` | Redact objection / history / evaluation fields for supervisors |
| `backend/src/qc-identity.selftest.ts` | Asserts for redaction |
| `backend/src/server.ts` | Wire helpers, authz, redaction on responses |
| `backend/src/local-dev.ts` | Allow `supervisor` in local accounts |
| `src/hooks/use-auth.tsx` | `AppRole` + `getPrimaryRole` |
| `src/lib/persian.ts` | `ROLE_LABELS.supervisor` |
| `src/lib/qc-identity.ts` | `QC_IDENTITY_FALLBACK = "کارشناس QC"` + small display helper |
| `src/components/app-sidebar.tsx` | `NAV_BY_ROLE.supervisor = MANAGER_NAV` |
| `src/routes/_app/objections-review.tsx` | `isManagerView` includes supervisor |
| `src/routes/_app/users.tsx` | Role dropdown includes supervisor; only managers change roles |
| `src/routes/_app/conversations.index.tsx` | Hide QC name column/filter mapping for supervisors |
| `src/routes/_app/agent-reports.tsx` | Hide QC name for supervisors |
| `src/components/objection-change-history-dialog.tsx` | Fallback label when `changed_by_name` null |

---

### Task 1: Role helpers + selftest

**Files:**
- Create: `backend/src/roles.ts`
- Create: `backend/src/roles.selftest.ts`

**Interfaces:**
- Produces:
  - `export type AppRole = "manager" | "supervisor" | "qc_expert" | "support_agent"`
  - `export const ALL_ROLES: AppRole[]`
  - `export const MANAGER_LIKE_ROLES: AppRole[] = ["manager", "supervisor"]`
  - `export function hasAny(userRoles: AppRole[], allowed: AppRole[]): boolean`
  - `export function isManagerLike(roles: AppRole[]): boolean`
  - `export function canSeeQcIdentity(roles: AppRole[]): boolean` — true iff `roles.includes("manager")`
  - `export function canManageRoles(roles: AppRole[]): boolean` — same as canSeeQcIdentity / manager only
  - `export function primaryRole(roles: AppRole[]): AppRole` — first match in hierarchy order

- [ ] **Step 1: Write selftest**

```ts
import assert from "node:assert/strict";
import {
  canManageRoles,
  canSeeQcIdentity,
  isManagerLike,
  primaryRole,
} from "./roles.js";

assert.equal(isManagerLike(["supervisor"]), true);
assert.equal(isManagerLike(["qc_expert"]), false);
assert.equal(canSeeQcIdentity(["supervisor"]), false);
assert.equal(canSeeQcIdentity(["manager"]), true);
assert.equal(canSeeQcIdentity(["manager", "supervisor"]), true);
assert.equal(canManageRoles(["supervisor"]), false);
assert.equal(primaryRole(["supervisor", "qc_expert"]), "supervisor");
assert.equal(primaryRole(["qc_expert", "support_agent"]), "qc_expert");
assert.equal(primaryRole(["support_agent"]), "support_agent");
console.log("roles.selftest: ok");
```

- [ ] **Step 2: Run selftest — expect FAIL (module missing)**

Run: `cd backend && npx tsx src/roles.selftest.ts`  
Expected: cannot find module `./roles.js`

- [ ] **Step 3: Implement `backend/src/roles.ts`**

```ts
export type AppRole = "manager" | "supervisor" | "qc_expert" | "support_agent";

export const ALL_ROLES: AppRole[] = ["manager", "supervisor", "qc_expert", "support_agent"];
export const MANAGER_LIKE_ROLES: AppRole[] = ["manager", "supervisor"];

export function hasAny(userRoles: AppRole[], allowed: AppRole[]): boolean {
  return allowed.some((r) => userRoles.includes(r));
}

export function isManagerLike(roles: AppRole[]): boolean {
  return hasAny(roles, MANAGER_LIKE_ROLES);
}

export function canSeeQcIdentity(roles: AppRole[]): boolean {
  return roles.includes("manager");
}

export function canManageRoles(roles: AppRole[]): boolean {
  return roles.includes("manager");
}

export function primaryRole(roles: AppRole[]): AppRole {
  if (roles.includes("manager")) return "manager";
  if (roles.includes("supervisor")) return "supervisor";
  if (roles.includes("qc_expert")) return "qc_expert";
  return "support_agent";
}
```

- [ ] **Step 4: Run selftest — expect PASS**

Run: `cd backend && npx tsx src/roles.selftest.ts`  
Expected: `roles.selftest: ok`

- [ ] **Step 5: Commit**

```bash
git add backend/src/roles.ts backend/src/roles.selftest.ts
git commit -m "feat: add supervisor role helper predicates"
```

---

### Task 2: QC identity redaction helpers + selftest

**Files:**
- Create: `backend/src/qc-identity.ts`
- Create: `backend/src/qc-identity.selftest.ts`

**Interfaces:**
- Consumes: `canSeeQcIdentity` from `./roles.js` (callers pass a boolean `seeQc` to keep helpers pure)
- Produces:
  - `export function redactObjectionForViewer<T extends Record<string, unknown>>(row: T, seeQc: boolean): T`
  - `export function redactHistoryEntryForViewer<T extends { changed_by: string | null; changed_by_name: string | null }>(entry: T, seeQc: boolean, actorIsQc: boolean): T`
  - `export function redactEvaluationForViewer<T extends { evaluator_id?: string | null; evaluator_name?: string | null }>(row: T, seeQc: boolean): T`

Behavior when `seeQc === false`:
- Objection: set `evaluator_name`, `reviewer_name`, `reviewed_by` to `null` (keep `manager_reviewer_name`, `manager_reviewed_by`, `agent_name`)
- History: if `actorIsQc`, set `changed_by` and `changed_by_name` to `null`
- Evaluation: set `evaluator_name` and `evaluator_id` to `null`

- [ ] **Step 1: Write selftest**

```ts
import assert from "node:assert/strict";
import {
  redactEvaluationForViewer,
  redactHistoryEntryForViewer,
  redactObjectionForViewer,
} from "./qc-identity.js";

const objection = {
  agent_name: "Agent",
  evaluator_name: "QC Person",
  reviewer_name: "QC Reviewer",
  reviewed_by: "qc-id",
  manager_reviewer_name: "Manager",
  manager_reviewed_by: "mgr-id",
};

const hidden = redactObjectionForViewer(objection, false);
assert.equal(hidden.evaluator_name, null);
assert.equal(hidden.reviewer_name, null);
assert.equal(hidden.reviewed_by, null);
assert.equal(hidden.manager_reviewer_name, "Manager");
assert.equal(hidden.agent_name, "Agent");

const shown = redactObjectionForViewer(objection, true);
assert.equal(shown.evaluator_name, "QC Person");

const hist = redactHistoryEntryForViewer(
  { changed_by: "qc-id", changed_by_name: "QC Person" },
  false,
  true,
);
assert.equal(hist.changed_by, null);
assert.equal(hist.changed_by_name, null);

const evalRow = redactEvaluationForViewer(
  { evaluator_id: "qc-id", evaluator_name: "QC Person", final_score: 6.6 },
  false,
);
assert.equal(evalRow.evaluator_id, null);
assert.equal(evalRow.evaluator_name, null);
assert.equal(evalRow.final_score, 6.6);

console.log("qc-identity.selftest: ok");
```

- [ ] **Step 2: Run — expect FAIL**

Run: `cd backend && npx tsx src/qc-identity.selftest.ts`

- [ ] **Step 3: Implement `backend/src/qc-identity.ts`** matching the asserts above

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add backend/src/qc-identity.ts backend/src/qc-identity.selftest.ts
git commit -m "feat: add QC identity redaction helpers for supervisors"
```

---

### Task 3: DB migration + schema

**Files:**
- Create: `backend/migrations/020_supervisor_role.sql`
- Modify: `backend/schema.sql` (`user_roles.role` ENUM)

- [ ] **Step 1: Write migration**

```sql
-- Migration 020: add supervisor role + migrate named supervisor accounts
ALTER TABLE user_roles
  MODIFY COLUMN role ENUM('manager','supervisor','qc_expert','support_agent') NOT NULL;

UPDATE user_roles ur
INNER JOIN users u ON u.id = ur.user_id
SET ur.role = 'supervisor'
WHERE ur.role = 'manager'
  AND u.email IN (
    'm.pourahmad@bitpin.co',
    'm.hosseini@bitpin.co',
    'm.hosseinzadeh@bitpin.co',
    'm.jafari@bitpin.co'
  );
```

- [ ] **Step 2: Update `backend/schema.sql` ENUM** to the same four values

- [ ] **Step 3: Apply on local/dev DB** (or note for production):

```bash
docker compose exec -T mysql mysql -uroot -p"$MYSQL_ROOT_PASSWORD" qc_dashboard < backend/migrations/020_supervisor_role.sql
```

- [ ] **Step 4: Commit**

```bash
git add backend/migrations/020_supervisor_role.sql backend/schema.sql
git commit -m "feat: add supervisor to user_roles enum and migrate accounts"
```

---

### Task 4: Wire backend server authz + redaction

**Files:**
- Modify: `backend/src/server.ts`
- Modify: `backend/src/local-dev.ts` (VALID_ROLES + AppRole)

**Interfaces:**
- Consumes: helpers from Tasks 1–2
- Replace local duplicate `AppRole` / `hasAny` with imports from `./roles.js` where practical (keep `rolesFor` in server)

- [ ] **Step 1: Import helpers** at top of `server.ts`:

```ts
import {
  type AppRole,
  ALL_ROLES,
  hasAny,
  isManagerLike,
  canSeeQcIdentity,
  canManageRoles,
  MANAGER_LIKE_ROLES,
} from "./roles.js";
import {
  redactEvaluationForViewer,
  redactHistoryEntryForViewer,
  redactObjectionForViewer,
} from "./qc-identity.js";
```

Remove the local `type AppRole` and local `hasAny` if they conflict.

- [ ] **Step 2: Staff / manager-like checks**

Replace patterns:

| Old | New |
|-----|-----|
| `hasAny(userRoles, ["manager", "qc_expert"])` for operational staff | `hasAny(userRoles, ["manager", "supervisor", "qc_expert"])` |
| `requireRoles("manager")` for presence, users-directory, objection manager discuss | `requireRoles("manager", "supervisor")` |
| `requireRoles("manager")` for patch role / delete user / patch active | **keep** `requireRoles("manager")` only |
| `validRoles` / role PATCH body | `ALL_ROLES` |
| SQL `FIELD(ur.role, 'manager', 'qc_expert', 'support_agent')` | add `'supervisor'` after `'manager'` |

- [ ] **Step 3: Objection list/detail responses**

Where code currently does `isStaff ? mapObjectionRow(row) : mapObjectionRowForAgent(row)`, change to:

```ts
const seeQc = canSeeQcIdentity(userRoles);
const mapped = isStaff ? mapObjectionRow(row) : mapObjectionRowForAgent(row);
const payload = isStaff ? redactObjectionForViewer(mapped, seeQc) : mapped;
```

(`mapObjectionRowForAgent` already strips QC+manager names for agents — leave that path alone.)

Apply on: list, get-by-id, QC review PATCH response, manager discuss PATCH response.

- [ ] **Step 4: History endpoint**

After building entries, if `!canSeeQcIdentity(userRoles)`:

```ts
// Load role for each changed_by once
const actorIds = [...new Set(entries.map((e) => e.changed_by).filter(Boolean))] as string[];
const qcActors = new Set<string>();
if (actorIds.length) {
  const roleRows = await q<{ user_id: string; role: AppRole }>(
    `SELECT user_id, role FROM user_roles WHERE user_id IN (${actorIds.map(() => "?").join(",")}) AND role = 'qc_expert'`,
    actorIds,
  );
  for (const r of roleRows) qcActors.add(r.user_id);
}
entries = entries.map((e) =>
  redactHistoryEntryForViewer(e, false, e.changed_by != null && qcActors.has(e.changed_by)),
);
```

(Mock path: treat local-dev `qc_expert` account ids the same way.)

- [ ] **Step 5: Evaluation list/detail payloads**

Anywhere evaluations are returned to the client with `evaluator_id` / names, run `redactEvaluationForViewer(row, canSeeQcIdentity(userRoles))` for supervisor viewers. Minimum: `GET` agent-evaluations list/detail handlers used by `/conversations` and `/agent-reports`.

- [ ] **Step 6: Manual API smoke** (local mock or Docker)

1. Login as manager → objections detail includes `evaluator_name`
2. Temporarily set a user to `supervisor` → same endpoint has `evaluator_name: null`, `reviewer_name: null`, history QC authors null; `manager_reviewer_name` still present after manager action

- [ ] **Step 7: Commit**

```bash
git add backend/src/server.ts backend/src/local-dev.ts
git commit -m "feat: grant supervisors manager-like API access with QC redaction"
```

---

### Task 5: Frontend role plumbing

**Files:**
- Modify: `src/hooks/use-auth.tsx`
- Modify: `src/lib/persian.ts`
- Create: `src/lib/qc-identity.ts`
- Modify: `src/components/app-sidebar.tsx`
- Modify: `src/routes/_app/objections-review.tsx`
- Modify: `src/routes/_app/users.tsx`
- Modify: `src/components/objection-change-history-dialog.tsx`
- Modify: `src/routes/_app/conversations.index.tsx`
- Modify: `src/routes/_app/agent-reports.tsx`
- Modify other `useRequireRole(["manager", ...])` call sites that supervisors must enter: `leaderboard`, `conversations`, `Evaluations`, `settings`, `agent-reports`, `objections-review` — add `"supervisor"` next to `"manager"`

- [ ] **Step 1: Auth + labels**

`use-auth.tsx`:

```ts
export type AppRole = "manager" | "supervisor" | "qc_expert" | "support_agent";

export function getPrimaryRole(roles: AppRole[]): AppRole {
  if (roles.includes("manager")) return "manager";
  if (roles.includes("supervisor")) return "supervisor";
  if (roles.includes("qc_expert")) return "qc_expert";
  return "support_agent";
}

export function isManagerLike(roles: AppRole[]): boolean {
  return roles.includes("manager") || roles.includes("supervisor");
}

export function canSeeQcIdentity(roles: AppRole[]): boolean {
  return roles.includes("manager");
}
```

`persian.ts`:

```ts
export const ROLE_LABELS = {
  manager: "مدیر",
  supervisor: "سرپرست",
  qc_expert: "کارشناس کنترل کیفیت",
  support_agent: "کارشناس پشتیبانی",
} as const;
```

`src/lib/qc-identity.ts`:

```ts
export const QC_IDENTITY_FALLBACK = "کارشناس QC";

export function displayQcName(name: string | null | undefined): string {
  const t = name?.trim();
  return t ? t : QC_IDENTITY_FALLBACK;
}
```

- [ ] **Step 2: Sidebar**

```ts
const NAV_BY_ROLE: Record<AppRole, NavItem[]> = {
  manager: MANAGER_NAV,
  supervisor: MANAGER_NAV,
  qc_expert: QC_EXPERT_NAV,
  support_agent: SUPPORT_AGENT_NAV,
};
```

- [ ] **Step 3: Objections review manager view**

```ts
const isManagerView = primaryRole === "manager" || primaryRole === "supervisor";
```

Keep `canRespond = primaryRole === "qc_expert"` unchanged.

- [ ] **Step 4: Users page**

- Role options: `["manager", "supervisor", "qc_expert", "support_agent"]`
- Gate the page + role-change controls with `roles.includes("manager")` (supervisors may open users if nav includes it — if they open it, **hide** role dropdowns / delete unless manager). Spec: supervisors keep manager-like access including users directory view; only mutations stay manager-only. Match API: GET directory allowed for supervisor; PATCH role/delete/active manager-only.

- [ ] **Step 5: Display fallbacks**

- `objection-change-history-dialog.tsx`: `entry.changed_by_name ?? QC_IDENTITY_FALLBACK` when name missing (or keep "—" for baseline `changed_by === null` only — use fallback when event is `edit` and name null)
- `conversations.index.tsx` / `agent-reports.tsx`: if `!canSeeQcIdentity(roles)` show `QC_IDENTITY_FALLBACK` instead of `profileMap.get(evaluator_id)`; hide QC filter dropdown that lists QC people by name

- [ ] **Step 6: Expand `useRequireRole([...])` arrays** to include `"supervisor"` wherever `"manager"` is listed for operational pages

- [ ] **Step 7: Manual UI check**

1. Supervisor: same sidebar as manager; objections manager actions work; no QC names in objections, history, conversations, agent-reports
2. Manager: still sees QC names
3. Supervisor cannot successfully PATCH `/api/users/:id/role` (403)

- [ ] **Step 8: Commit**

```bash
git add src/hooks/use-auth.tsx src/lib/persian.ts src/lib/qc-identity.ts \
  src/components/app-sidebar.tsx src/routes/_app/objections-review.tsx \
  src/routes/_app/users.tsx src/components/objection-change-history-dialog.tsx \
  src/routes/_app/conversations.index.tsx src/routes/_app/agent-reports.tsx \
  src/routes/_app/leaderboard.tsx src/routes/_app/settings.tsx \
  src/routes/_app/Evaluations.tsx src/routes/_app/conversations.index.tsx
git commit -m "feat: wire supervisor role in UI with QC name fallback"
```

---

### Task 6: Production apply + verify

**Files:** none (ops)

- [ ] **Step 1: Deploy backend+frontend** on new server (`git pull`, `bash scripts/deploy.sh`)

- [ ] **Step 2: Run migration 020** against production MySQL

- [ ] **Step 3: Verify emails**

```sql
SELECT u.email, ur.role
FROM users u
JOIN user_roles ur ON ur.user_id = u.id
WHERE u.email IN (
  'm.pourahmad@bitpin.co',
  'm.hosseini@bitpin.co',
  'm.hosseinzadeh@bitpin.co',
  'm.jafari@bitpin.co'
);
```

Expected: all `supervisor`.

- [ ] **Step 4: Acceptance from spec**

1. Four emails are `supervisor`
2. Supervisor can use manager dashboards + objection manager actions
3. No QC identity in API/UI for supervisor
4. Manager still sees QC identity
5. Only managers can change roles

- [ ] **Step 5: Commit any leftover fixes** if needed after verify

---

## Spec coverage check

| Spec requirement | Task |
|------------------|------|
| Add `supervisor` ENUM | Task 3 |
| Hierarchy / primary role | Tasks 1, 5 |
| Manager-like access | Tasks 4, 5 |
| QC identity redaction (API) | Tasks 2, 4 |
| Keep manager names | Task 2 asserts |
| Manager-only role admin | Tasks 4, 5 |
| Migrate 4 emails | Task 3 |
| UI fallback «کارشناس QC» | Task 5 |
| Acceptance checks | Task 6 |

## Placeholder / consistency review

- No TBD left
- Helper names stable: `canSeeQcIdentity`, `redactObjectionForViewer`, `redactHistoryEntryForViewer`, `redactEvaluationForViewer`
- `AppRole` identical on backend and frontend

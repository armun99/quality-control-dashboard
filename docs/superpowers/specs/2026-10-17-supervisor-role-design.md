# Supervisor role (below manager, QC identity hidden)

**Date:** 2026-10-17  
**Status:** Approved for planning (Approach 1)  
**Product:** QC Dashboard (تراز پنل)

## Problem

Some accounts that should act as **supervisors** currently have the **manager** role. Real managers do not want supervisors to see **which QC experts** scored, reviewed, or edited evaluations (especially on objections and change history). Supervisors still need nearly the same operational access as managers.

## Goals

- Add a new role: `supervisor`, ranked **below** `manager` and **above** `qc_expert`.
- Supervisors keep **manager-like** app access (dashboards, objections manager actions, reports, etc.).
- Supervisors must **not** see QC identity: names or user ids that reveal which QC did what.
- Migrate these accounts from `manager` → `supervisor`:
  - `m.pourahmad@bitpin.co`
  - `m.hosseini@bitpin.co`
  - `m.hosseinzadeh@bitpin.co`
  - `m.jafari@bitpin.co`
- Managers continue to see full QC identity.

## Non-goals

- Hiding QC staff from the Users directory / online presence (chosen scope B, not C).
- Removing supervisor access to manager objection actions (they keep actions; only identity is redacted).
- A separate permission-flag system on top of manager (rejected Approach 3).
- Client-only hiding without API redaction (rejected Approach 2).

## Decisions

| Topic | Choice |
|-------|--------|
| Role model | New `supervisor` role (Approach 1) |
| Access breadth | A — almost like manager |
| QC privacy | B — hide names **and** who-did-what for QC activity |
| Objection actions | A — same manager actions, QC identity hidden |
| Manager names on manager actions | Remain visible to supervisors |
| Who can assign roles | Managers only (not supervisors) |

## Role hierarchy

Highest → lowest:

1. `manager`
2. `supervisor`
3. `qc_expert`
4. `support_agent`

Primary role selection / `ORDER BY FIELD(...)` must include `supervisor` in this order.

### Access helpers (conceptual)

- `isManagerLike(roles)` → has `manager` **or** `supervisor`
- `canSeeQcIdentity(roles)` → has `manager` (if user also has manager, they see QC identity even if they somehow also have supervisor)
- `canManageRoles(roles)` → has `manager` only

Most former “manager staff” checks that grant operational access become `isManagerLike`.  
Admin operations (change user role, delete users, protect last manager, etc.) stay **manager-only**.

## What to redact for supervisors

When `canSeeQcIdentity` is false, API responses must not expose:

| Surface | Fields / behavior |
|---------|-------------------|
| Evaluations | `evaluator_name`; avoid leaking `evaluator_id` in list/detail payloads used by UI if that enables mapping |
| Objections | `reviewer_name` (QC reviewer); keep `manager_reviewer_name` |
| Change history | For events whose actor is a QC expert: null out `changed_by_name` and `changed_by` (or replace name with neutral label only in UI when null) |
| Any related list/detail | Same rule: action/result visible, QC actor identity not |

UI fallback when name is null: **«کارشناس QC»**.

Support agent names, scores, tags, notes content, statuses, and dates stay visible.

## Data model

### `user_roles.role` ENUM

Extend:

```sql
ENUM('manager', 'supervisor', 'qc_expert', 'support_agent')
```

Apply via a numbered migration under `backend/migrations/`, and update `backend/schema.sql` for fresh installs.

### Account migration (one-time)

```sql
UPDATE user_roles ur
JOIN users u ON u.id = ur.user_id
SET ur.role = 'supervisor'
WHERE u.email IN (
  'm.pourahmad@bitpin.co',
  'm.hosseini@bitpin.co',
  'm.hosseinzadeh@bitpin.co',
  'm.jafari@bitpin.co'
)
AND ur.role = 'manager';
```

## Backend

- Extend `AppRole` everywhere (`server.ts`, `local-dev.ts`, mocks, validation lists).
- Central redaction helpers applied on objection/evaluation/history JSON builders before `res.json`.
- `requireRoles("manager", ...)` call sites audited:
  - Operational manager access → include `supervisor`
  - Role/admin-only → keep `manager` only
- Presence / users-directory: supervisors may keep access (manager-like); do **not** strip QC users from directory in this pass.

## Frontend

- Add `supervisor` to `AppRole`, role labels, sidebar `NAV_BY_ROLE` (same nav items as manager).
- `useRequireRole` / route gates: treat supervisor like manager where managers are allowed for operational pages.
- Users page role dropdown: managers can assign `supervisor`; supervisors should not change roles.
- Display null QC names as «کارشناس QC».

## Security note

Redaction must happen on the **server**. Frontend masking alone is insufficient.

## Acceptance checks

1. Four listed emails have role `supervisor`, not `manager`.
2. Supervisor can open manager dashboards and perform objection manager actions.
3. Supervisor API/UI shows no QC evaluator/reviewer/change-log actor identity (neutral label instead).
4. Manager account still sees real QC names and history authors.
5. Only managers can change user roles (including assigning `supervisor`).

## Out of scope follow-ups

- Optionally hide QC accounts from Users / presence for supervisors (scope C).
- Per-user overrides beyond role.

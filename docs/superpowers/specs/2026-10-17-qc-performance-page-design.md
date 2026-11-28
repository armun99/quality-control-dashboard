# QC performance page (manager)

**Date:** 2026-10-17  
**Status:** Approved / implemented  

## Summary

New manager-only page **ارزیابی عملکرد QC** (`/qc-performance`) with the same date-range bar as the dashboard.

Per QC expert row:

- evaluations count (by `evaluator_id`, filtered by evaluation `created_at`)
- objections count (objections on that QC’s evaluations, filtered by objection `created_at`)
- approved / rejected objection counts

Supervisors do not see this nav item or API (`requireRoles("manager")`).

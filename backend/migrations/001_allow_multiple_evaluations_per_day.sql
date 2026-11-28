-- Migration: allow multiple evaluations per agent per day
-- Run once on the live database:
--   docker exec -i qc-dashboard-mysql-1 mysql -u arman -p qc_dashboard < backend/migrations/001_allow_multiple_evaluations_per_day.sql

ALTER TABLE agent_evaluations
  DROP INDEX uq_agent_period,
  ADD INDEX idx_ae_period (agent_id, period_type, period_date);

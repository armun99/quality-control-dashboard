-- اگر migration 015 قبلی روی agent_evaluations هم اجرا شده بود
ALTER TABLE agent_evaluations
  DROP COLUMN agent_satisfaction,
  DROP COLUMN agent_satisfaction_at;

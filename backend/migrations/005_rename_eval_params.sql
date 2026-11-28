-- Migration 005: rename evaluation parameter columns
-- Old: professionalism, accuracy, empathy, resolution, response_speed
-- New: tone, empathy_assurance, problem_solving, clarity

ALTER TABLE agent_evaluations
  CHANGE COLUMN professionalism tone          TINYINT NOT NULL DEFAULT 8,
  CHANGE COLUMN accuracy        clarity       TINYINT NOT NULL DEFAULT 8,
  CHANGE COLUMN empathy         empathy_assurance TINYINT NOT NULL DEFAULT 8,
  CHANGE COLUMN resolution      problem_solving   TINYINT NOT NULL DEFAULT 8,
  DROP COLUMN   response_speed;

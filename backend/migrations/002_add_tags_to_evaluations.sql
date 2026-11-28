-- Migration 002: add tags column to agent_evaluations
ALTER TABLE agent_evaluations
  ADD COLUMN tags JSON NULL AFTER final_score;

-- Migration 003: add chat_id column to agent_evaluations
ALTER TABLE agent_evaluations
  ADD COLUMN chat_id VARCHAR(255) NULL AFTER evaluator_id;

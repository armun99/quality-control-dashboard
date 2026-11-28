-- Migration 004: add chat_topic column to agent_evaluations
ALTER TABLE agent_evaluations
  ADD COLUMN chat_topic VARCHAR(100) NULL AFTER chat_id;

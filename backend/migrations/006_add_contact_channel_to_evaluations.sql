-- Migration 006: communication channel per evaluation (chat / ticket / call)
ALTER TABLE agent_evaluations
  ADD COLUMN contact_channel VARCHAR(20) NULL AFTER chat_topic;

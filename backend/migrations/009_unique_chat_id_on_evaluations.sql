-- Migration 009: one evaluation per chat_id (NULL chat_id still allowed multiple times)
ALTER TABLE agent_evaluations
  ADD UNIQUE KEY uq_ae_chat_id (chat_id);

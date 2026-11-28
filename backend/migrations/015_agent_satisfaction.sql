ALTER TABLE evaluation_objections
  ADD COLUMN agent_satisfaction ENUM('satisfied', 'dissatisfied') NULL AFTER qc_notes,
  ADD COLUMN agent_satisfaction_at DATETIME(3) NULL AFTER agent_satisfaction;

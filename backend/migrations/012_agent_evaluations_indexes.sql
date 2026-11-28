-- Speed up dashboard filters and rollups
CREATE INDEX idx_agent_evaluations_period_date ON agent_evaluations (period_date);
CREATE INDEX idx_agent_evaluations_agent_id ON agent_evaluations (agent_id);
CREATE INDEX idx_agent_evaluations_evaluator_id ON agent_evaluations (evaluator_id);
CREATE INDEX idx_agent_evaluations_period_agent ON agent_evaluations (period_date, agent_id);

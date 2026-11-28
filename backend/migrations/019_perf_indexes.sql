-- Speed list filters used by evaluations / objections pages
CREATE INDEX idx_agent_evaluations_created_at ON agent_evaluations (created_at);
CREATE INDEX idx_agent_evaluations_agent_created ON agent_evaluations (agent_id, created_at);
CREATE INDEX idx_evaluation_objections_created_at ON evaluation_objections (created_at);
CREATE INDEX idx_evaluation_objections_status_created ON evaluation_objections (status, created_at);
CREATE INDEX idx_evaluation_objections_agent_created ON evaluation_objections (agent_id, created_at);

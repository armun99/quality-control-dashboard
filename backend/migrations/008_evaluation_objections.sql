CREATE TABLE evaluation_objections (
  id CHAR(36) NOT NULL PRIMARY KEY,
  evaluation_id CHAR(36) NOT NULL,
  agent_id CHAR(36) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  manager_notes TEXT NULL,
  reviewed_by CHAR(36) NULL,
  reviewed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_eo_status (status, created_at),
  KEY idx_eo_agent (agent_id),
  KEY idx_eo_eval (evaluation_id),
  CONSTRAINT fk_eo_eval FOREIGN KEY (evaluation_id) REFERENCES agent_evaluations(id) ON DELETE CASCADE,
  CONSTRAINT fk_eo_agent FOREIGN KEY (agent_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_eo_reviewer FOREIGN KEY (reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL
);

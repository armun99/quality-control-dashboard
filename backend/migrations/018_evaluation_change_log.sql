CREATE TABLE evaluation_change_log (
  id CHAR(36) NOT NULL PRIMARY KEY,
  objection_id CHAR(36) NOT NULL,
  evaluation_id CHAR(36) NOT NULL,
  changed_by CHAR(36) NULL,
  event_type ENUM('baseline', 'edit') NOT NULL,
  changes JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_ecl_objection_created (objection_id, created_at),
  KEY idx_ecl_evaluation (evaluation_id),
  CONSTRAINT fk_ecl_objection FOREIGN KEY (objection_id) REFERENCES evaluation_objections(id) ON DELETE CASCADE,
  CONSTRAINT fk_ecl_evaluation FOREIGN KEY (evaluation_id) REFERENCES agent_evaluations(id) ON DELETE CASCADE,
  CONSTRAINT fk_ecl_changed_by FOREIGN KEY (changed_by) REFERENCES profiles(id) ON DELETE SET NULL
);

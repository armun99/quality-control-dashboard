-- Manager secondary review on objections (after QC responds).
-- Renames manager_notes → qc_notes for clarity.

ALTER TABLE evaluation_objections
  CHANGE COLUMN manager_notes qc_notes TEXT NULL;

ALTER TABLE evaluation_objections
  ADD COLUMN manager_verdict ENUM('pending', 'supports_agent', 'supports_qc') NOT NULL DEFAULT 'pending' AFTER status,
  ADD COLUMN manager_comment TEXT NULL AFTER manager_verdict,
  ADD COLUMN manager_reviewed_by CHAR(36) NULL AFTER manager_comment,
  ADD COLUMN manager_reviewed_at DATETIME(3) NULL AFTER manager_reviewed_by,
  ADD CONSTRAINT fk_eo_manager_reviewer FOREIGN KEY (manager_reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL;

-- Manager follow-up flag on objections (safe upgrade; 013 may or may not have run).
-- End state: manager_discussed_with_agent + manager_reviewed_by/at + qc_notes

-- manager_notes → qc_notes (legacy 008)
SET @sql := (
  SELECT IF(
    EXISTS(
      SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'evaluation_objections'
        AND COLUMN_NAME = 'manager_notes'
    ),
    'ALTER TABLE evaluation_objections CHANGE COLUMN manager_notes qc_notes TEXT NULL',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Drop 013 index if present
SET @sql := (
  SELECT IF(
    EXISTS(
      SELECT 1 FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'evaluation_objections'
        AND INDEX_NAME = 'idx_eo_manager_verdict'
    ),
    'ALTER TABLE evaluation_objections DROP INDEX idx_eo_manager_verdict',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Drop 013 verdict columns if present
SET @sql := (
  SELECT IF(
    EXISTS(
      SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'evaluation_objections'
        AND COLUMN_NAME = 'manager_verdict'
    ),
    'ALTER TABLE evaluation_objections DROP COLUMN manager_verdict',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    EXISTS(
      SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'evaluation_objections'
        AND COLUMN_NAME = 'manager_comment'
    ),
    'ALTER TABLE evaluation_objections DROP COLUMN manager_comment',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- manager_reviewed_by / manager_reviewed_at (if missing)
SET @sql := (
  SELECT IF(
    NOT EXISTS(
      SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'evaluation_objections'
        AND COLUMN_NAME = 'manager_discussed_with_agent'
    ),
    'ALTER TABLE evaluation_objections ADD COLUMN manager_discussed_with_agent TINYINT(1) NOT NULL DEFAULT 0 AFTER status',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    NOT EXISTS(
      SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'evaluation_objections'
        AND COLUMN_NAME = 'manager_reviewed_by'
    ),
    'ALTER TABLE evaluation_objections ADD COLUMN manager_reviewed_by CHAR(36) NULL AFTER manager_discussed_with_agent',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    NOT EXISTS(
      SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'evaluation_objections'
        AND COLUMN_NAME = 'manager_reviewed_at'
    ),
    'ALTER TABLE evaluation_objections ADD COLUMN manager_reviewed_at DATETIME(3) NULL AFTER manager_reviewed_by',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- FK for manager reviewer (if missing)
SET @sql := (
  SELECT IF(
    NOT EXISTS(
      SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'evaluation_objections'
        AND CONSTRAINT_NAME = 'fk_eo_manager_reviewer'
    ),
    'ALTER TABLE evaluation_objections ADD CONSTRAINT fk_eo_manager_reviewer FOREIGN KEY (manager_reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Index on discussed flag
SET @sql := (
  SELECT IF(
    NOT EXISTS(
      SELECT 1 FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'evaluation_objections'
        AND INDEX_NAME = 'idx_eo_manager_discussed'
    ),
    'ALTER TABLE evaluation_objections ADD KEY idx_eo_manager_discussed (manager_discussed_with_agent, created_at)',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Global app settings (shared for all users)
CREATE TABLE IF NOT EXISTS system_settings (
  setting_key VARCHAR(64) NOT NULL PRIMARY KEY,
  setting_value JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);

INSERT INTO system_settings (setting_key, setting_value)
VALUES (
  'score_thresholds',
  JSON_OBJECT(
    'approvedMin', 8,
    'warningMin', 6,
    'criticalBelow', 5,
    'needsTrainingBelow', 4
  )
)
ON DUPLICATE KEY UPDATE setting_key = setting_key;

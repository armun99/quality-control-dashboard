CREATE TABLE best_conversations (
  id CHAR(36) NOT NULL PRIMARY KEY,
  title VARCHAR(512) NOT NULL,
  note TEXT NULL,
  agent_label VARCHAR(255) NULL,
  gapify_href VARCHAR(2048) NULL,
  image_path VARCHAR(512) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_best_conv_sort (sort_order, created_at),
  CONSTRAINT fk_best_conv_creator FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL
);

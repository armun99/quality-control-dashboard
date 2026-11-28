-- MySQL 8+ schema for QC dashboard (phpMyAdmin compatible)
CREATE DATABASE IF NOT EXISTS qc_dashboard CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE qc_dashboard;

CREATE TABLE users (
  id CHAR(36) NOT NULL PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE profiles (
  id CHAR(36) NOT NULL PRIMARY KEY,
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  avatar_url VARCHAR(512) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  last_seen_at DATETIME(3) NULL,
  CONSTRAINT fk_profiles_user FOREIGN KEY (id) REFERENCES users(id) ON DELETE CASCADE,
  KEY idx_profiles_last_seen (last_seen_at)
);

CREATE TABLE user_roles (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  role ENUM('manager','supervisor','qc_expert','support_agent') NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_user_role (user_id, role),
  KEY idx_user_roles_user (user_id),
  CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE conversations (
  id CHAR(36) NOT NULL PRIMARY KEY,
  customer_name VARCHAR(255) NOT NULL,
  customer_id VARCHAR(255) NULL,
  agent_id CHAR(36) NOT NULL,
  channel ENUM('chat','email','phone','whatsapp','instagram','telegram') NOT NULL DEFAULT 'chat',
  subject VARCHAR(512) NULL,
  transcript JSON NOT NULL,
  status ENUM('pending','reviewed','in_progress') NOT NULL DEFAULT 'pending',
  started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  ended_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_conv_agent (agent_id),
  KEY idx_conv_status (status),
  CONSTRAINT fk_conv_agent FOREIGN KEY (agent_id) REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE TABLE reviews (
  id CHAR(36) NOT NULL PRIMARY KEY,
  conversation_id CHAR(36) NOT NULL,
  reviewer_id CHAR(36) NOT NULL,
  agent_id CHAR(36) NOT NULL,
  professionalism TINYINT NOT NULL,
  accuracy TINYINT NOT NULL,
  empathy TINYINT NOT NULL,
  resolution TINYINT NOT NULL,
  response_speed TINYINT NOT NULL,
  final_score DECIMAL(4,2) NOT NULL,
  status ENUM('approved','warning','critical','needs_training') NOT NULL DEFAULT 'approved',
  qc_notes TEXT NULL,
  internal_notes TEXT NULL,
  improvement_suggestions TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_review_conv (conversation_id),
  KEY idx_rev_agent (agent_id),
  KEY idx_rev_reviewer (reviewer_id),
  CONSTRAINT fk_rev_conv FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_rev_reviewer FOREIGN KEY (reviewer_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rev_agent FOREIGN KEY (agent_id) REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE TABLE agent_evaluations (
  id CHAR(36) NOT NULL PRIMARY KEY,
  agent_id CHAR(36) NOT NULL,
  evaluator_id CHAR(36) NOT NULL,
  chat_id VARCHAR(255) NULL,
  chat_topic VARCHAR(100) NULL,
  contact_channel VARCHAR(20) NULL,
  period_type ENUM('daily','weekly') NOT NULL DEFAULT 'daily',
  period_date DATE NOT NULL,
  tone TINYINT NOT NULL,
  empathy_assurance TINYINT NOT NULL,
  problem_solving TINYINT NOT NULL,
  clarity TINYINT NOT NULL,
  final_score DECIMAL(4,2) NOT NULL,
  tags JSON NULL,
  notes TEXT NULL,
  internal_notes TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_ae_chat_id (chat_id),
  KEY idx_ae_agent (agent_id),
  KEY idx_ae_period (agent_id, period_type, period_date),
  CONSTRAINT fk_ae_agent FOREIGN KEY (agent_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_ae_eval FOREIGN KEY (evaluator_id) REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE TABLE instruction_articles (
  id CHAR(36) NOT NULL PRIMARY KEY,
  person_name VARCHAR(255) NOT NULL,
  title VARCHAR(512) NOT NULL,
  href VARCHAR(2048) NOT NULL,
  image_path VARCHAR(512) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_instruction_sort (sort_order, created_at)
);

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

CREATE TABLE evaluation_objections (
  id CHAR(36) NOT NULL PRIMARY KEY,
  evaluation_id CHAR(36) NOT NULL,
  agent_id CHAR(36) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  manager_discussed_with_agent TINYINT(1) NOT NULL DEFAULT 0,
  manager_reviewed_by CHAR(36) NULL,
  manager_reviewed_at DATETIME(3) NULL,
  qc_notes TEXT NULL,
  agent_satisfaction ENUM('satisfied', 'dissatisfied') NULL,
  agent_satisfaction_at DATETIME(3) NULL,
  reviewed_by CHAR(36) NULL,
  reviewed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_eo_status (status, created_at),
  KEY idx_eo_manager_discussed (manager_discussed_with_agent, created_at),
  KEY idx_eo_agent (agent_id),
  KEY idx_eo_eval (evaluation_id),
  CONSTRAINT fk_eo_eval FOREIGN KEY (evaluation_id) REFERENCES agent_evaluations(id) ON DELETE CASCADE,
  CONSTRAINT fk_eo_agent FOREIGN KEY (agent_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_eo_reviewer FOREIGN KEY (reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL,
  CONSTRAINT fk_eo_manager_reviewer FOREIGN KEY (manager_reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL
);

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

CREATE TABLE system_settings (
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
);

CREATE TABLE password_reset_tokens (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  used_at DATETIME(3) NULL,
  KEY idx_prt_user (user_id),
  CONSTRAINT fk_prt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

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

INSERT INTO instruction_articles (id, person_name, title, href, sort_order) VALUES
  ('a1000001-0001-4000-8000-000000000001', 'سارا محمدی', 'راهنمای پاسخگویی استاندارد در چت', 'https://your-domain.example', 1),
  ('a1000001-0001-4000-8000-000000000002', 'واحد آموزش QC', 'چک‌لیست بررسی کیفیت مکالمه', 'https://your-domain.example', 2);

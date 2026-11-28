-- Migration 020: add supervisor role + migrate named supervisor accounts
ALTER TABLE user_roles
  MODIFY COLUMN role ENUM('manager','supervisor','qc_expert','support_agent') NOT NULL;

UPDATE user_roles ur
INNER JOIN users u ON u.id = ur.user_id
SET ur.role = 'supervisor'
WHERE ur.role = 'manager'
  AND u.email IN (
    'm.pourahmad@bitpin.co',
    'm.hosseini@bitpin.co',
    'm.hosseinzadeh@bitpin.co',
    'm.jafari@bitpin.co'
  );

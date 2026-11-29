-- Requires the existing support tables (scripts/migrate-support-admin.js).
-- Additive, safe to replay. Previous email-only replies stay private.
SET @taskly_ddl = (SELECT IF(COUNT(*)=0, 'ALTER TABLE contacts_support ADD COLUMN public_email_verified_at DATETIME NULL', 'SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='contacts_support' AND column_name='public_email_verified_at');
PREPARE taskly_stmt FROM @taskly_ddl;
EXECUTE taskly_stmt;
DEALLOCATE PREPARE taskly_stmt;

SET @taskly_ddl = (SELECT IF(COUNT(*)=0, 'ALTER TABLE support_reponses ADD COLUMN public_visible TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='support_reponses' AND column_name='public_visible');
PREPARE taskly_stmt FROM @taskly_ddl;
EXECUTE taskly_stmt;
DEALLOCATE PREPARE taskly_stmt;

ALTER TABLE support_reponses MODIFY COLUMN statut ENUM('sending','sent','failed','not_required','pending','unknown','unavailable') NOT NULL DEFAULT 'sending';

CREATE TABLE IF NOT EXISTS support_email_tentatives (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  reponse_id BIGINT NOT NULL,
  admin_user_id INT NOT NULL,
  statut ENUM('sending','sent','failed','unknown') NOT NULL DEFAULT 'sending',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  terminee_at DATETIME NULL,
  INDEX idx_support_email_reponse(reponse_id,id),
  FOREIGN KEY(reponse_id) REFERENCES support_reponses(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS support_notes_internes (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  contact_id INT NOT NULL,
  admin_user_id INT NOT NULL,
  corps TEXT NOT NULL,
  request_key CHAR(36) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_support_note_dedup(contact_id,request_key),
  FOREIGN KEY(contact_id) REFERENCES contacts_support(id) ON DELETE RESTRICT
);

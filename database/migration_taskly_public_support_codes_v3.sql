-- Appliquer après les migrations du support, avant d’activer la consultation publique.
CREATE TABLE IF NOT EXISTS support_public_follow_codes (
  email_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  issued_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL
) ENGINE=InnoDB;

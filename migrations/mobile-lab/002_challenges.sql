-- Isolated synthetic laboratory only.
CREATE TABLE IF NOT EXISTS mobile_lab_challenges (
  id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  purpose ENUM('register','reset') NOT NULL,
  kind ENUM('client','rider') NOT NULL,
  user_id BIGINT NULL,
  payload LONGTEXT NULL,
  code_digest CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  consumed_at DATETIME NULL,
  INDEX mobile_lab_challenges_expiry (expires_at)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS mobile_lab_outbox (
  challenge_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  encrypted_code VARCHAR(200) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Apply only to the isolated synthetic delivery_manual laboratory.
CREATE TABLE IF NOT EXISTS mobile_lab_sessions (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  profile_id INT NOT NULL,
  kind ENUM('client','rider') NOT NULL,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX mobile_lab_sessions_user (user_id),
  INDEX mobile_lab_sessions_expiry (expires_at)
) ENGINE=InnoDB;

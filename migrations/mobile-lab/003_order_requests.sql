CREATE TABLE IF NOT EXISTS mobile_lab_order_requests (
  client_id INT NOT NULL,
  request_key VARCHAR(80) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  order_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (client_id, request_key)
) ENGINE=InnoDB;

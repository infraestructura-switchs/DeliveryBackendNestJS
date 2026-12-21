CREATE TABLE IF NOT EXISTS mobile_lab_financial_requests (
  rider_id INT NOT NULL,
  request_key VARCHAR(80) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  recharge_id INT NULL,
  PRIMARY KEY (rider_id, request_key)
) ENGINE=InnoDB;

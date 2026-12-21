-- RV-106. Apply only to the isolated synthetic laboratory after its baseline.
ALTER TABLE delivery_box_type ADD COLUMN IF NOT EXISTS image_path VARCHAR(255) NULL;

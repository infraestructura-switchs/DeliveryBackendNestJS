-- Synthetic laboratory only. Nest requires a referenced rol row for PHP role 5.
-- Existing role rows are never overwritten.
INSERT INTO rol (rol_id,name_,status)
SELECT 5,'Administrador de PQR','1'
WHERE NOT EXISTS (SELECT 1 FROM rol WHERE rol_id=5);

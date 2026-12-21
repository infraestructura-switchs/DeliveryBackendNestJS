export const PQR_CASES = `SELECT c.id,c.code,c.order_id,c.uid,c.type_id,c.description,c.status,
 c.assigned_admin_id,c.sla_due_at,c.resolution_summary,c.created_at,c.updated_at,c.closed_at,
 t.code AS type_code,t.title_en,t.title_es,o.oid,o.status AS order_status,o.rid,
 u.name AS customer_name,u.mobile AS customer_mobile,r.name AS rider_name,r.mobile AS rider_mobile,
 (c.sla_due_at < NOW() AND c.status NOT IN ('resuelta','cerrada')) AS overdue
 FROM pqr_cases c LEFT JOIN pqr_types t ON t.id=c.type_id
 LEFT JOIN orders o ON o.id=c.order_id LEFT JOIN user u ON u.id=c.uid
 LEFT JOIN rider r ON r.id=o.rid
 WHERE (? IS NULL OR c.status=?) AND (? IS NULL OR c.type_id=?)
 AND (?=0 OR (c.sla_due_at < NOW() AND c.status NOT IN ('resuelta','cerrada')))
 AND (? IS NULL OR c.id=?) AND (? IS NULL OR c.order_id=?) ORDER BY c.id DESC`;
export const PQR_TYPES = `SELECT id,code,title_en,title_es,is_enabled,sort_order,created_at,updated_at FROM pqr_types ORDER BY sort_order,id`;
export const PQR_MESSAGES = `SELECT id,case_id,author_type,author_id,visibility,body,created_at FROM pqr_messages WHERE case_id=? ORDER BY id ASC`;
export const PQR_SCHEMA = `SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('pqr_types','pqr_cases','pqr_messages')`;
export const PQR_COUNT = `SELECT COUNT(*) AS total FROM pqr_cases WHERE status<>'cerrada'`;
export const PQR_QUERIES = [PQR_CASES,PQR_TYPES,PQR_MESSAGES,PQR_SCHEMA,PQR_COUNT];

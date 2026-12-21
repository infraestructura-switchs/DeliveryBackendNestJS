export const F06_QUERIES = {
  rates: `SELECT CAST(r.rate_city_id AS CHAR) AS id, r.base_value, r.additional,
    r.start_date, r.end_date, CAST(r.city_id AS CHAR) AS city_id, r.status, c.city_name
    FROM rate_city r LEFT JOIN city c ON c.city_id = r.city_id ORDER BY r.rate_city_id ASC`,
  cities: `SELECT CAST(city_id AS CHAR) AS id, city_name FROM city ORDER BY city_name`,
  counts: `SELECT
    SUM(LOWER(status) = 'pending') AS pending,
    SUM(LOWER(status) = 'asignado') AS assigned,
    SUM(LOWER(status) = 'processing') AS processing,
    SUM(LOWER(status) = 'completed') AS completed,
    SUM(LOWER(status) = 'cancelled') AS cancelled,
    SUM(CASE WHEN LOWER(status) = 'completed' THEN total ELSE 0 END) AS sales FROM orders`,
  riders: `SELECT COUNT(*) AS total, COALESCE(SUM(a_status = 1), 0) AS online FROM rider WHERE status = 1`,
  recharge: `SELECT COUNT(*) AS pending FROM recharge_deliveryboy WHERE status = 'Activo'`,
  queue: `SELECT o.id, o.oid, o.status, o.ddate, o.order_date, r.name AS rider_name
    FROM orders o LEFT JOIN rider r ON o.rid = r.id
    WHERE LOWER(o.status) NOT IN ('completed', 'cancelled') ORDER BY o.id DESC LIMIT 8`,
  onlineRiders: `SELECT r.id, r.name, r.a_status, n.description AS neighborhood,
    (SELECT COUNT(*) FROM orders o WHERE o.rid = r.id AND LOWER(o.status) NOT IN ('completed', 'cancelled')) AS active_orders
    FROM rider r LEFT JOIN neighborhood n ON r.neighborhood_id = n.neighborhood_id
    WHERE r.status = 1 AND r.a_status = 1 ORDER BY active_orders ASC LIMIT 6`,
} as const;

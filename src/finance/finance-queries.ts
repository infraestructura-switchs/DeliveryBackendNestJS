export const FINANCE_QUERIES = {
  productTableExists: `SELECT COUNT(*) AS present FROM information_schema.tables
    WHERE table_schema=DATABASE() AND table_name='order_products'`,
  reportProducts: `SELECT product_name,SUM(quantity) AS qty,SUM(amount) AS revenue
    FROM order_products GROUP BY product_id,product_name ORDER BY qty DESC LIMIT 8`,
  rechargeList: `SELECT rdb.recharge_deliveryboy_id AS id,rdb.rider_id,r.name AS rider_name,
    rdb.reload_date,rdb.amount,CASE WHEN COALESCE(rdb.img,'')<>'' THEN 1 ELSE 0 END AS has_image
    FROM recharge_deliveryboy rdb JOIN rider r ON rdb.rider_id=r.id
    WHERE rdb.status='Activo' ORDER BY rdb.reload_date DESC`,
  financeTimezone: 'SELECT timezone FROM setting LIMIT 1',
  reportCounts: `SELECT
    COUNT(CASE WHEN DATE(COALESCE(order_date,ddate))=? THEN 1 END) AS created_today,
    COUNT(CASE WHEN LOWER(status)='completed' AND DATE(COALESCE(order_date,ddate))=? THEN 1 END) AS completed_today,
    COUNT(CASE WHEN LOWER(status)='cancelled' AND DATE(COALESCE(order_date,ddate))=? THEN 1 END) AS cancelled_today,
    COUNT(CASE WHEN LOWER(status)='completed' AND DATE(COALESCE(order_date,ddate))>=? THEN 1 END) AS completed_week,
    COALESCE(SUM(CASE WHEN LOWER(status)='completed' AND DATE(COALESCE(order_date,ddate))=? THEN total END),0) AS sales_today,
    COALESCE(SUM(CASE WHEN LOWER(status)='completed' AND DATE(COALESCE(order_date,ddate))>=? THEN total END),0) AS sales_week FROM orders`,
  reportStatuses: 'SELECT LOWER(status) AS st,COUNT(*) AS c FROM orders GROUP BY LOWER(status) ORDER BY c DESC',
  reportRiders: `SELECT r.name,COUNT(o.id) AS completed FROM orders o JOIN rider r ON o.rid=r.id
    WHERE LOWER(o.status)='completed' GROUP BY r.id,r.name ORDER BY completed DESC LIMIT 8`,
  commissionReport: `SELECT l.*, o.oid AS order_code, r.name AS rider_name
        FROM rider_ledger l
        LEFT JOIN orders o ON o.id = l.order_id
        LEFT JOIN rider r ON r.id = l.rider_id
        WHERE l.type='delivery_admin_share' AND l.status='posted'
          AND l.created_at BETWEEN ? AND ?
        ORDER BY l.created_at DESC, l.id DESC
        LIMIT 300`,
  commissionPaymentTitles: `SELECT id, title FROM payment_list`,
  cashSessions: `SELECT s.*, r.name AS rider_name
        FROM cash_register_sessions s
        LEFT JOIN rider r ON r.id = s.rider_id
        WHERE s.opened_at BETWEEN ? AND ? AND (? = 0 OR s.rider_id = ?) AND (? = '' OR s.status = ?)
        ORDER BY s.opened_at DESC, s.id DESC
        LIMIT 200`,
  cashSession: `SELECT * FROM cash_register_sessions WHERE id = ? LIMIT 1`,
  cashSummary: `SELECT
                COALESCE(SUM(CASE WHEN type='cash_sale' AND handover_status='held' THEN amount ELSE 0 END),0) AS held,
                COALESCE(SUM(CASE WHEN type='cash_sale' AND handover_status='delivered' THEN amount ELSE 0 END),0) AS delivered,
                COALESCE(SUM(CASE WHEN type='other_sale' THEN amount ELSE 0 END),0) AS other_sale,
                COALESCE(SUM(CASE WHEN type IN ('cash_sale','other_sale') THEN 1 ELSE 0 END),0) AS sales_count
                FROM cash_register_transactions WHERE cash_register_session_id=?`,
  cashTransactions: `SELECT t.*, o.oid AS order_code, o.total AS order_total, o.collected_amount, o.change_amount
    FROM cash_register_transactions t
    LEFT JOIN orders o ON o.id = t.order_id
    WHERE t.cash_register_session_id=?
    ORDER BY t.happened_at ASC, t.id ASC`,
  cashRiders: `SELECT id, name FROM rider ORDER BY name ASC`,
  cashRiderName: `SELECT name FROM rider WHERE id = ?`,
  cashTables: `SELECT COUNT(*) AS present FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('cash_register_sessions','cash_register_transactions')`,
  cashHeldTotal: `SELECT COALESCE(SUM(amount),0) AS t FROM cash_register_transactions
        WHERE type='cash_sale' AND handover_status='held'`,
} as const

export const RIDER_QUERIES = {
  ledgerCurrencyTable:"SELECT COUNT(*) present FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='currencies'",
  ledgerCurrencyColumn:"SELECT COUNT(*) present FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='setting' AND column_name='currency_id'",
  ledgerLegacyCurrency:'SELECT currency FROM setting ORDER BY id LIMIT 1',
  ledgerCurrencyId:'SELECT currency_id FROM setting ORDER BY id LIMIT 1',
  ledgerCurrencies:'SELECT id,currency_symbol,currency_position,no_of_decimal,thousand_separator,decimal_separator FROM currencies ORDER BY id',
  presenceSettings:'SELECT rider_presence_stale_min,timezone FROM setting ORDER BY id LIMIT 1',
  capBase:'SELECT rider_max_open_orders,timezone FROM setting ORDER BY id LIMIT 1',
  capRiders:'SELECT id,name FROM rider WHERE status=1 ORDER BY name ASC',
  capActive:`SELECT e.id,e.rider_id,e.allowed_max,e.reason,e.approved_by,e.expires_at,r.name rider_name,a.username admin_name
    FROM rider_order_cap_exceptions e LEFT JOIN rider r ON r.id=e.rider_id LEFT JOIN admin a ON a.id=e.approved_by
    WHERE e.revoked_at IS NULL AND e.expires_at>? ORDER BY e.expires_at ASC`,
  formCities: 'SELECT city_id id,city_name name FROM city ORDER BY city_name',
  formAreas: "SELECT id,name,city_id FROM area_db WHERE status='1' OR status='Activo' ORDER BY name",
  formDocuments: 'SELECT id,code,name FROM identification_documents WHERE is_enabled=1 ORDER BY code,id',
  formRider: 'SELECT id,name,mobile,email,aid,city_id,address,have_uniform,status,identification_document_id,identification_number FROM rider WHERE id=?',
  ledgerRider: 'SELECT id,name FROM rider WHERE id=?',
  ledgerSummary: `SELECT COALESCE(SUM(CASE WHEN direction='credit' AND affects_balance=1 AND status='posted' THEN amount WHEN direction='debit' AND affects_balance=1 AND status='posted' THEN -amount ELSE 0 END),0) balance,
    COALESCE(SUM(CASE WHEN type='delivery_rider_fee' AND status='pending' THEN amount ELSE 0 END),0) pending FROM rider_ledger WHERE rider_id=?`,
  ledgerMoves: `SELECT l.id,l.created_at,l.type,l.note,l.order_id,o.oid order_code,l.direction,l.amount,l.status,l.payment_method
    FROM rider_ledger l LEFT JOIN orders o ON o.id=l.order_id WHERE l.rider_id=? ORDER BY l.id DESC LIMIT 200`,
  riderList: `SELECT r.id,r.name,r.email,r.mobile,r.aid,r.status,r.a_status,r.reject,r.accept,r.complete,
    a.name area_name FROM rider r LEFT JOIN area_db a ON a.id=r.aid ORDER BY r.a_status DESC,r.name ASC`,
  riderMap: `SELECT r.id,r.name,r.a_status,r.latitude,r.longitude,r.location_updated_at,
    TIMESTAMPDIFF(SECOND,r.location_updated_at,?) location_age_seconds,n.description neighborhood,
    (SELECT COUNT(*) FROM orders o WHERE o.rid=r.id AND LOWER(o.status) NOT IN ('completed','cancelled')) active_orders
    FROM rider r LEFT JOIN neighborhood n ON r.neighborhood_id=n.neighborhood_id
    WHERE r.status=1 ORDER BY r.a_status DESC,r.name ASC`,
  riderBoxList: `SELECT b.delivery_box_by_rider_id id,b.rider_id,b.delivery_box_id,b.status,r.name rider_name,
    d.length,d.height,d.cold_load FROM delivery_box_by_rider b LEFT JOIN rider r ON r.id=b.rider_id
    LEFT JOIN delivery_box d ON d.delivery_box_id=b.delivery_box_id
    WHERE b.status='Activo' ORDER BY b.delivery_box_by_rider_id ASC`,
  riderSelect: 'SELECT id,name FROM rider ORDER BY name',
  riderBoxOptions: "SELECT delivery_box_id id,CONCAT(length,' x ',height,' (',cold_load,')') label FROM delivery_box WHERE status='Activo' ORDER BY delivery_box_id",
} as const;

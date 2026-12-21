export const ORDER_QUERIES = {
  orderFormDocuments: "SELECT id,code,name FROM identification_documents WHERE is_enabled=1 ORDER BY code,id",
  orderClientAddresses: "SELECT id,uid,name,type,hno,society,area,landmark,pincode,city_id,latitude,longitude FROM address WHERE uid=? AND (type IS NULL OR type<>'Aliado') ORDER BY id DESC",
  orderFormVariants: 'SELECT id,product_id,label,price,qty_on_hand FROM product_variant WHERE status=1 ORDER BY product_id,sort_order,id',
  // The PHP user view projects these columns directly from client.
  orderFormClients: "SELECT id,name,email,mobile FROM client WHERE status=1 ORDER BY name ASC",
  orderFormCities: "SELECT city_id,city_name FROM city WHERE status='Activo' ORDER BY city_name",
  orderFormSettings: 'SELECT default_city_id,order_city_ids FROM setting LIMIT 1',
  orderFormAreas: "SELECT id,name,dcharge,city_id FROM area_db WHERE status='1' OR status=1 OR status='Activo' ORDER BY name ASC",
  orderFormCategories: 'SELECT id,catname FROM category ORDER BY catname ASC',
  orderFormPayments: 'SELECT id,title FROM payment_list WHERE status=1 ORDER BY title ASC',
  orderFormProducts: `SELECT p.id,p.pname,p.pprice,p.pgms,p.cid,p.allyid,a.name_ ally_name,
    TRIM(CONCAT(IFNULL(ad.hno,''),' ',IFNULL(ad.society,''),', ',IFNULL(ad.area,''),
      IF(ad.landmark IS NULL OR ad.landmark='', '', CONCAT(' (',ad.landmark,')')))) ally_address,
    ad.latitude ally_lat,ad.longitude ally_lng
    FROM product p LEFT JOIN ally a ON a.id=p.allyid LEFT JOIN address ad ON ad.id=a.address_id
    WHERE p.status=1 ORDER BY p.pname ASC`,
  orderQuoteSettings: 'SELECT timezone FROM setting LIMIT 1',
  orderQuoteCityActive: "SELECT rate_city_id,base_value,additional FROM rate_city WHERE city_id=? AND status='Activo' AND CURDATE() BETWEEN start_date AND end_date ORDER BY rate_city_id DESC LIMIT 1",
  orderQuoteCityFallback: "SELECT rate_city_id,base_value,additional FROM rate_city WHERE city_id=? AND status='Activo' ORDER BY end_date DESC,rate_city_id DESC LIMIT 1",
  orderQuoteAllyActive: "SELECT ar.id ally_rate_id,ar.rate,ar.registed_date,ar.expirted_date,ad.latitude ally_lat,ad.longitude ally_lng FROM ally a JOIN product p ON p.allyid=a.id LEFT JOIN ally_rates ar ON ar.ally_id=a.id AND (ar.registed_date IS NULL OR DATE(ar.registed_date)<=CURDATE()) AND (ar.expirted_date IS NULL OR DATE(ar.expirted_date)>=CURDATE()) LEFT JOIN address ad ON ad.id=a.address_id WHERE p.id=? AND (a.status='Activo' OR a.status='1' OR a.status IS NULL OR a.status='') ORDER BY ar.id DESC LIMIT 1",
  orderQuoteAllyFallback: 'SELECT ar.id ally_rate_id,ar.rate,ar.registed_date,ar.expirted_date,ad.latitude ally_lat,ad.longitude ally_lng FROM ally a JOIN product p ON p.allyid=a.id LEFT JOIN ally_rates ar ON ar.ally_id=a.id LEFT JOIN address ad ON ad.id=a.address_id WHERE p.id=? ORDER BY ar.id DESC LIMIT 1',
  orderQuoteDestinations: "SELECT rd.rate_destination_id,d.description,rd.base_value,rd.additional,rd.start_date,rd.end_date FROM destination d JOIN rate_destination rd ON rd.destination_id=d.destination_id WHERE d.city_id=? AND d.status='Activo' AND rd.status='Activo'",
  orderQuoteArea: 'SELECT id,dcharge,city_id FROM area_db WHERE id=? LIMIT 1',
  orderQuoteCityName: 'SELECT city_name FROM city WHERE city_id=? LIMIT 1',
  orderList: `SELECT o.id,o.oid,o.ddate,o.order_date,o.status,o.rid,o.button_status,r.name rider_name
    FROM orders o LEFT JOIN rider r ON r.id=o.rid ORDER BY o.id DESC`,
  orderDetail: `SELECT o.id,o.oid,o.ddate,o.timesloat,o.total,o.status,o.address,o.order_date,o.rid,
    o.payment_timing,o.payment_status,o.collected_p_method,o.collected_amount,o.change_amount,o.base_value,
      f.delivery_fee,f.rider_pct,f.admin_pct,f.rider_amount,f.admin_amount,c.name client_name,r.name rider_name,
      ad.name AS address_name,ad.type AS address_type
    FROM orders o LEFT JOIN client c ON c.id=o.uid LEFT JOIN rider r ON r.id=o.rid
      LEFT JOIN address ad ON ad.id=o.address_id AND ad.uid=o.uid
    LEFT JOIN order_fee_splits f ON f.order_id=o.id WHERE o.id=?`,
  orderDetailProducts: 'SELECT id,product_id,product_name,variant_label,quantity,unit_price,amount FROM order_products WHERE order_id=? ORDER BY sort_order ASC,id ASC',
  orderDetailLegacy: 'SELECT pname,pid,pprice,qty,ptype,cid FROM orders WHERE id=? LIMIT 1',
  orderDetailHistory: 'SELECT id,event,actor_type,actor_name,changes_json,note,created_at FROM order_histories WHERE order_id=? ORDER BY id DESC LIMIT 100',
  orderMap: `SELECT o.id,o.oid,o.status,o.address,o.destination_address,o.latitude,o.longitude,
    r.name rider_name,c.name client_name FROM orders o LEFT JOIN rider r ON r.id=o.rid
    LEFT JOIN client c ON c.id=o.uid WHERE o.latitude IS NOT NULL AND o.longitude IS NOT NULL
    AND o.latitude<>0 AND o.longitude<>0 ORDER BY o.id DESC`,
  distanceOptions: `SELECT id,oid,address,status,latitude,longitude FROM orders
    WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND latitude<>0 AND longitude<>0
      AND LOWER(status) NOT IN ('completed','cancelled') ORDER BY id DESC LIMIT 100`,
  distanceOrder: `SELECT id,oid,address,status,latitude,longitude FROM orders WHERE id=? LIMIT 1`,
  distanceRiders: `SELECT r.id,r.name,r.mobile,r.latitude,r.longitude,r.a_status,n.description neighborhood,
    (SELECT COUNT(*) FROM orders o WHERE o.rid=r.id AND LOWER(o.status) NOT IN ('completed','cancelled')) active_orders
    FROM rider r LEFT JOIN neighborhood n ON r.neighborhood_id=n.neighborhood_id
    WHERE r.a_status=1 AND r.status=1 AND r.latitude IS NOT NULL AND r.longitude IS NOT NULL
      AND r.latitude<>0 AND r.longitude<>0`,
  orderCandidates: `SELECT r.id,r.name,r.mobile,n.description neighborhood,
    (SELECT COUNT(*) FROM orders o WHERE o.rid=r.id AND LOWER(o.status) NOT IN ('completed','cancelled')) active_orders
    FROM rider r LEFT JOIN neighborhood n ON r.neighborhood_id=n.neighborhood_id
    WHERE r.a_status=1 AND r.status=1 AND EXISTS (SELECT 1 FROM rider_compliance_profiles rcp WHERE rcp.rider_id=r.id AND rcp.status='approved') ORDER BY active_orders ASC,r.name ASC`,
  orderRatings: `SELECT ro.id,o.id order_id,c.name client_name,c.mobile client_mobile,ro.rate,ro.msg
    FROM rate_order ro LEFT JOIN orders o ON o.id=ro.oid LEFT JOIN user c ON c.id=ro.uid ORDER BY ro.id DESC`,
} as const;

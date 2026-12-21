export const exportOrdersSql=`SELECT o.id,o.order_date,o.status,o.total,o.base_value,o.cou_amt,
  ad.id AS address_id,ad.name AS address_name,ad.hno,ad.society,ad.landmark,ad.area,ad.pincode,
  o.address AS fallback_address,u.name AS user_name,u.email AS user_email,u.mobile AS user_mobile,
  r.name AS rider_name,r.mobile AS rider_mobile,r.email AS rider_email,r.address AS rider_address,
  (SELECT a.dcharge FROM area_db a WHERE a.name=ad.area LIMIT 1) AS area_charge,
  (SELECT currency FROM setting LIMIT 1) AS currency
  FROM orders o LEFT JOIN address ad ON ad.id=o.address_id AND ad.uid=o.uid
  LEFT JOIN \`user\` u ON u.id=o.uid LEFT JOIN rider r ON r.id=o.rid
  WHERE o.order_date>=? AND o.order_date<=? AND o.status=? ORDER BY o.id DESC`;
export const exportProductsSql=`SELECT p.order_id,p.product_name,p.variant_label,p.quantity FROM order_products p
  JOIN orders o ON o.id=p.order_id WHERE o.order_date>=? AND o.order_date<=? AND o.status=? ORDER BY p.sort_order,p.id`;

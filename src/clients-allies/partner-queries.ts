export const PARTNER_QUERIES = {
  clientCities: "SELECT city_id id,city_name name FROM city ORDER BY city_name",
  clients: `SELECT c.id,c.user_id,c.name,c.email,c.ccode,c.mobile,c.rdate,c.status,CAST(c.wallet AS CHAR) wallet,
    c.identification_number,CONCAT(IFNULL(d.code,''),IF(d.code IS NULL OR d.name IS NULL,'',' — '),IFNULL(d.name,'')) id_doc_label
    FROM client c LEFT JOIN identification_documents d ON d.id=c.identification_document_id ORDER BY c.id ASC`,
  clientAddresses: "SELECT a.id, a.name, a.hno, a.society, a.area, a.pincode, a.landmark, a.type, a.city_id, a.latitude, a.longitude, c.city_name FROM address a LEFT JOIN city c ON c.city_id = a.city_id WHERE a.uid = ? AND (a.type IS NULL OR a.type <> 'Aliado') ORDER BY a.id DESC",
  allyAddresses: `SELECT id,name,hno,society,area,pincode,landmark,latitude,longitude FROM address WHERE type='Aliado' OR uid=0 ORDER BY id DESC`,
  allies: `SELECT a.id,a.name_,a.nit,a.email,a.phone,a.whatapp_number,a.address_id,a.status,
    d.name address_name,d.hno,d.society,d.area,CONCAT(d.hno,' ',d.society,', ',d.area) full_address,
    (SELECT ar.rate FROM ally_rates ar WHERE ar.ally_id=a.id ORDER BY ar.id DESC LIMIT 1) agreement_rate,
    (SELECT DATE(ar.registed_date) FROM ally_rates ar WHERE ar.ally_id=a.id ORDER BY ar.id DESC LIMIT 1) agreement_start,
    (SELECT DATE(ar.expirted_date) FROM ally_rates ar WHERE ar.ally_id=a.id ORDER BY ar.id DESC LIMIT 1) agreement_end,
    (SELECT u.have_uniform FROM delivery_boy_uniform u WHERE u.ally_id=a.id LIMIT 1) have_uniform,
    (SELECT GROUP_CONCAT(b.name SEPARATOR ', ') FROM type_box_ally t JOIN delivery_box_type b ON b.delivery_box_type_id=t.delivery_box_type_id WHERE t.ally_id=a.id AND t.status='Activo') box_names,
    (SELECT GROUP_CONCAT(t.delivery_box_type_id ORDER BY t.delivery_box_type_id) FROM type_box_ally t WHERE t.ally_id=a.id AND t.status='Activo') box_ids
    FROM ally a LEFT JOIN address d ON d.id=a.address_id ORDER BY CASE WHEN a.status='Activo' THEN 0 ELSE 1 END,a.id ASC`,
  allyAddressOptions: "SELECT id,name,hno,society,area FROM address WHERE type='Aliado' OR uid=0 ORDER BY name",
  boxOptions: "SELECT DISTINCT b.delivery_box_type_id id,b.name FROM delivery_box_type b JOIN delivery_box d ON d.delivery_box_type=b.delivery_box_type_id WHERE b.status='Activo' AND d.catimg IS NOT NULL AND d.catimg<>'' ORDER BY b.name",
  boxes: `SELECT t.type_box_ally_id id,t.ally_id,t.delivery_box_type_id box_type_id,t.status,
    a.name_ ally_name,b.name box_name FROM type_box_ally t
    LEFT JOIN ally a ON a.id=t.ally_id LEFT JOIN delivery_box_type b ON b.delivery_box_type_id=t.delivery_box_type_id
    WHERE t.status='Activo' ORDER BY t.type_box_ally_id ASC`,
  allyBoxes: `SELECT t.type_box_ally_id id,t.ally_id,t.delivery_box_type_id box_type_id,t.status,
    b.name box_name FROM type_box_ally t LEFT JOIN delivery_box_type b ON b.delivery_box_type_id=t.delivery_box_type_id
    WHERE t.ally_id=? AND t.status='Activo' ORDER BY t.type_box_ally_id`,
} as const;

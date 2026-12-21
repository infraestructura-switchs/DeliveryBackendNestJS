export const CATALOG_QUERIES = {
  productVariants: 'SELECT id,product_id,label,price,qty_on_hand,sort_order,status FROM product_variant ORDER BY product_id,sort_order,id',
  productDiscounts: "SELECT id,product_id,variant_id,percent,DATE_FORMAT(starts_on,'%Y-%m-%d') starts_on,DATE_FORMAT(ends_on,'%Y-%m-%d') ends_on,status FROM product_discount WHERE variant_id IS NULL ORDER BY product_id,id",

  categories: `SELECT c.id,c.catname,c.catimg,(SELECT COUNT(*) FROM subcategory s WHERE s.cat_id=c.id) subcategory_count
    FROM category c ORDER BY c.id`,
  subcategories: `SELECT s.id,s.cat_id,s.name,s.img,c.catname,(SELECT COUNT(*) FROM product p WHERE p.sid=s.id) product_count
    FROM subcategory s LEFT JOIN category c ON c.id=s.cat_id ORDER BY s.id`,
  products: `SELECT p.id,p.pname,p.pimg,p.prel,p.sname,p.allyid,p.cid,p.sid,p.psdesc,p.pgms,p.pprice,
    p.status,p.stock,p.discount,p.popular,a.name_ ally_name,c.catname,s.name subcategory_name
    FROM product p LEFT JOIN ally a ON a.id=p.allyid LEFT JOIN category c ON c.id=p.cid
    LEFT JOIN subcategory s ON s.id=p.sid ORDER BY p.id DESC`,
  timeslots: 'SELECT id,mintime,maxtime FROM timeslot ORDER BY id',
  categoryOptions: 'SELECT id,catname name FROM category ORDER BY catname',
  subcategoryOptions: 'SELECT id,cat_id,name FROM subcategory ORDER BY name',
  allyOptions: "SELECT id,name_ name FROM ally WHERE status='Activo' ORDER BY name_",
} as const;

export const HOME_QUERIES = {
  systemHomeList: `SELECT h.id,h.title,h.cid,h.sid,h.status,c.catname,s.name subcat_name
    FROM home h LEFT JOIN category c ON c.id=h.cid LEFT JOIN subcategory s ON s.id=h.sid ORDER BY h.id ASC`,
  systemHomeCategories: 'SELECT id,catname name FROM category ORDER BY catname',
  systemHomeSubcategories: 'SELECT id,cat_id,name FROM subcategory ORDER BY name',
} as const;

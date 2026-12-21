export const DELIVERY_BOX_QUERIES = {
  typeImageColumn: "SELECT COUNT(*) n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='delivery_box_type' AND COLUMN_NAME='image_path'",
  types: 'SELECT delivery_box_type_id id,name,status,image_path FROM delivery_box_type ORDER BY delivery_box_type_id ASC',
  typesLegacy: 'SELECT delivery_box_type_id id,name,status FROM delivery_box_type ORDER BY delivery_box_type_id ASC',
  typeOptions: `SELECT delivery_box_type_id id,name FROM delivery_box_type
    WHERE status='Activo' ORDER BY name ASC`,
  boxes: `SELECT db.delivery_box_id id,db.length,db.height,db.cold_load,db.delivery_box_type,
    db.catimg,db.status,dbt.name box_type_name FROM delivery_box db
    LEFT JOIN delivery_box_type dbt ON db.delivery_box_type=dbt.delivery_box_type_id
    WHERE db.status='Activo' ORDER BY db.delivery_box_id ASC`,
} as const;

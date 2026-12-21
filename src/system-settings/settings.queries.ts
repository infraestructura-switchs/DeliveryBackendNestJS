export const SETTINGS_QUERIES={
  brandingFavicon:'SELECT favicon FROM setting ORDER BY id LIMIT 1',
  operationalValues:'SELECT rider_max_open_orders,sla_pending_min,sla_asignado_min,sla_processing_min,rider_presence_stale_min FROM setting ORDER BY id LIMIT 1',
  commissionColumns:"SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='setting' AND column_name IN ('delivery_rider_pct','delivery_admin_pct')",
  commissionAudit:"SELECT COUNT(*) AS present FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='setting_commission_audit'",
  commissionValues:'SELECT delivery_rider_pct,delivery_admin_pct FROM setting ORDER BY id LIMIT 1',
  currencyColumn:"SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='setting' AND column_name='currency_id'",
  currencyTable:"SELECT COUNT(*) AS present FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='currencies'",
  currencyId:'SELECT currency_id FROM setting ORDER BY id LIMIT 1',
  currencies:'SELECT id,currency_code,currency_name,currency_symbol FROM currencies ORDER BY currency_code ASC,id ASC',
  operationalColumns:`SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE()
    AND table_name='setting' AND column_name IN ('rider_max_open_orders','sla_pending_min','sla_asignado_min','sla_processing_min','rider_presence_stale_min')`,
  settingsPublic:'SELECT id,currency,timezone,o_min,tax,title,maintaince,privacy_policy,about_us,contact_us,terms,default_city_id,order_city_ids,logo,favicon FROM setting ORDER BY id LIMIT 1',
  settingsCities:"SELECT city_id,city_name FROM city WHERE status='Activo' ORDER BY city_name",
  paymentPublic:'SELECT id,title,status,img FROM payment_list ORDER BY id ASC',
} as const;

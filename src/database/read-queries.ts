import { SYSTEM_TEMPLATES_LIST } from '../system-templates/system-templates.queries.js';
import { SYSTEM_BANNERS_LIST, SYSTEM_BANNERS_CATEGORIES } from '../system-banners/system-banners.queries.js';
import { SETTINGS_QUERIES } from '../system-settings/settings.queries.js';
import { COUPON_QUERIES } from '../system-coupons/coupon-queries.js';
import { HOME_QUERIES } from '../system-home/home-queries.js';
import { FINANCE_QUERIES } from '../finance/finance-queries.js';
import { ORDER_QUERIES } from '../orders/order-queries.js';
import { exportOrdersSql,exportProductsSql } from '../orders/order-export.queries.js';
import { RIDER_QUERIES } from '../riders/rider-queries.js';
import { PARTNER_QUERIES } from '../clients-allies/partner-queries.js';
import { CATALOG_QUERIES } from './f07b-queries.js';
import { COVERAGE_QUERIES } from './f07-queries.js';
import { F06_QUERIES } from './f06-queries.js';
import { FEEDBACK_LIST } from '../feedback/feedback.queries.js';
import { DELIVERY_BOX_QUERIES } from '../delivery-boxes/delivery-boxes.queries.js';
import { COUNTRY_CODES_LIST } from '../country-codes/country-codes.queries.js';
import { SECURITY_USERS_QUERIES } from '../system-admin/security-users.queries.js';
export const READ_QUERIES = {
  adminRoles: 'SELECT rol_id FROM rol ORDER BY rol_id',
  exportOrdersSql,exportProductsSql,
  ...SECURITY_USERS_QUERIES,
  systemTemplatesList: SYSTEM_TEMPLATES_LIST,
  systemBannersList: SYSTEM_BANNERS_LIST,
  systemBannersCategories: SYSTEM_BANNERS_CATEGORIES,
  ...SETTINGS_QUERIES,
  ...COUPON_QUERIES,
  ...HOME_QUERIES,
  ...FINANCE_QUERIES,
  ...ORDER_QUERIES,
  ...RIDER_QUERIES,
  ...CATALOG_QUERIES,
  ...PARTNER_QUERIES,
  ...COVERAGE_QUERIES,
  health: 'SELECT 1',
  feedbackList: FEEDBACK_LIST,
  ...DELIVERY_BOX_QUERIES,
  // Keep the partner box listing in the allowlist despite the shared `boxes` key.
  allyBoxList: PARTNER_QUERIES.boxes,
  countryCodesList: COUNTRY_CODES_LIST,
  adminByUsername: 'SELECT id, password, rol_id, status FROM admin WHERE username = ? LIMIT 2',
  adminById: 'SELECT id, password, rol_id, status FROM admin WHERE id = ? LIMIT 1',
  adminList: 'SELECT id, username, rol_id, status FROM admin ORDER BY id DESC',
  adminProfile: 'SELECT id, username, rol_id, status FROM admin WHERE id = ?',
  cityRates: `SELECT r.base_value, r.additional, r.start_date, r.end_date, c.city_name, r.status
    FROM rate_city r LEFT JOIN city c ON c.city_id = r.city_id ORDER BY r.rate_city_id ASC`,

  ...F06_QUERIES,
} as const

export const COUPON_QUERIES = {
  systemCouponsList: 'SELECT id,c_img,cdate,c_desc,c_value,c_title,status,ctitle,min_amt FROM tbl_coupon ORDER BY id ASC',
} as const;

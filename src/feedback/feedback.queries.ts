export const FEEDBACK_LIST = `SELECT f.id,c.name user_name,c.mobile user_mobile,f.rate,f.msg
  FROM feedback f LEFT JOIN client c ON c.id=f.uid ORDER BY f.id DESC`;

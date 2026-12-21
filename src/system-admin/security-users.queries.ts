const projection=`u.id,u.name,u.email,u.phone_number,u.phone_code,u.rol_id,u.status,u.updated_at,
  CASE WHEN u.rol_id>0 THEN 'staff'
    WHEN EXISTS(SELECT 1 FROM rider r WHERE r.user_id=u.id) THEN 'rider'
    WHEN EXISTS(SELECT 1 FROM client c WHERE c.user_id=u.id) THEN 'client'
    ELSE 'unlinked' END account_type`;
export const SECURITY_USERS_QUERIES={
  list:`SELECT * FROM (SELECT ${projection} FROM users u) accounts
    WHERE (?='' OR name LIKE CONCAT('%',?,'%') OR email LIKE CONCAT('%',?,'%') OR phone_number LIKE CONCAT('%',?,'%'))
    AND (?='all'
      OR (?='staff' AND rol_id>0)
      OR (?='rider' AND rol_id=0 AND EXISTS(SELECT 1 FROM rider r WHERE r.user_id=accounts.id))
      OR (?='client' AND rol_id=0 AND EXISTS(SELECT 1 FROM client c WHERE c.user_id=accounts.id))
      OR (?='unlinked' AND rol_id=0
        AND NOT EXISTS(SELECT 1 FROM rider r WHERE r.user_id=accounts.id)
        AND NOT EXISTS(SELECT 1 FROM client c WHERE c.user_id=accounts.id)))
    AND (?='all' OR status=?) ORDER BY id DESC LIMIT 500`,
  detail:`SELECT ${projection},u.identification_document_id,u.identification_number,u.locale FROM users u WHERE u.id=? LIMIT 1`,
  rider:'SELECT id,name FROM rider WHERE user_id=? LIMIT 1',
  client:'SELECT id,name FROM client WHERE user_id=? LIMIT 1',
  documents:'SELECT id,code,name FROM identification_documents WHERE is_enabled=1 OR id=? ORDER BY code ASC,id ASC',
} as const;

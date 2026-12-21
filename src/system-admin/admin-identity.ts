import { ForbiddenException } from '@nestjs/common';
import type { PoolConnection } from 'mariadb';
type Row=Record<string,unknown>;

// PHP resolves staff by users.email; legacy admin rows are only a login migration source.
// Require an unambiguous matching active staff record before attributing any write.
export async function resolvePhpActor(c:PoolConnection,adminId:number):Promise<{id:number;name:string}> {
  const deny=():never=>{throw new ForbiddenException('Identidad administrativa sin correspondencia verificada');};
  if(!Number.isSafeInteger(adminId)||adminId<1)return deny();
  const admins=await c.execute('SELECT username,rol_id,status FROM admin WHERE id=? FOR UPDATE',[adminId]) as Row[];
  const admin=admins[0];
  if(!admin||typeof admin.username!=='string'||!admin.username.includes('@')||Number(admin.status)!==1)return deny();
  const users=await c.execute('SELECT id,email,rol_id,status FROM users WHERE email=? LIMIT 2 FOR UPDATE',[admin.username]) as Row[];
  const user=users[0];
  if(users.length!==1||!user||user.email!==admin.username||Number(user.status)!==1||
    Number(user.rol_id)<1||Number(user.rol_id)!==Number(admin.rol_id))return deny();
  const id=Number(user.id);
  if(!Number.isSafeInteger(id)||id<1)return deny();
  return {id,name:user.email as string};
}

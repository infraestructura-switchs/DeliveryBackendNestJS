import process from 'node:process';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root=path.resolve('ADMIN DELIVERY/DeliveryAdminBackend');
const require=createRequire(path.join(root,'package.json'));
const ts=require('typescript');
const source=readFileSync(path.join(root,'src/auth/access-policy.ts'),'utf8');
const ast=ts.createSourceFile('access-policy.ts',source,ts.ScriptTarget.Latest,true);
let keys=[];
for(const n of ast.statements)if(ts.isVariableStatement(n))for(const d of n.declarationList.declarations){
 if(d.name.getText(ast)!=='permissions')continue;
 let e=d.initializer;
 if(e&&ts.isAsExpression(e))e=e.expression;
 if(e&&ts.isObjectLiteralExpression(e))keys=e.properties.map(p=>p.name?.text).filter(Boolean);
}
if(!keys.length)throw Error('Permission inventory unavailable');
const {AccessPolicy}=await import(pathToFileURL(path.join(root,'dist/auth/access-policy.js')).href);
const policy=new AccessPolicy();
const lines=['# Matriz de permisos del administrador develop','','Permisos de ruta del backend local. Las restricciones por ciudad y registro se evalúan además en cada servicio. Los roles se comprobaron también con pruebas sintéticas de autorización.','','| Permiso | Rol 1 | Rol 2 | Rol 3 | Rol 4 |','|---|---|---|---|---|'];
for(const key of keys){
 const cells=[1,2,3,4].map(role=>policy.allows({id:1,role},key)?'Permitido':'Denegado');
 lines.push('| '+key+' | '+cells.join(' | ')+' |');
}
writeFileSync('SWITHCS DELIVERY BUSINESS/04 - ADMIN DELIVERY/MATRIZ_PERMISOS_CIERRE_DEVELOP.md',lines.join('\n')+'\n');
process.stdout.write('Permisos inventariados '+keys.length+'\n');

import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveOrderLine,planOrderStock,orderAddressLine} from '../src/orders/order-lines.js';
test('dirección conserva formato PHP y omite marcadores',()=>{
 assert.equal(orderAddressLine({hno:'—',society:'Casa',area:'casa',pincode:'0',landmark:'Parque'}),'Casa (Parque)');
 assert.equal(orderAddressLine({hno:'12',society:'Sur',area:'Centro',pincode:'123',landmark:''}),'12 Sur, Centro, 123');
});

test('presentación conserva precio y redondea importe',()=>{
 const variants=[{id:1,label:'A',price:1.25,qty_on_hand:null},{id:2,label:'B',price:2.35,qty_on_hand:3}];
 assert.deepEqual(resolveOrderLine({productId:1,variant:'B',quantity:3},variants),
   {variantId:2,variantLabel:'B',quantity:3,unitPrice:2.35,amount:7.05});
 assert.equal(resolveOrderLine({productId:1,variant:'',quantity:0},variants),null);
 assert.equal(resolveOrderLine({productId:1,variant:'',quantity:1},variants)?.variantId,1);
});
test('inventario acumula líneas repetidas y respeta cantidades sin control',()=>{
 const lines=[{variantId:1,quantity:2},{variantId:1,quantity:2},{variantId:2,quantity:1}];
 assert.equal(planOrderStock(lines,new Map([[1,3],[2,null]])),null);
 assert.deepEqual(planOrderStock(lines,new Map([[1,4],[2,null]])),[{variantId:1,delta:-4}]);
});

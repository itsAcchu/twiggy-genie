import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canCancelOrder,orderBill,orderDate,newerOrder,uniqueOrders,selectOrders,HistoryOrder} from '../apps/web/app/order-history-model';
const base:HistoryOrder={order_id:'aabb-1234',status:'PLACED',created_at:'2026-12-21T18:00:00Z',restaurant_name:'Sweet Corner',total:220,items:[{name:'Medu Vada',dish_id:'D1',quantity:2,price:100}]};
test('history deduplicates and never regresses terminal or more advanced status',()=>{
 const accepted={...base,status:'ACCEPTED'},cancelled={...base,status:'CANCELLED'},delivered={...base,status:'DELIVERED'};
 assert.equal(newerOrder(accepted,base).status,'ACCEPTED');
 assert.equal(newerOrder(cancelled,accepted).status,'CANCELLED');
 assert.equal(newerOrder(delivered,cancelled).status,'DELIVERED');
 assert.equal(uniqueOrders([base,accepted],base).length,1);
 assert.equal(uniqueOrders([base,accepted],base)[0].status,'ACCEPTED');
 assert.deepEqual(uniqueOrders([],base),[]);
 const old={...accepted,tracking_simulation:{observed_at:'2026-12-21T18:00:01Z'}},fresh={...accepted,tracking_simulation:{observed_at:'2026-12-21T18:00:02Z'}};
 assert.equal(newerOrder(fresh,old),fresh);
});
test('history filters and sorts by actual account records, searchable by title, dish and ID',()=>{
 const delivered={...base,order_id:'bbcc',status:'DELIVERED',restaurant_name:'Dosa Co',created_at:'2026-12-22T00:00:00Z',total:100};
 const cancelled={...base,order_id:'ccdd',status:'CANCELLED',total:300};
 const orders=[base,delivered,cancelled];
 assert.deepEqual(selectOrders(orders,'active','','newest'),[base]);
 assert.deepEqual(selectOrders(orders,'delivered','dosa vada','newest'),[delivered]);
 assert.deepEqual(selectOrders(orders,'all','#AABB','newest'),[base]);
 assert.deepEqual(selectOrders(orders,'all','','highest'),[cancelled,base,delivered]);
 assert.equal(selectOrders(orders,'all','','newest')[0],delivered);
 assert.equal(selectOrders(orders,'all','','oldest')[0],base);
 assert.deepEqual(orders,[base,delivered,cancelled]);
});
test('historical bill uses snapshots and amounts, timestamps use IST and cancellation is limited',()=>{
 assert.deepEqual(orderBill(base),{subtotal:200,other:20,total:220,portions:2});
 assert.match(orderDate(base.created_at),/21 Dec 2026.*11:30/i);
 assert.equal(canCancelOrder('ACCEPTED'),true);assert.equal(canCancelOrder('PLACED'),true);
 for(const status of ['PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED'])assert.equal(canCancelOrder(status),false);
});

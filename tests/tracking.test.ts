import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trackingSimulation} from '../apps/backend/src/tracking';
import {displayProgress,routePoint,route} from '../apps/web/app/tracking-model';
test('tracking simulation only moves during dispatched state',()=>{
 const start=new Date(0),at=new Date(80000);
 assert.equal(trackingSimulation('PREPARING',start,at).route_progress,0);
 const moving=trackingSimulation('OUT_FOR_DELIVERY',start,at);
 assert.equal(moving.remaining_seconds,20);assert(moving.route_progress>0&&moving.route_progress<1);
 assert.equal(trackingSimulation('DELIVERED',start,at).route_progress,1);
 assert.equal(trackingSimulation('CANCELLED',start,at).remaining_seconds,0);
});
test('route interpolation respects status, disconnect and endpoint',()=>{
 const data=trackingSimulation('OUT_FOR_DELIVERY',new Date(0),new Date(80000));
 assert.deepEqual(routePoint(0),route[0]);assert.deepEqual(routePoint(1),route.at(-1));
 assert.equal(displayProgress('PREPARING',data,true,10),0);
 assert.equal(displayProgress('CANCELLED',data,true,10),0);
 assert.equal(displayProgress('DELIVERED',data,false,0),1);
 assert.equal(displayProgress('OUT_FOR_DELIVERY',data,false,100),data.route_progress);
 assert(displayProgress('OUT_FOR_DELIVERY',data,true,1)>data.route_progress);
 assert(displayProgress('OUT_FOR_DELIVERY',data,true,100)<1);
});

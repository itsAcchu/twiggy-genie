import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cartDisplay,type LiveCart} from '../apps/web/app/live-cart-model';
const cart:LiveCart={cart_id:'cart',version:2,items:[{cart_item_id:'1',dish_id:'a',name:'Dabeli',restaurant_name:'Test Kitchen',price:92,quantity:2,diet:'veg'},{cart_item_id:'2',dish_id:'b',name:'Pani Puri',restaurant_name:'Test Kitchen',price:92,quantity:1,diet:'veg'}],subtotal:276,delivery_fee:20,total:296,budget:500,eta_minutes:36,requires_high_value_approval:false};
test('sidebar counts actual quantities and computes budget from the backend total',()=>{
 const summary=cartDisplay(cart);assert.equal(summary.count,3);assert.equal(summary.remaining,204);assert.equal(summary.overBudget,false);assert(Math.abs(summary.budgetPercent-59.2)<0.0001);
 assert.equal(cartDisplay(null).count,0);
 assert.equal(cartDisplay({...cart,items:[],total:0,subtotal:0,delivery_fee:0}).budgetPercent,0);
});
test('sidebar shows over-budget and fractional currency without overflow',()=>{
 const result=cartDisplay({...cart,total:500.25});
 assert.equal(result.remaining,-0.25);assert.equal(result.budgetPercent,100);assert(result.overBudget);
});

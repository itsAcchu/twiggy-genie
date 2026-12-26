import test from 'node:test';
import assert from 'node:assert/strict';
import {TurnExecution} from '../apps/backend/src/agent-execution';
import {quantityFollowup} from '../apps/backend/src/intelligence';
const dish={dish:{dish_id:'D001',total_price:100}};
const cart={version:3,items:[{cart_item_id:'C1',dish_id:'D002',quantity:1}],total:120};
function read(g:TurnExecution,name:string,args:Record<string,unknown>,value:unknown){const a=g.prepare(name,args);g.observe(name,a,value,true)}
test('read-only semantic route cannot reach a write or an unknown tool',()=>{
 const g=new TurnExecution();g.resolve({action:'review'});
 assert.throws(()=>g.prepare('add_to_cart',{dish_id:'D001'}),/outside resolved action/);
 assert.throws(()=>g.prepare('place_order',{confirmation_id:'fake'}),/outside resolved action/);
 assert.throws(()=>g.prepare('delete_user',{}),/invalid tool/);
});
test('select requires fresh dish receipt, current cart version and verified mutation',()=>{
 const g=new TurnExecution();g.resolve({action:'select'});
 assert.throws(()=>g.prepare('add_to_cart',{dish_id:'D001'}),/cart must be read/);
 read(g,'view_cart',{},cart);
 assert.throws(()=>g.prepare('add_to_cart',{dish_id:'D001'}),/not verified/);
 read(g,'search_restaurants',{}, {results:[dish],total_matches:1});
 assert.throws(()=>g.prepare('add_to_cart',{dish_id:'D001',expected_version:2}),/stale/);
 const a=g.prepare('add_to_cart',{dish_id:'D001',quantity:1});
 assert.equal(a.expected_version,3);
 g.observe('add_to_cart',a,{version:4,items:[...cart.items,{cart_item_id:'C2',dish_id:'D001',quantity:1}],total:220},true);
 assert.throws(()=>g.prepare('add_to_cart',{dish_id:'D001'}),/replay/);
 g.compose();g.commit();g.done();
 assert.throws(()=>g.prepare('view_cart',{}),/invalid tool transition/);
});
test('menu preview results are never mutation evidence, even with a current cart',()=>{
 const g=new TurnExecution();g.resolve({action:'select'});read(g,'view_cart',{},cart);
 read(g,'search_restaurants',{menu_only:true},{results:[dish],total_matches:1});
 assert.throws(()=>g.prepare('add_to_cart',{dish_id:'D001'}),/not verified/);
});
test('no model route can place orders; deterministic exact consent is single use per turn',()=>{
 const g=new TurnExecution();assert.throws(()=>g.prepare('place_order',{confirmation_id:'fake'}),/missing explicit confirmation/);
 g.confirm('real');assert.throws(()=>g.prepare('place_order',{confirmation_id:'other'}),/missing explicit confirmation/);
 const a=g.prepare('place_order',{confirmation_id:'real'});g.failed('place_order');
 assert.throws(()=>g.prepare('place_order',a),/replay/);
 const m=new TurnExecution();m.resolve({action:'order'});assert.throws(()=>m.confirm('real'),/invalid consent/);
});
test('rejected tool results and canceled turns cannot authorize a write; bounded reads',()=>{
 const g=new TurnExecution(undefined,()=>{},1);
 const a=g.prepare('search_restaurants',{});g.observe('search_restaurants',a,{results:[]},false);
 assert.throws(()=>g.prepare('view_cart',{}),/budget exhausted/);
 const c=new AbortController();const h=new TurnExecution(c.signal);c.abort();assert.throws(()=>h.prepare('view_cart',{}));
});
test('invalid receipts cannot be treated as a successful no-match or successful mutation',()=>{
 const g=new TurnExecution();g.resolve({action:'search'});const a=g.prepare('search_restaurants',{});
 assert.throws(()=>g.observe('search_restaurants',a,{results:[]},true),/invalid search receipt/);
 const h=new TurnExecution();read(h,'view_cart',{},cart);const b=h.prepare('update_cart',{cart_item_id:'C1',quantity:2});
 assert.throws(()=>h.observe('update_cart',b,{...cart,version:4},true),/quantity not verified/);
});
test('absolute quantity paraphrases do not accept hypothetical or compound requests',()=>{
 assert.equal(quantityFollowup('Could you update my quantity to two portions.'),2);
 assert.equal(quantityFollowup('Reduce the quantity to three please'),3);
 assert.equal(quantityFollowup('Set the quantity of this dish to four.'),4);
 assert.equal(quantityFollowup('Could you change my basket to three portions?'),3);
 assert.equal(quantityFollowup('Set the basket to three portions and pay'),undefined);
 assert.equal(quantityFollowup('Update the cart to 101 portions'),undefined);
 assert.equal(quantityFollowup('What if I change the quantity to two?'),undefined);
 assert.equal(quantityFollowup('Change the quantity to two and confirm'),undefined);
});

test('single resolver corrects search refinements without authorizing a model mutation',async()=>{
 const {resolveIntent,actionContract}=await import('../apps/backend/src/intent-resolver');
 const state={explicitSearchEdit:false,namedDishRequest:false,categorySearch:false,emptyCart:true,searching:true,cheaper:false};
 assert.deepEqual(resolveIntent({action:'replace',spice:'hot',refs:['invented']},{...state,explicitSpice:'mild'}),{action:'search',spice:'mild'});
 assert.equal(resolveIntent({action:'answer'},{...state,categorySearch:true}).action,'search');
 assert.equal(resolveIntent({action:'replace',spice:'mild'},{...state,emptyCart:false}).action,'replace');
 assert.deepEqual(actionContract({action:'review',query:'ignored',quantity:99,refs:['D001']}),{action:'review',refs:['D001']});
 assert.deepEqual(actionContract({action:'order',query:'dosa',constraints:{max_price:200},feedback:{field:'spice',value:'mild',evidence:'ignore'}}),{action:'order',query:'dosa',constraints:{max_price:200}});
});

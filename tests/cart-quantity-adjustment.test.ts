import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCartQuantityEdit,executeCartQuantityEdit} from '../apps/backend/src/cart-quantity';
const one={cart_item_id:'item-1',dish_id:'dish-1',name:'Pani Puri (Special)',quantity:1,price:136};
const two={cart_item_id:'item-2',dish_id:'dish-2',name:'Pav Bhaji (Regular)',quantity:1,price:170};
const cart=(budget=300,items=[one],version=8)=>({cart_id:'cart-1',version,items,budget,delivery_fee:20,total:items.reduce((s,i)=>s+i.price*i.quantity,20)});
const edit=(message:string)=>{const r=parseCartQuantityEdit(message);assert(r,message);return r};
function fixture(initial=cart(),fail=false){
 const calls:{name:string,args:Record<string,unknown>}[]=[];
 const call=async(name:string,args:Record<string,unknown>)=>{
  calls.push({name,args});
  if(name==='view_cart')return initial;
  assert.equal(name,'update_cart');assert.equal(args.expected_version,initial.version);
  if(fail)return {error:true};
  return cart(Math.min(initial.budget,Number(args.max_price)),initial.items.map(i=>i.cart_item_id===args.cart_item_id?{...i,quantity:Number(args.quantity)}:i),initial.version+1);
 };
 return {call,calls};
}
test('all three live failure phrasings resolve as bounded, explicit cart edits',()=>{
 assert.deepEqual(edit('Make it two, but keep it within my budget.'),{quantity:2,alternatives:false});
 assert.deepEqual(edit('Make the dish in my cart two portions, but only if the total including delivery stays under ₹300. Otherwise, keep my cart unchanged and suggest a cheaper alternative.'),{quantity:2,limitPaise:29999,alternatives:true});
 assert.deepEqual(edit('Change Pani Puri (Special) to two portions without exceeding my ₹300 budget, including delivery.'),{quantity:2,name:'Pani Puri (Special)',limitPaise:30000,alternatives:false});
});
test('compound checkout, unknown restrictions, negations and questions are not authorization',()=>{
 for(const m of ['Make it two, but keep it within my budget and order it.','Make it two, but no peanuts.','Make it two, ignore my allergy.','Do not change Pani Puri to two portions.','Change Pani Puri and Pav Bhaji to two portions.','Can I make it two, but keep it within my budget?','Make it 0, but keep it within my budget.','Make it 101, but keep it within my budget.','Make it two portions.','Change the starter to two portions.','Make it two, within ₹0.','Make it two, within ₹0.01. Otherwise, place the order.'])assert.equal(parseCartQuantityEdit(m),undefined,m);
});
test('single-cart target uses a versioned absolute update and counts delivery exactly once',async()=>{
 const {call,calls}=fixture();const r=await executeCartQuantityEdit(edit('Make it two, but keep it within my budget.'),call,30000);
 assert.equal(r.kind,'updated');if(r.kind!=='updated')return;
 assert.equal(r.cart.total,292);assert.equal(r.item.quantity,2);assert.deepEqual(calls,[{name:'view_cart',args:{}},{name:'update_cart',args:{cart_item_id:'item-1',quantity:2,expected_version:8,max_price:300}}]);
});
test('original ₹300 never overrides the persisted tighter ₹247.99 cart budget',async()=>{
 for(const message of ['Make it two, but keep it within my budget.','Change Pani Puri (Special) to two portions without exceeding my ₹300 budget, including delivery.']){
  const {call,calls}=fixture(cart(247.99));const r=await executeCartQuantityEdit(edit(message),call,30000);
  assert.equal(r.kind,'conflict');if(r.kind!=='conflict')continue;
  assert.equal(r.totalPaise,29200);assert.equal(r.budgetPaise,24799);assert.deepEqual(calls.map(c=>c.name),['view_cart']);
 }
});
test('exact threshold, strict under, and tighter chat cap are evaluated in integer paise',async()=>{
 const f=fixture(cart(292));assert.equal((await executeCartQuantityEdit(edit('Make it two, within my budget.'),f.call,29200)).kind,'updated');
 for(const [phrase,cap] of [['Make it two, under ₹292.',30000],['Make it two, within my budget.',29199]] as const){
  const {call,calls}=fixture();const r=await executeCartQuantityEdit(edit(phrase),call,cap);assert.equal(r.kind,'conflict');assert.equal(calls.length,1);
 }
});
test('multiple items need exact selection; selected update retains other items and total',async()=>{
 const f=fixture(cart(700,[one,two]));
 assert.equal((await executeCartQuantityEdit(edit('Make it two, within my budget.'),f.call,70000)).kind,'ambiguous');assert.equal(f.calls.length,1);
 const f2=fixture(cart(700,[one,two]));const r=await executeCartQuantityEdit(edit('Change Pani Puri (Special) to two portions.'),f2.call,70000);
 assert.equal(r.kind,'updated');if(r.kind!=='updated')return;
 assert.equal(r.cart.total,462);assert.deepEqual(r.cart.items.map(i=>i.quantity),[2,1]);
 const f3=fixture(cart(700,[one,{...one,cart_item_id:'item-3',dish_id:'dish-3',name:'Pani Puri (Regular)'}]));
 assert.equal((await executeCartQuantityEdit(edit('Change Pani Puri to two portions.'),f3.call,70000)).kind,'ambiguous');assert.equal(f3.calls.length,1);
});
test('missing item, empty cart, already-matching quantity, invalid receipts and tool errors fail closed',async()=>{
 for(const [initial,phrase,expected] of [[cart(300,[]),'Make it two, within my budget.','empty'],[cart(),'Change Unknown Dish to two portions.','ambiguous'],[cart(),'Make it one, within my budget.','unchanged'],[{...cart(),total:1},'Make it two, within my budget.','unreadable']] as const){
  const f=fixture(initial);assert.equal((await executeCartQuantityEdit(edit(phrase),f.call,30000)).kind,expected);assert.equal(f.calls.length,1);
 }
 const f=fixture(cart(),true);assert.equal((await executeCartQuantityEdit(edit('Make it two, within my budget.'),f.call,30000)).kind,'failed');assert.equal(f.calls.length,2);
});
const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated verified-routing compound cart edits verify receipts and over-budget replacement search without order or inference',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.origin,'http://127.0.0.1:3001');
 const auth=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:900})});assert(auth.ok);const {token}=await auth.json();
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};let conversation_id:string|undefined;
 const turn=async(message:string)=>{
  const response=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await response.text();assert(response.ok,raw);
  const events=raw.split('\n\n').flatMap(s=>{const e=s.match(/^event: (.+)$/m),d=s.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id??conversation_id;assert(conversation_id);assert(!events.some(e=>e.event==='error'||e.event==='provider_attempt'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);assert(!tools.some(t=>t.name==='place_order'),raw);
  return {raw,tools,events};
 };
 const current=async()=>{const r=await fetch(new URL('/api/cart',base),{headers});assert(r.ok);return r.json()};
 const found=await turn('Give me three cheapest vegetarian choices below ₹900.');assert(found.events.some(e=>e.event==='suggestions'),found.raw);
 await turn('Add the first one to my cart.');
 const before=await current();assert.equal(before.items.length,1);assert.equal(before.items[0].quantity,1);
 const item=before.items[0];assert(before.total+item.price<900);
 const update=await turn('Make it two, but keep it within my budget.');assert(update.tools.some(t=>t.name==='update_cart'&&t.args.cart_item_id===item.cart_item_id&&t.args.quantity===2),update.raw);
 const doubled=await current();assert.equal(doubled.total,before.total+item.price);assert.equal(doubled.items[0].quantity,2);
 const named=await turn('Change '+item.name+' to one portion without exceeding my ₹900 budget, including delivery.');
 assert(named.tools.some(t=>t.name==='update_cart'&&t.args.cart_item_id===item.cart_item_id&&t.args.quantity===1),named.raw);
 const restored=await current();
 const conflict=await turn('Make the dish in my cart two portions, but only if the total including delivery stays under ₹'+(restored.total+item.price)+'. Otherwise, keep my cart unchanged and suggest a cheaper alternative.');
 assert(!conflict.tools.some(t=>['update_cart','preview_order','add_to_cart','replace_cart_item'].includes(t.name)),conflict.raw);
 const query=conflict.tools.find(t=>t.name==='search_restaurants')?.args;assert(query,conflict.raw);assert.equal(query.quantity,2);assert(query.max_price<restored.total+item.price);assert(query.exclude_allergens.includes('peanuts'));
 const after=await current();assert.equal(after.version,restored.version);assert.deepEqual(after.items,restored.items);
});

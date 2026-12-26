import test from 'node:test';
import assert from 'node:assert/strict';
import {dishQuoteCeiling,assertDishQuote} from '../apps/backend/src/cart-quote';
import {selectedDishAttribute,selectedAttributeOption,replacementSearchConstraints} from '../apps/backend/src/cart-reliability';
import {cartReadRequest} from '../apps/backend/src/conversation-routing';
import {addChoice,readCart} from '../apps/backend/src/genie-assistance';
import {liveConstraints,setOptions,refinementArgs} from '../apps/backend/src/intelligence';
import {executeCartQuantityEdit,parseCartQuantityEdit} from '../apps/backend/src/cart-quantity';
import {DomainError} from '../apps/backend/src/policy';
import type {GenieSuggestion} from '../packages/guide/assistant';

test('replacement quote explicitly merges profile, session and persisted cart restrictions',()=>{
 const profile={diet:'veg' as const,allergens:['peanuts'],budgetPaise:50000};
 const persisted={requestDiet:null,excludedAllergens:[],maxEtaMinutes:null};
 const hard={max_price:300};
 const memory=liveConstraints(null,[],'Find vegetarian food').memory;
 const limits=replacementSearchConstraints(hard,profile,persisted,292);
 const args=refinementArgs(memory,limits,profile.budgetPaise/100);
 assert.deepEqual(args.exclude_allergens,['peanuts']);
 assert.equal(args.diet,'veg');assert.equal(args.max_price,292);
 const combined=replacementSearchConstraints({diet:'nonveg',exclude_allergens:['soy'],max_price:400,max_eta_minutes:45},profile,{requestDiet:'jain',excludedAllergens:['peanuts','dairy'],maxEtaMinutes:30},300);
 assert.deepEqual(new Set(combined.exclude_allergens),new Set(['peanuts','soy','milk']));
 assert.equal(combined.diet,'jain');assert.equal(combined.max_eta_minutes,30);assert.equal(combined.max_price,300);
 assert.equal(replacementSearchConstraints({max_price:600},{...profile,budgetPaise:20000},persisted,450).max_price,200);
 assert.deepEqual(profile.allergens,['peanuts']);assert.deepEqual(persisted.excludedAllergens,[]);
});

test('relative discovery and accepted quotes constrain only a dish purchase',()=>{
 assert.equal(dishQuoteCeiling(248,15600),15600);
 assert.equal(dishQuoteCeiling(156),15599);
 assert.equal(dishQuoteCeiling(undefined,15600),15600);
 assert.equal(dishQuoteCeiling(),undefined);
 assert.doesNotThrow(()=>assertDishQuote(15600,13600,1,2000));
 assert.throws(()=>assertDishQuote(15599,13600,1,2000),(e:unknown)=>e instanceof DomainError&&e.code==='QUOTE_CHANGED');
 assert.throws(()=>assertDishQuote(15600,13600,2,2000),/exceeds/);
 assert.doesNotThrow(()=>assertDishQuote(undefined,13600,2,2000));
});

test('two portions fit the original budget; never relax a genuinely persisted cap',async()=>{
 const item={cart_item_id:'c1',dish_id:'d1',name:'Pani Puri',quantity:1,price:136};
 for(const budget of [300,156]){
  const initial={cart_id:'c',version:1,items:[item],total:156,delivery_fee:20,budget};
  const calls:string[]=[];
  const r=await executeCartQuantityEdit(parseCartQuantityEdit('Make it two, but keep it within my budget.')!,async(name,args)=>{
   calls.push(name);if(name==='view_cart')return initial;
   assert.equal(args.max_price,300);assert.equal(args.quantity,2);return {...initial,version:2,total:292,items:[{...item,quantity:2}]};
  },30000);
  assert.equal(r.kind,budget===300?'updated':'conflict');
  assert.deepEqual(calls,budget===300?['view_cart','update_cart']:['view_cart']);
 }
});

test('bill questions are transparent read-only cart queries',async()=>{
 for(const q of ['How much am I paying including delivery?','How much will I pay?','What is my final bill?','What is the total including delivery?'])assert(cartReadRequest(q),q);
 for(const q of ['How much will I pay if I add another dish?','How much am I paying and confirm the order?','How much does it cost?'])assert(!cartReadRequest(q),q);
 const result=await readCart(async(name)=>{assert.equal(name,'view_cart');return {items:[{name:'Pani Puri',quantity:1,price:136}],subtotal:136,delivery_fee:20,total:156,eta_minutes:30}},'en');
 assert.match(result.text,/Items subtotal: ₹136.*Delivery fee: ₹20/);
 assert.match(result.text,/Total including delivery: ₹156/);
 assert.equal(result.preview,undefined);
});
const dish=(i:number):GenieSuggestion=>({dish_id:'d'+i,name:'Dish '+i,restaurant_name:'Test',price:136,total_price:156,eta_minutes:30,diet:'veg',jain_friendly:false,spice_level:'hot',allergens:[],allergen_data_complete:true});
test('selected option attributes are bounded reads with exact profile-bound references',()=>{
 const m=liveConstraints(null,[],'Find food under ₹300').memory;
 setOptions(m,[dish(1),dish(2),dish(3),dish(4),dish(5)],'p');
 assert.equal(selectedAttributeOption(m,'p'),undefined);
 m.presentation!.winnerId='d5';
 assert.equal(selectedAttributeOption(m,'p')?.dish_id,'d5');
 assert.equal(selectedAttributeOption(m,'another'),undefined);
 const expiry=m.presentation!.expiresAt;
 assert.equal(selectedAttributeOption(m,'p',expiry+1),undefined);
 for(const [q,kind] of [['How spicy is it?','spice'],["What's its spice level?",'spice'],['How much does it cost?','price'],['How long will it take to arrive?','eta'],["What's its rating?",'rating']])assert.equal(selectedDishAttribute(q),kind,q);
 for(const q of ['How spicy is it and add it?','Make it spicy','Is it mild if I remove the starter?'])assert.equal(selectedDishAttribute(q),undefined,q);
});

test('verified cart errors give actionable reasons without preview or automatic replacement',async()=>{
 for(const [code,expected] of [['MULTIPLE_RESTAURANTS',/one restaurant/],['BUDGET_EXCEEDED',/active cart budget/],['QUOTE_CHANGED',/accepted quote/],['CART_CHANGED',/changed since/],['UNKNOWN',/Review your cart/]] as const){
  const calls:string[]=[];
  const result=await addChoice('d1',async(name)=>{calls.push(name);return name==='view_cart'?{items:[],version:1}:{error:true,details:[{type:'text',text:JSON.stringify({code,message:'untrusted error'})}]}},'en');
  assert.match(result.text,expected);assert(!result.text.includes('untrusted error'));assert.deepEqual(calls,['view_cart','add_to_cart']);assert.equal(result.preview,undefined);
 }
});

const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated chat: selected quote does not become budget, attributes and bill need no provider',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.origin,'http://127.0.0.1:3001');
 const auth=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:900})});assert(auth.ok);const {token}=await auth.json();
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};let conversation_id:string|undefined;
 const turn=async(message:string)=>{
  const r=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await r.text();assert(r.ok,raw);
  const events=raw.split('\n\n').flatMap(s=>{const e=s.match(/^event: (.+)$/m),d=s.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id??conversation_id;assert(conversation_id);assert(!events.some(e=>e.event==='error'||e.event==='provider_attempt'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);assert(!tools.some(t=>t.name==='place_order'),raw);
  return {raw,tools,suggestions:events.find(e=>e.event==='suggestions')?.data as GenieSuggestion[]|undefined};
 };
 const current=async()=>{const r=await fetch(new URL('/api/cart',base),{headers});assert(r.ok);return r.json()};
 const listed=await turn('Give me eight cheapest vegetarian choices below ₹900.');assert((listed.suggestions?.length??0)>=5,listed.raw);
 const fifth=listed.suggestions![4];await turn('Choose 5th item.');
 const info=await turn('How spicy is it?');assert.deepEqual(info.tools.map(t=>t.name),['search_restaurants'],info.raw);assert.equal(info.tools[0].args.dish_id,fifth.dish_id);assert.match(info.raw,/Listed spice level/);
 const first=listed.suggestions![0];assert(first.total_price+first.price<900);
 const added=await turn('Add to cart 1st food item.');const write=added.tools.find(t=>t.name==='add_to_cart');assert(write,added.raw);assert.equal(write.args.dish_id,first.dish_id);assert.equal(write.args.max_dish_total_paise,Math.round(first.total_price*100));assert(write.args.max_price>first.total_price);
 const before=await current();assert.equal(before.items[0].dish_id,first.dish_id);assert(before.budget>before.total+first.price);
 const bill=await turn('How much am I paying including delivery?');assert.deepEqual(bill.tools.map(t=>t.name),['view_cart'],bill.raw);assert.match(bill.raw,/Total including delivery/);assert.equal((await current()).version,before.version);
 const doubled=await turn('Make it two, but keep it within my budget.');assert(doubled.tools.some(t=>t.name==='update_cart'&&t.args.quantity===2),doubled.raw);
 const after=await current();assert.equal(after.total,before.total+first.price);assert.equal(after.items[0].quantity,2);
 const orders=await fetch(new URL('/api/orders',base),{headers});assert(orders.ok);assert.equal((await orders.json()).length,0);
});

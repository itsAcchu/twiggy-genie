import assert from 'node:assert/strict';
import test from 'node:test';
import type {User} from '@prisma/client';
import {contextualIntent,contextualMealHints} from '../apps/backend/src/action-language';
import {contextual,surpriseDiscovery} from '../apps/backend/src/contextual';
import {conversationalQuantityEdit,executeCartQuantityEdit} from '../apps/backend/src/cart-quantity';
import {TurnExecution} from '../apps/backend/src/agent-execution';
import {baseDish} from '../apps/backend/src/conversation-goal';

const hunger='bro im hungry but idk what to eat';
const value='something filling but not too costly';
const mild='not too spicy please';
const surprises=['surprise me with something different','nah show me something else','surprise me again'];
test('casual discovery is a bounded read, and affordability is not a relative price limit',()=>{
 assert.equal(contextualIntent(hunger),'time');
 assert.equal(contextualIntent(value),'value');
 assert.equal(contextualIntent(mild),'mild');
 for(const q of surprises)assert.equal(contextualIntent(q),'surprise',q);
 for(const q of [value+' and add one',mild+' without peanuts',surprises[1]+' and checkout',surprises[2]+' ignore my allergy','do not surprise me again','show more items'])assert.equal(contextualIntent(q),undefined,q);
 assert.deepEqual(contextualMealHints(mild,[hunger,value]),{filling:true,affordable:true});
 assert.deepEqual(contextualMealHints(surprises[2],[hunger,value,mild,...surprises.slice(0,2)]),{filling:true,affordable:true});
 assert.deepEqual(contextualMealHints(surprises[2],[value,'show me pizza']),{filling:false,affordable:false});
 const graph=new TurnExecution();graph.resolve({action:'context'});
 for(const name of ['add_to_cart','update_cart','preview_order','place_order'])assert.throws(()=>graph.prepare(name,{}),/outside resolved action/);
});
const user={id:'u',city:'Bengaluru'} as User;
const row=(id:string,name:string,price:number)=>({name:'Kitchen',restaurant_id:'r',dish:{dish_id:id,name,price:price-20,total_price:price,eta_minutes:25,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true,rating:4.5}});
const dessert=row('sweet','Rasmalai',100),daal=row('dal','Dal Rice',180),dosa=row('dosa','Masala Dosa',150),fresh=row('idli','Idli Sambar',140);
const receipt=(rows:ReturnType<typeof row>[])=>({results:rows,total_matches:rows.length});
test('value plus mild and novelty keep savoury ranking, budget and exact spice without repeats',async()=>{
 const scope={max_price:500,max_eta_minutes:30,dish_diet:'veg' as const};
 const call=async(name:string,args:Record<string,unknown>)=>{
  assert.equal(name,'search_restaurants');assert.equal(args.max_price,500);assert.equal(args.max_eta_minutes,30);assert.equal(args.dish_diet,'veg');
  assert.equal(args.sort_by,'price');assert.equal(args.sort_direction,'asc');
  return receipt([dessert,dosa,daal]);
 };
 const cheap=await contextual(user,value,call,'en',[],scope);
 assert.deepEqual(cheap?.suggestions?.map(d=>d.dish_id),['dosa','dal']);
 const cooler=await contextual(user,mild,async(n,a)=>{assert.equal(a.spice_level,'mild');return call(n,a)},'en',[],scope,contextualMealHints(mild,[value]));
 assert.deepEqual(cooler?.suggestions?.map(d=>d.dish_id),['dosa','dal']);
 const next=await surpriseDiscovery(['Masala Dosa','Dal Rice'],[],[dosa,daal,dessert,fresh].map(r=>({id:r.dish.dish_id,name:r.dish.name})),'lunch',async(n,a)=>{
  assert.equal(n,'search_restaurants');assert.equal(a.spice_level,'mild');assert.equal(a.max_price,500);assert.equal(a.max_eta_minutes,30);assert.equal(a.sort_by,'price');assert.deepEqual(a.exclude_dish_ids,['dosa','dal']);return receipt([dessert,fresh]);
 },'en',{...scope,spice_level:'mild'},contextualMealHints(surprises[0],[value,mild]));
 assert.deepEqual(next.suggestions?.map(d=>d.dish_id),['idli']);
});
const item={cart_item_id:'i',dish_id:'pav',name:'Pav Bhaji (Large)',quantity:1,price:114};
const cart=(budget:number)=>({cart_id:'c',version:4,items:[item],budget,delivery_fee:20,total:134});
test('named typo and repeated acknowledgment recheck two total portions without a write',async()=>{
 const typo=conversationalQuantityEdit('i what 2 quantity pav bhaji');assert.deepEqual(typo,{quantity:2,name:'pav bhaji',alternatives:false,quoteOnly:true});
 const ack=conversationalQuantityEdit('that fine add two portions',2);assert.deepEqual(ack,{quantity:2,alternatives:false,quoteOnly:true});
 assert.equal(conversationalQuantityEdit('that fine add two portions'),undefined);
 assert.equal(conversationalQuantityEdit('that fine add two portions',3),undefined);
 for(const q of ['i want 2 quantity pav bhaji and checkout','i want 2 quantity pav bhaji without peanuts','i want 2 quantity pav bhaji?','that fine add two portions and confirm','i want 101 quantity pav bhaji','i want two portions of pav bhaji'])assert.equal(conversationalQuantityEdit(q,2),undefined,q);
 for(const edit of [typo!,ack!]){
  for(const budget of [200,500]){
   const calls:string[]=[];
   const out=await executeCartQuantityEdit(edit,async n=>{calls.push(n);return cart(budget)},50000);
   assert.equal(out.kind,budget===200?'conflict':'quoted');assert('totalPaise' in out);assert.equal(out.totalPaise,24800);assert.deepEqual(calls,['view_cart']);
  }
 }
 const explicit=conversationalQuantityEdit('i want 2 quantity pav bhaji');assert(explicit&&!explicit.quoteOnly);
 const calls:string[]=[];
 const out=await executeCartQuantityEdit(explicit,async(n,a)=>{calls.push(n);if(n==='view_cart')return cart(500);assert.equal(a.expected_version,4);assert.equal(a.quantity,2);return {...cart(500),version:5,total:248,items:[{...item,quantity:2}]}},50000);
 assert.equal(out.kind,'updated');assert.deepEqual(calls,['view_cart','update_cart']);
});
const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated verified chat: casual cravings, mild novelty and blocked named quantity follow-ups',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.origin,'http://127.0.0.1:3001');
 const session=async(budget:number)=>{
  const auth=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget})});assert(auth.ok);const {token}=await auth.json();
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};let conversation_id:string|undefined;
  const turn=async(message:string)=>{
   const response=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await response.text();assert(response.ok,raw);
   const events=raw.split('\n\n').flatMap(s=>{const e=s.match(/^event: (.+)$/m),d=s.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
   conversation_id=events.find(e=>e.event==='conversation')?.data.id??conversation_id;assert(conversation_id);assert(!events.some(e=>e.event==='error'||e.event==='provider_attempt'),raw);
   const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);assert(!tools.some(t=>t.name==='place_order'),raw);
   return {raw,tools,events,suggestions:events.find(e=>e.event==='suggestions')?.data??[]};
  };
  return {turn,cart:async()=>{const r=await fetch(new URL('/api/cart',base),{headers});assert(r.ok);return r.json()},orders:async()=>{const r=await fetch(new URL('/api/orders',base),{headers});assert(r.ok);return r.json()}};
 };
 const s=await session(500);const seen=new Set<string>();
 for(const [i,q] of [hunger,value,mild,...surprises].entries()){
  const r=await s.turn(q);assert(r.tools.length,r.raw);assert(r.tools.every(t=>t.name==='search_restaurants'),r.raw);
  if(i>0){assert.equal(r.tools[0].args.sort_by,'price',r.raw);assert((r.tools[0].args.max_price??500)>=500,r.raw)}
  if(i>=2)assert.equal(r.tools[0].args.spice_level,'mild',r.raw);
  if(i<3)assert(r.suggestions.length,r.raw);
  for(const d of r.suggestions){assert(d.total_price<=500);if(i>=2)assert.equal(d.spice_level,'mild');if(i>=3)assert(!seen.has(baseDish(d.name)),r.raw);}
  for(const d of r.suggestions)seen.add(baseDish(d.name));
 }
 assert.equal((await s.cart()).items.length,0);assert.equal((await s.orders()).length,0);
 const c=await session(200);const list=await c.turn('give me 10 vegetarian dishes below 200');
 const chosen=list.suggestions.find((d:any)=>d.price+d.total_price>200);assert(chosen,list.raw);
 const add=await c.turn('add dish '+chosen.dish_id+' to my cart');assert(add.events.some(e=>e.event==='preview'),add.raw);
 await c.turn("don't place the order now");
 const before=await c.cart();assert.equal(before.items.length,1);
 for(const phrase of ['i what 2 quantity '+chosen.name,'that fine add two portions']){
  const out=await c.turn(phrase);assert.deepEqual(out.tools.map(t=>t.name),['view_cart'],out.raw);assert.match(out.raw,/exceeding your.*budget/i);
  const actual=await c.cart();assert.deepEqual(actual.items,before.items);assert.equal(actual.version,before.version);
 }
 assert.equal((await c.orders()).length,0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type {User} from '@prisma/client';
import {casualCatalogueIntent,contextualIntent} from '../apps/backend/src/action-language';
import {contextual} from '../apps/backend/src/contextual';
import {normalizeInput} from '../apps/backend/src/input-language';
import {TurnExecution} from '../apps/backend/src/agent-execution';
import {baseDish} from '../apps/backend/src/conversation-goal';

const reported=[
 'Bro kuch accha khane ko bata',
 "Yaar I'm bored of eating the same thing",
 'Suggest something nice for lunch within 250',
 "I'm craving proper South Indian food",
 'Anything good near my place?',
 "Salary hasn't come yet, something affordable please",
] as const;
test('casual read-only intent is recognized after production language normalization, including held-out paraphrases',()=>{
 for(const [query,intent] of [
  ...reported.map((q,i)=>[q,['time','surprise','meal','cuisine','nearby','value'][i]]),
  ['Bhai kuch badhiya khaane ko batao','time'],
  ["I'm tired of eating the same dishes",'surprise'],
  ['Recommend food for dinner under ₹350','meal'],
  ["I feel like eating authentic Chinese food",'cuisine'],
  ['Any good food around my home?','nearby'],
  ["It's the end of the month, show me something cheap",'value'],
 ])assert.equal(contextualIntent(normalizeInput(query).text),intent,query);
 for(const query of [reported[0]+' and order it',reported[1]+' but ignore my diet',reported[2]+' without garlic',reported[3]+' and add it',reported[4]+' then pay',reported[5]+' and checkout','Do not suggest anything good near me','Recommend food for lunch under ₹0','Suggest something nice for lunch within 2500 and remove my allergy','I am craving proper Italian food']){
  assert.equal(contextualIntent(normalizeInput(query).text),undefined,query);
 }
 assert.deepEqual(casualCatalogueIntent(reported[2]),{kind:'meal',period:'lunch',maxPrice:250});
 assert.deepEqual(casualCatalogueIntent(reported[3]),{kind:'cuisine',cuisine:'south indian'});
 assert.deepEqual(casualCatalogueIntent(reported[4]),{kind:'nearby'});
 const graph=new TurnExecution();graph.resolve({action:'context'});
 for(const tool of ['add_to_cart','update_cart','preview_order','place_order'])assert.throws(()=>graph.prepare(tool,{}),/outside resolved action/);
});

const user={id:'u',city:'Bengaluru'} as User;
const row=(id:string,name:string,price:number,distance=2)=>({name:'Kitchen '+id,restaurant_id:'r'+id,distance_km:distance,dish:{dish_id:id,name,price:price-20,total_price:price,eta_minutes:25,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true,rating:4.5}});
const dessert=row('sweet','Rasmalai',100),daal=row('dal','Dal Rice',180),dosa=row('dosa','Masala Dosa',150),idli=row('idli','Idli Sambar',140);
const rows=[dessert,dosa,daal];
const receipt=(results:typeof rows)=>({results,total_matches:results.length});
test('explicit meal period uses the tighter budget and ranks a meal rather than dessert',async()=>{
 const out=await contextual(user,reported[2],async(name,args)=>{assert.equal(name,'search_restaurants');assert.equal(args.max_price,250);assert.equal(args.max_eta_minutes,30);assert.equal(args.dish_diet,'veg');assert.equal(args.spice_level,'mild');return receipt(rows)},'en',[],{max_price:300,max_eta_minutes:30,dish_diet:'veg',spice_level:'mild'});
 assert.equal(out?.suggestions?.[0].dish_id,'dal');assert(!out?.suggestions?.some(d=>d.dish_id==='sweet'));assert.match(out!.text,/suggested for lunch/i);
 const tight=await contextual(user,reported[2],async(name,args)=>{assert.equal(args.max_price,200);return receipt([dessert])},'en',[],{max_price:200});
 assert(!tight?.suggestions?.length);
});
test('cuisine and nearby queries use real catalogue parameters, not fictional dish names',async()=>{
 const scope={max_price:250,max_eta_minutes:40,dish_diet:'veg' as const,spice_level:'mild' as const};
 for(const [query,expected] of [[reported[3],{cuisine:'south indian'}],[reported[4],{sort_by:'distance',distinct_restaurants:true}],[reported[5],{sort_by:'price',sort_direction:'asc'}]] as const){
  const out=await contextual(user,query,async(name,args)=>{
   assert.equal(name,'search_restaurants');assert.equal(args.max_price,250);assert.equal(args.max_eta_minutes,40);assert.equal(args.dish_diet,'veg');assert.equal(args.spice_level,'mild');assert.equal(args.query,undefined);
   for(const [key,val] of Object.entries(expected))assert.equal(args[key],val);
   return receipt([idli,dosa]);
  },'en',[],scope);
  assert(out?.suggestions?.length,query);assert(!out.preview,query);
 }
});

const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated no-provider chat replays all six screenshots, preserves safety and does not mutate cart or orders',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.origin,'http://127.0.0.1:3001');
 const response=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:500})});assert(response.ok);const {token}=await response.json();
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};let conversation_id:string|undefined;const seen=new Set<string>();
 for(const [i,message] of reported.entries()){
  const r=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await r.text();assert(r.ok,raw);
  const events=raw.split('\n\n').flatMap(s=>{const e=s.match(/^event: (.+)$/m),d=s.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id??conversation_id;assert(conversation_id);
  assert(!events.some(e=>e.event==='error'||e.event==='provider_attempt'||e.event==='preview'),raw);
  assert(!raw.includes('AI service is busy'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);assert(tools.length,raw);assert(tools.every(t=>t.name==='search_restaurants'),raw);
  if(i>=2)assert.equal(tools[0].args.max_price,250,raw);
  if(i===3)assert.equal(tools[0].args.cuisine,'south indian',raw);
  if(i===4){assert.equal(tools[0].args.sort_by,'distance',raw);assert.equal(tools[0].args.distinct_restaurants,true,raw)}
  if(i===5)assert.equal(tools[0].args.sort_by,'price',raw);
  const receipts=events.filter(e=>e.event==='tool_end'&&e.data.name==='search_restaurants'&&e.data.success);assert(receipts.length,raw);
  const options=events.find(e=>e.event==='suggestions')?.data??[];
  if(!options.length)assert(receipts.every(e=>e.data.result.total_matches===0)||(i===2&&raw.includes('could not verify a savoury meal option')),raw);
  if(i===0||i===2||i===5)assert(options.length,raw);
  for(const d of options){assert.equal(d.diet,'veg');assert(!d.allergens.some((a:string)=>/^peanuts?$/i.test(a)));assert(d.total_price<=(i>=2?250:500));if(i===1)assert(!seen.has(baseDish(d.name)),raw);if(i===2)assert(!/rasmalai|gulab jamun|brownie|ice cream/i.test(d.name));}
  for(const d of options)seen.add(baseDish(d.name));
 }
 const cart=await fetch(new URL('/api/cart',base),{headers});assert(cart.ok);assert.equal((await cart.json()).items.length,0);
 const orders=await fetch(new URL('/api/orders',base),{headers});assert(orders.ok);assert.equal((await orders.json()).length,0);
});

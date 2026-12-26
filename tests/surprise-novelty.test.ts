import assert from 'node:assert/strict';
import test from 'node:test';
import {contextualIntent} from '../apps/backend/src/action-language';
import {surpriseDiscovery} from '../apps/backend/src/contextual';
import {baseDish} from '../apps/backend/src/conversation-goal';
import {maxSeenDishes} from '../apps/backend/src/search-compiler';
import {TurnExecution} from '../apps/backend/src/agent-execution';

const dish=(id:string,name:string)=>({dish_id:id,name,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true,rating:4.5,price:120,total_price:140,eta_minutes:25});
const row=(id:string,name:string)=>({name:'Test Kitchen',restaurant_id:'r1',dish:dish(id,name)});
const receipt=(rows:ReturnType<typeof row>[])=>({results:rows,total_matches:rows.length});
const catalogue=[{id:'b1',name:'Veg Dum Biryani (Large)'},{id:'b2',name:'Veg Dum Biryani (Regular)'},{id:'b3',name:'VEG DUM BIRYANI'},{id:'b4',name:'Paneer Biryani (Special)'},{id:'s1',name:'Quinoa Salad'},{id:'p1',name:'Samosa'},{id:'d1',name:'Dal Rice'}];

test('surprise excludes all same-name variants before the page limit, even when fresh options are not dinner-themed',async()=>{
 const calls:Array<{name:string,args:Record<string,unknown>}>=[];
 const result=await surpriseDiscovery(['Veg Dum Biryani (Large)','Paneer Biryani (Special)'],[],catalogue,'dinner',async(name,args)=>{
  calls.push({name,args});
  // Simulate the authoritative catalogue applying exclusions before limiting.
  const excluded=new Set(args.exclude_dish_ids as string[]);
  const available=catalogue.filter(d=>!excluded.has(d.id)).map(d=>row(d.id,d.name));
  return receipt(available.slice(0,Number(args.limit)));
 },'en');
 assert.equal(calls.length,1);
 assert.equal(calls[0].name,'search_restaurants');
 assert.deepEqual(calls[0].args.exclude_dish_ids,['b1','b2','b3','b4']);
 assert.equal(calls[0].args.limit,30);
 assert.deepEqual(result.discovery?.excluded,['b1','b2','b3','b4']);
 assert.deepEqual(result.suggestions?.map(d=>d.dish_id),['d1','s1','p1']);
 assert.match(result.text,/different dishes from your recent chat suggestions/i);
});

test('new dishes outrank previously delivered dishes, even if the latter match the meal period',async()=>{
 const result=await surpriseDiscovery([],['Dal Rice (Combo)'],catalogue,'dinner',async()=>receipt([row('d1','Dal Rice'),row('s1','Quinoa Salad'),row('p1','Samosa')]),'en');
 assert.deepEqual(result.suggestions?.map(d=>d.dish_id),['s1','p1','d1']);
 assert.doesNotMatch(result.text,/different dishes from your recent chat suggestions/i);
});

test('repeat surprise excludes previous choices and never fills the result with old cards',async()=>{
 const seen=['Veg Dum Biryani (Large)','Paneer Biryani (Special)'];
 const first=await surpriseDiscovery(seen,[],catalogue,'dinner',async()=>receipt([row('d1','Dal Rice'),row('s1','Quinoa Salad'),row('p1','Samosa')]),'en');
 assert(first.suggestions?.length);
 const second=await surpriseDiscovery([...seen,...first.suggestions.map(d=>d.name)],[],catalogue,'dinner',async(_n,args)=>{
  assert.deepEqual(new Set(args.exclude_dish_ids as string[]),new Set(catalogue.map(d=>d.id)));
  return receipt([]);
 },'en');
 assert(!second.suggestions?.length);
 assert.match(second.text,/no different available dishes/i);
});

test('stale or failed receipts, closed restaurants and excessive variant exclusions fail safely',async()=>{
 const shown=['Veg Dum Biryani (Large)'];
 const stale=await surpriseDiscovery(shown,[],catalogue,'dinner',async()=>receipt([row('renamed','Veg Dum Biryani (Combo)')]),'en');
 assert(!stale.suggestions?.length);assert.match(stale.text,/could not verify/i);
 for(const value of [{error:true},{results:[],total_matches:0,availability:{reason:'city_closed',next_opening_ist:'08:00'}}]){
  const out=await surpriseDiscovery(shown,[],catalogue,'dinner',async()=>value,'en');
  assert(!out.suggestions?.length);
  assert.doesNotMatch(out.text,/no different available dishes|Here are different dishes/i);
 }
 const many=Array.from({length:maxSeenDishes+1},(_,i)=>({id:String(i),name:'Veg Dum Biryani'}));
 const overflow=await surpriseDiscovery(shown,[],many,'dinner',async()=>{throw Error('must not search with truncated exclusions')},'en');
 assert.match(overflow.text,/too many recently shown/i);
});

test('surprise wording remains read-only; compound mutations never enter the bounded contextual route',()=>{
 for(const q of ['Surprise me','Surprise me with something different','Surprise me with something new'])assert.equal(contextualIntent(q),'surprise');
 for(const q of ['Surprise me and order it','Surprise me with something different and pay','Surprise me without peanuts','Do not surprise me'])assert.equal(contextualIntent(q),undefined);
 const execution=new TurnExecution();execution.resolve({action:'context'});
 for(const name of ['add_to_cart','update_cart','preview_order','place_order'])assert.throws(()=>execution.prepare(name,{}),/outside resolved action/);
});

const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated chat: repeated surprises exclude the earlier dish families, preserve restrictions and never mutate cart/orders',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const tokenResponse=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Mumbai',budget:500})});
 assert(tokenResponse.ok);const {token}=await tokenResponse.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let conversation_id:string|undefined;
 const seen=new Set<string>();
 const turn=async(message:string,surprise:boolean)=>{
  const response=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});
  const raw=await response.text();assert(response.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);
  assert(!events.some(e=>e.event==='provider_attempt'||e.event==='preview'),raw);
  const calls=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(calls.length>0&&calls.every(c=>c.name==='search_restaurants'),raw);
  if(surprise)assert(calls[0].args.exclude_dish_ids?.length,raw);
  const suggestions=events.find(e=>e.event==='suggestions')?.data??[];
  assert(suggestions.length>0,raw); // Fixed catalogue time has eligible alternatives.
  for(const d of suggestions){
   assert.equal(d.diet,'veg',raw);assert(d.total_price<=500,raw);assert(!d.allergens.includes('peanuts'),raw);
   if(surprise)assert(!seen.has(baseDish(d.name)),raw);
  }
  for(const d of suggestions)seen.add(baseDish(d.name));
 };
 await turn('Show vegetarian food under ₹500, no peanuts.',false);
 await turn('Surprise me with something different.',true);
 await turn('Surprise me with something new.',true);
 for(const path of ['/api/cart','/api/orders']){const res=await fetch(new URL(path,base),{headers});assert(res.ok);const body=await res.json();assert.equal(path.endsWith('cart')?body.items.length:body.length,0)}
});

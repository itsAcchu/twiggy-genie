import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activeOptions,rememberConstraints,refinementArgs,setOptions} from '../apps/backend/src/intelligence';
import {comparisonIntent,compareDishes} from '../apps/backend/src/dish-comparison';
import {runSimpleOrder} from '../apps/backend/src/order-flow';
import type {GenieSuggestion} from '../packages/guide/assistant';

const dish=(id:string,name:string,total:number,eta:number,spice='hot',allergens:string[]=[]):GenieSuggestion=>({dish_id:id,name,restaurant_name:'Test kitchen',restaurant_id:'R1',price:total-20,total_price:total,eta_minutes:eta,diet:'veg',jain_friendly:false,spice_level:spice,allergens,allergen_data_complete:true,rating:4.5});
test('hot → mild → cheaper preserves spice and hard constraints even after transcript truncation',()=>{
 let r=rememberConstraints(undefined,[],'Find spicy vegetarian food under ₹300 within 30 minutes without peanuts');
 assert.equal(r.memory.preferences.spice_level,'hot');
 r=rememberConstraints(JSON.parse(JSON.stringify(r.memory)),[],'Make it less spicy');
 assert.equal(r.memory.preferences.spice_level,'mild');
 r.memory.preferences.cheaperThan=292;
 for(let i=0;i<25;i++)r=rememberConstraints(r.memory,[],'thanks');
 r=rememberConstraints(r.memory,[],'Find something cheaper');
 assert.deepEqual(r.hard,{max_price:300,max_eta_minutes:30,diet:'veg',exclude_allergens:['peanuts']});
 const args=refinementArgs(r.memory,r.hard,500);
 assert.equal(args.spice_level,'mild');assert.equal(args.max_price,291.99);assert.equal(args.sort_by,'price');
 assert.equal(r.hard.max_price,300,'relative price objective must not replace hard budget');
 const fresh=rememberConstraints(r.memory,[],'Now show non-veg dishes under ₹500');
 assert.equal(fresh.memory.preferences.spice_level,undefined);assert.equal(fresh.memory.preferences.cheaperThan,undefined);
 assert.deepEqual(fresh.hard.exclude_allergens,['peanuts']);
});
test('active batch persists over informational turns and expires or refuses after profile change',()=>{
 const r=rememberConstraints(undefined,[],'Find vegetarian food');const items=[dish('A','Dosa',292,24),dish('B','Chole Bhature',292,41,'hot',['gluten'])];
 setOptions(r.memory,items,'profile1');
 const restored=rememberConstraints(JSON.parse(JSON.stringify(r.memory)),[],'Thank you');
 assert.deepEqual(activeOptions(restored.memory,Date.now(),'profile1')?.map(d=>d.dish_id),['A','B']);
 assert.equal(activeOptions(restored.memory,Date.now(),'profile2'),undefined);
 assert.equal(activeOptions(restored.memory,Date.now()+16*60_000,'profile1'),undefined);
 assert.equal(activeOptions(rememberConstraints(restored.memory,[],'Find Jain food').memory),undefined);
});
test('comparison rechecks exact IDs, uses actual spice/ETA and does not mutate',async()=>{
 const r=rememberConstraints(undefined,[],'Find vegetarian food under ₹300');
 const old=[dish('A','Mysore Masala Dosa',292,24,'mild'),dish('B','Chole Bhature',292,41,'hot',['gluten'])];
 const live=[dish('A','Mysore Masala Dosa',292,24,'hot'),old[1]];
 const calls:string[]=[];
 const result=await compareDishes('Compare the first and second','value',old,r.memory,r.hard,async(name,args)=>{calls.push(name);assert.equal(name,'search_restaurants');return {results:[{name:'Test kitchen',restaurant_id:'R1',dish:live.find(d=>d.dish_id===args.dish_id)}]}},'en');
 assert.deepEqual(calls,['search_restaurants','search_restaurants']);
 assert.match(result.text,/17 minutes faster/);assert.equal(result.suggestions?.[0].spice_level,'hot');assert(result.suggestions?.[0].recommended_reason);
 assert.match(result.text,/gluten/);assert.match(result.text,/does not guarantee/);
 assert.equal(comparisonIntent('Which dish is better?'),'value');assert.equal(comparisonIntent('Which one is less spicy?'),'spice');
});
test('quantity overrun explains exact rupees and does not call a cart mutation',async()=>{
 const item={cart_item_id:'x',dish_id:'D',name:'Schezwan Fried Rice',quantity:1,price:228,spice_level:'extra_hot',restaurant_name:'Test kitchen'};
 const calls:string[]=[];
 const r=await runSimpleOrder('Make it two',undefined,async(name)=>{calls.push(name);return {items:[item],total:248,subtotal:228,delivery_fee:20,budget:300,eta_minutes:30}},'en');
 assert.deepEqual(calls,['view_cart']);for(const n of ['₹456','₹20','₹476','₹300','₹176'])assert(r?.text.includes(n),r?.text);assert.equal(r?.budgetConflict?.quantity,2);
});
const base=process.env.TEST_BASE_URL;
test('real MCP multi-turn refinement, comparison, current cards and no unconfirmed order',{skip:!base},async()=>{
 const created=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Bengaluru',diet:'veg',allergens:['peanuts'],budget:500})});assert(created.ok);
 const {token}=await created.json(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 let conversation_id:string|undefined;
 const get=(path:string)=>fetch(base+path,{headers}).then(r=>r.json());
 async function turn(message:string){
  const res=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await res.text();assert(res.ok);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;
  return {raw,events,options:events.find(e=>e.event==='suggestions')?.data??[],search:events.find(e=>e.event==='tool_start'&&e.data.name==='search_restaurants')?.data.args,preview:events.find(e=>e.event==='preview')?.data};
 }
 const hot=await turn('Find spicy vegetarian food under ₹300 within 30 minutes without peanuts');assert(hot.options.length,hot.raw);
 const mild=await turn('Make it less spicy');assert.equal(mild.search?.spice_level,'mild');assert(mild.options.every((d:any)=>d.spice_level==='mild'));
 const cheap=await turn('Find something cheaper');assert.equal(cheap.search?.spice_level,'mild');assert.equal(cheap.search?.max_eta_minutes,30);assert.equal(cheap.search?.diet,'veg');assert(cheap.search?.exclude_allergens.includes('peanuts'));
 assert(cheap.options.every((d:any)=>d.spice_level==='mild'&&d.total_price<=300&&d.eta_minutes<=30));
 if(mild.options.length)assert(cheap.search.max_price<Math.min(...mild.options.map((d:any)=>d.total_price)));
 const options=await turn('Find vegetarian food under ₹500 without peanuts');assert(options.options.length>=2,options.raw);
 const cmp=await turn('Compare the first and second');assert.equal(cmp.options.length,2,cmp.raw);assert(cmp.events.filter(e=>e.event==='tool_start').every(e=>e.data.name==='search_restaurants'));
 const thanks=await turn('Thank you');assert(!thanks.events.some(e=>e.event==='suggestion_state'&&e.data.active===false));
 const pick=await turn('Add the first one');assert(pick.preview,pick.raw);
 assert.equal(pick.preview.items[0].dish_id,cmp.options[0].dish_id);assert.equal((await get('/api/orders')).length,0);
 const stale=await turn('Add the first one');assert(!stale.preview);assert.equal((await get('/api/cart')).items.length,1);
});

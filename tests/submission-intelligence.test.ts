import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeInput} from '../apps/backend/src/input-language';
import {normalizeMealPhrases} from '../apps/backend/src/meal-phrases';
import {extractConstraints} from '../apps/backend/src/policy';
import {knownDiscovery,applyKnownDiscovery,constraintOnlyDiscovery} from '../apps/backend/src/dialogue-router';
import {unsupportedExclusion,runDiscovery} from '../apps/backend/src/genie-assistance';
import {liveConstraints,refinementArgs} from '../apps/backend/src/intelligence';
import {resolveMealAction} from '../apps/backend/src/meal-action-routing';
import {applySemanticRefinement,semanticRefinement} from '../apps/backend/src/semantic-refinement';
import {safeNarrative} from '../apps/backend/src/llm-orchestrator';
import {TurnExecution} from '../apps/backend/src/agent-execution';
import {validSearchReceipt} from '../apps/backend/src/constraint-refinement';
const normalize=(s:string)=>normalizeMealPhrases(normalizeInput(s).text);
test('independent money paraphrases are not lexical dish queries or model-dependent limits',()=>{
 for(const [q,budget] of [
  ['Find vegetarian food less than 275 rupees',275],
  ['Need a proper filling meal for less than 275 rupees',275],
  ['Food for 250 or less',250],
  ['Find me something for 180 all inclusive',180],
  ['Show Jain options not exceeding INR 240.50',240.5],
  ['Find vegetarian food no more than ₹260',260],
  ['Find food for 195 including delivery',195],
  ['Show 7 veg dishes for 280 or below',280],
  ['Find vegetarian meals no more than 750 total',750],
  ['Find veg food less than Rs. 275',275],
  ['Find veg food for Rs. 275 or less',275],
 ] as const){
  const t=normalize(q),args=knownDiscovery(t);
  assert.equal(extractConstraints([q]).max_price,budget,q);
  assert.equal(args?.max_price,budget,t);assert.equal(args?.query,undefined,t);
 }
 assert.equal(extractConstraints(['my budget is only 240 rupees']).max_price,240);
 assert.equal(extractConstraints(['no more than 30 minutes']).max_price,undefined);
 assert.equal(extractConstraints(['no more than 30 minutes']).max_eta_minutes,30);
 for(const q of ['no more than 4 dishes','less than 3 portions','no more than 5 stars','less than 2 kg','5 or less people'])
  assert.equal(extractConstraints([q]).max_price,undefined,q);
 const timed=knownDiscovery(normalize('show something veg in half an hour, max 200'));
 assert.equal(timed?.max_eta_minutes,30);assert.equal(timed?.max_price,200);
 assert.equal(knownDiscovery(normalize('show something veg less than 1.5 hours'))?.max_eta_minutes,90);
});
test('combined allergy and heat refinements retain all limits, unknown ingredients fail closed',()=>{
 const q=normalize('veg food under 250, no nuts, and not spicy');
 assert(!unsupportedExclusion(q));const args=knownDiscovery(q)!;
 assert.deepEqual(args.exclude_allergens,['peanuts','tree_nuts']);assert.equal(args.spice_level,'mild');
 const initial=liveConstraints(undefined,[],q);applyKnownDiscovery(initial.memory,args);
 const edit=normalize('milk and groundnuts avoid please');
 assert(!unsupportedExclusion(edit));assert.deepEqual(constraintOnlyDiscovery(edit),{});
 const next=liveConstraints(initial.memory,[],edit);
 assert.equal(next.hard.max_price,250);assert.deepEqual(next.hard.exclude_allergens,['milk','peanuts','tree_nuts']);
 for(const x of ['milk and ajwain avoid please','find dishes with no milk, and asafoetida','find food no peanuts or ajwain','no milk, and mild ajwain'])
  assert(unsupportedExclusion(normalize(x)),x);
});
test('new group and comparative phrasings preserve every slot without write authority',()=>{
 const q=normalize('3 of us, two starters and three mains, 800 all in'),action=resolveMealAction(q,[]);
 assert(action?.kind==='new');assert.equal(action.request.people,3);assert.deepEqual(action.request.course_quantities,{starter:2,main:3});
 assert.equal(extractConstraints([q]).max_price,800);
 for(const msg of ['3 of us, two starters and three mains, 800 all in and order it','3 of us, two starters and three mains, 800 all in without ajwain'])
  assert(!resolveMealAction(normalize(msg),[]));
 const goals=semanticRefinement('something more pocket friendly and comes sooner')!;
 assert.deepEqual([...goals],['cheaper','faster']);
 assert(!semanticRefinement('something more pocket friendly and comes sooner and add it'));
 const state=liveConstraints(undefined,[],normalize('find veg food less than 275 rupees no milk'));
 const dishes=[{dish_id:'d1',name:'Dosa',restaurant_name:'Kitchen',price:180,total_price:200,eta_minutes:30,diet:'veg',jain_friendly:false,spice_level:'medium',allergens:[],allergen_data_complete:true}];
 assert.equal(applySemanticRefinement(state.memory,goals,dishes).kind,'applied');
 const filters=refinementArgs(state.memory,state.hard,500);
 assert.equal(filters.max_price,199.99);assert.equal(filters.max_eta_minutes,29);assert.deepEqual(filters.exclude_allergens,['milk']);
});
const mkRow=(id:string,name:string)=>({restaurant_id:'r',name:'Kitchen',dish:{dish_id:id,name,diet:'veg',jain_friendly:false,allergen_data_complete:true,allergens:[],price:150,total_price:170,eta_minutes:25,spice_level:'mild'}});
test('savoury retrieval checks a bounded additional page without changing constraints',async()=>{
 const args={max_price:180,diet:'veg',exclude_allergens:['peanuts'],spice_level:'mild'};
 const graph=new TurnExecution();graph.resolve({action:'search'});
 let calls=0;
 const result=await runDiscovery('I need a filling meal',async(name,p)=>{
  assert.equal(name,'search_restaurants');graph.prepare(name,p);
  for(const [key,value] of Object.entries(args))assert.deepEqual(p[key],value);
  calls++;
  const receipt=calls===1?{results:Array.from({length:30},(_,i)=>mkRow('s'+i,'Rasmalai')),total_matches:33}:{results:[mkRow('a','Idli'),mkRow('b','Dosa'),mkRow('c','Upma')],total_matches:3};
  if(calls===2)assert.equal((p.exclude_dish_ids as string[]).length,30);
  assert(validSearchReceipt(receipt,p,{budgetPaise:50000,diet:'veg',allergens:['peanuts']}));
  graph.observe(name,p,receipt,true);return receipt;
 },'en',args,{preferMeal:true});
 assert.equal(calls,2);assert.deepEqual(result.suggestions?.map(d=>d.name),['Idli','Dosa','Upma']);
 for(const name of ['add_to_cart','place_order','preview_order'])assert.throws(()=>graph.prepare(name,{}));
});
test('narrator rejects unverified availability, wrong field values and guaranteed delivery',()=>{
 const facts={transaction:'none',options:[{name:'Masala Dosa (Large)',totalIncludingDelivery:230,eta:25},{name:'Idli',totalIncludingDelivery:180,eta:30}]};
 for(const s of ['Paneer Tikka is available.','I found Paneer Tikka.','I found three matching dishes under ₹230.','Masala Dosa is available. Paneer Tikka is also available.','Paneer Tikka costs ₹230.','I recommend Paneer Tikka.','It will definitely arrive in 25 minutes.','Masala Dosa costs ₹180 including delivery.','Masala Dosa is available and arrives in 30 minutes.'])
  assert(!safeNarrative(s,facts,'en'),s);
 assert(!safeNarrative('Paneer Tikka is available.',{transaction:'none',options:[]},'en'));
 for(const s of ['I found two matching dishes under ₹230.','Masala Dosa (Large) costs ₹230 including delivery.','Idli is available.','I recommend Masala Dosa.','This option costs ₹230 and takes about 25 minutes.','The options are available.'])
  assert(safeNarrative(s,facts,'en'),s);
});

const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated HTTP/MCP independently verifies new paraphrases and leaves cart and orders untouched',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.origin,'http://127.0.0.1:3001');
 const auth=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:[],city:'Bengaluru',budget:1000})});
 assert(auth.ok);const {token}=await auth.json();const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 async function query(message:string,tool:string,expected:Record<string,unknown>){
  const res=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message})});
  const raw=await res.text();assert(res.ok,raw);assert(!raw.includes('AI service is busy'),raw);
  const events=raw.split('\n\n').flatMap(s=>{const e=s.match(/^event: (.+)$/m),d=s.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  const calls=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(calls.length,raw);assert(calls.every(c=>c.name===tool),raw);
  for(const [key,value] of Object.entries(expected))assert.deepEqual(calls[0].args[key],value,raw);
  assert(events.some(e=>e.event==='tool_end'&&e.data.success),raw);
 }
 await query('Need a proper filling meal for less than 275 rupees','search_restaurants',{max_price:275});
 await query('Show Jain options not exceeding INR 240.50','search_restaurants',{max_price:240.5,diet:'jain'});
 await query('veg food under 250, no nuts, and not spicy','search_restaurants',{max_price:250,exclude_allergens:['peanuts','tree_nuts'],spice_level:'mild'});
 await query('3 of us, two starters and three mains, 800 all in','plan_meal',{people:3,course_quantities:{starter:2,main:3},max_price:800});
 const cart=await fetch(new URL('/api/cart',base),{headers});assert(cart.ok);assert.equal((await cart.json()).items.length,0);
 const orders=await fetch(new URL('/api/orders',base),{headers});assert(orders.ok);assert.equal((await orders.json()).length,0);
});

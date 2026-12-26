import test from 'node:test';
import assert from 'node:assert/strict';
import {setOptions,rememberPresentation,liveConstraints,activeOptions,presentedOptions,lastRecommendedOption,cheaperFollowup} from '../apps/backend/src/intelligence';
import {rememberedSelection,referenceComparison} from '../apps/backend/src/remembered-selection';
import {refreshOption} from '../apps/backend/src/dish-comparison';
import {TurnExecution} from '../apps/backend/src/agent-execution';
import {observedIntent} from '../evals/advanced/observed-intent';
import type {GenieSuggestion} from '../packages/guide/assistant';

const a:GenieSuggestion={dish_id:'paneer-real-id',name:'Paneer Tikka Salad (Large)',restaurant_id:'r1',restaurant_name:'Dragon',price:270,total_price:290,eta_minutes:26,rating:4.7,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:['milk'],allergen_data_complete:true};
const b:GenieSuggestion={...a,dish_id:'quinoa-real-id',name:'Quinoa Salad (Regular)',total_price:290,eta_minutes:29,rating:3.2};
const fresh=()=>liveConstraints(undefined,[],'').memory;
const id=(r:ReturnType<typeof rememberedSelection>)=>r?.kind==='matched'?r.option.dish_id:undefined;
const profile='profile-A';

test('failed cheaper search invalidates current options, but rechecked historical comparison persists its actual winning ID',()=>{
 const m=fresh();setOptions(m,[a,b],profile);
 m.preferences.cheaperThan=290;setOptions(m);
 assert.equal(activeOptions(m),undefined);
 assert.equal(id(rememberedSelection('Add that one to my cart.',m,profile)),undefined);
 rememberPresentation(m,[{...a,recommended_reason:'best value'},b],profile,Date.now(),true);
 const saved=liveConstraints(JSON.parse(JSON.stringify(m)),[],'Add that one to my cart.').memory;
 assert.equal(activeOptions(saved),undefined);
 assert.equal(presentedOptions(saved,profile)?.winnerId,a.dish_id);
 assert.equal(lastRecommendedOption(saved,profile)?.dish_id,a.dish_id);
 for(const q of ['Add that one to my cart.','add to cart Paneer Tikka Salad (Large)','Add your recommendation to my basket','Put your recommendation in my cart','Add the previous dish to my cart']){
  const result=rememberedSelection(q,saved,profile);
  assert.equal(id(result),a.dish_id,q);assert(result?.kind==='matched'&&result.historical,q);
 }
 assert.equal(saved.preferences.cheaperThan,290,'resolution alone cannot alter constraints');
});
test('cheaper reference uses the latest presented set, and tied prices never select arbitrarily',()=>{
 const m=fresh();setOptions(m,[a,{...b,total_price:240}],profile);
 assert.equal(id(rememberedSelection('Add the cheaper one to my cart',m,profile)),b.dish_id);
 setOptions(m,[a,b],profile);
 assert.equal(rememberedSelection('Add the cheaper one to my cart',m,profile)?.kind,'clarify');
 rememberPresentation(m,[a,b],profile,Date.now(),true);
 assert.equal(rememberedSelection('Add your recommendation',m,profile)?.kind,'clarify');
 assert.equal(lastRecommendedOption(m,profile),undefined);
});
test('pronouns refer to the last verified comparison, even if another batch is active; named references resolve by full variant',()=>{
 const m=fresh();setOptions(m,[a,b],profile);
 const c={...a,dish_id:'variant-regular',name:'Paneer Tikka Salad (Regular)'};
 setOptions(m,[c],profile);
 rememberPresentation(m,[{...b,recommended_reason:'rated higher'},a],profile,Date.now(),true);
 assert.equal(id(rememberedSelection('add that one to my cart',m,profile)),b.dish_id);
 assert.equal(id(rememberedSelection('add Paneer Tikka Salad (Large)',m,profile)),a.dish_id);
 assert.equal(id(rememberedSelection('add Paneer Tikka Salad (Regular)',m,profile)),c.dish_id);
 // Active focus from an explicit review wins over an earlier search recommendation.
 setOptions(m,[{...a,recommended_reason:'best'},b],profile);m.focus={dishId:b.dish_id,profileKey:profile,expiresAt:Date.now()+60000};
 assert.equal(id(rememberedSelection('add it',m,profile)),b.dish_id);
});
test('historical names with identical variants at different restaurants require clarification',()=>{
 const m=fresh();setOptions(m,[a],profile);setOptions(m,[{...a,dish_id:'other',restaurant_name:'Other'}],profile);setOptions(m);
 assert.equal(rememberedSelection('add to cart Paneer Tikka Salad (Large)',m,profile)?.kind,'clarify');
});
test('expired, foreign, conditional, negated, compound and ambiguous review references do not authorize a write',()=>{
 const m=fresh();setOptions(m,[a,b],profile);rememberPresentation(m,[{...a,recommended_reason:'best'},b],profile);
 assert.equal(id(rememberedSelection('add that one',m,'other-profile')),undefined);
 assert.equal(id(rememberedSelection('add your recommendation',m,profile,Date.now()+31*60000)),undefined);
 for(const q of ['do not add that one','if it is cheap add it','add that one and confirm','add that one or the other','add that one?','add two portions of it','add dish arbitrary-id to my cart','what if I add it','yes']){
  assert.equal(rememberedSelection(q,m,profile),undefined,q);
 }
 m.reviewChoice={dishIds:[a.dish_id,b.dish_id],profileKey:profile,expiresAt:Date.now()+60000};
 assert.equal(rememberedSelection('add that one',m,profile)?.kind,'clarify');
});
test('rechecking an old reference must keep original constraints, and the executor cannot add without a fresh receipt',async()=>{
 const m=fresh();setOptions(m,[a],profile);setOptions(m);
 const hard={max_price:300,max_eta_minutes:30,diet:'veg' as const,exclude_allergens:['peanuts']};
 m.preferences.spice_level='mild';m.preferences.cheaperThan=290;
 let args:Record<string,unknown>|undefined;
 const scope={...m,preferences:{...m.preferences,cheaperThan:undefined}};
 const none=await refreshOption(a,scope,hard,async(_name,query)=>{args=query;return {results:[]}});
 assert.equal(none,null);assert.equal(args?.max_price,300);assert.equal(args?.max_eta_minutes,30);
 assert.deepEqual(args?.exclude_allergens,['peanuts']);assert.equal(args?.diet,'veg');assert.equal(args?.spice_level,'mild');assert.equal(args?.dish_id,a.dish_id);
 const execution=new TurnExecution();execution.resolve({action:'select'});
 execution.prepare('view_cart',{});execution.observe('view_cart',{}, {items:[],version:1,total:0},true);
 assert.throws(()=>execution.prepare('add_to_cart',{dish_id:a.dish_id}),/not verified this turn/);
 assert.throws(()=>execution.prepare('place_order',{confirmation_id:'old'}),/outside resolved action/);
});
test('natural comparison and cheaper requests are routed explicitly, never a compound order',()=>{
 assert(referenceComparison('Which option offers the best value and why?'));
 assert(referenceComparison('Which one is cheaper?'));
 assert(!referenceComparison('Which option offers the best value and add it?'));
 assert(cheaperFollowup('Can you find a cheaper alternative?'));
 assert.equal(observedIntent(['verified_historical_selection']),'select');
 assert.equal(observedIntent(['verified_reference_recommendation']),'recommend');
});

// Live-mode route regression runs ONLY on the disposable compose stack. No
// real orders, no external provider calls in the tested multi-turn path.
const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('live-mode cheapest-search failure, historical recommendation and natural add work end to end',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const response=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:900})});
 assert(response.ok);const {token}=await response.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 const get=async(path:string)=>{const r=await fetch(new URL(path,base),{headers});assert(r.ok);return r.json()};
 let conversation_id:string|undefined;
 async function turn(message:string){
  const r=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await r.text();
  assert(r.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);
  assert(!events.some(e=>e.event==='provider_attempt'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(!tools.some(t=>t.name==='place_order'),raw);
  return {raw,events,tools,suggestions:events.find(e=>e.event==='suggestions')?.data as GenieSuggestion[]|undefined};
 }
 const start=await turn('Give me three cheapest vegetarian choices below ₹900.');
 assert((start.suggestions?.length??0)>=2,start.raw);
 const old=start.suggestions!;
 const cheaper=await turn('Can you find a cheaper alternative?');
 assert(!cheaper.suggestions?.length,cheaper.raw);
 assert.equal((await get('/api/cart')).items.length,0);
 const compare=await turn('Which option offers the best value and why?');
 assert(compare.tools.some(t=>t.name==='search_restaurants'),compare.raw);
 assert(compare.events.some(e=>e.event==='historical_suggestions'),compare.raw);
 const selected=await turn('Add that one to my cart.');
 assert(selected.tools.some(t=>t.name==='add_to_cart'),selected.raw);
 const search=selected.tools.find(t=>t.name==='search_restaurants');
 const add=selected.tools.find(t=>t.name==='add_to_cart');
 assert.equal(search?.args.dish_id,add?.args.dish_id);
 assert(old.some(d=>d.dish_id===add?.args.dish_id),selected.raw);
 const cart=await get('/api/cart');
 assert.equal(cart.items.length,1);assert.equal(cart.items[0].dish_id,add?.args.dish_id);
 assert.equal((await get('/api/orders')).length,0);
});

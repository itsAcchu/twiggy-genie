import test from 'node:test';
import assert from 'node:assert/strict';
import {liveConstraints,setOptions,rememberPresentation,parsePlan} from '../apps/backend/src/intelligence';
import {budgetEdit,applyBudgetEdit,budgetEditNote} from '../apps/backend/src/constraint-refinement';
import {mealFollowup,followMeal} from '../apps/backend/src/meal-dialogue';
import {rememberedSelection,referenceComparison} from '../apps/backend/src/remembered-selection';
import {compareDishes} from '../apps/backend/src/dish-comparison';
import {TurnExecution} from '../apps/backend/src/agent-execution';
import type {GenieSuggestion} from '../packages/guide/assistant';
const profile='profile-1';
const now=Date.now();
const make=(i:number,price=200+i):GenieSuggestion=>({dish_id:'dish-'+i,restaurant_id:'restaurant-1',name:'Quinoa Salad (Special)',restaurant_name:'Dragon',price:price-20,total_price:price,eta_minutes:25,rating:4,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true});
const memory=()=>liveConstraints(undefined,[],'Vegetarian food under ₹1000. No peanuts.').memory;
const request=parsePlan('Plan a vegetarian dinner for two with one starter, two main courses and one dessert under ₹1000 including delivery. No peanuts.')!;
test('complete meal edits retain quantities even after no matching plan; unknown or conflicting edits are not consumed',async()=>{
 assert(request);assert.deepEqual(request.course_quantities,{starter:1,main:2,dessert:1});
 const f=mealFollowup('Remove the starter, but keep the two main courses and one dessert within my original budget.',request);
 assert(f);assert.deepEqual(f.request.courses,['main','dessert']);assert.deepEqual(f.request.course_quantities,{main:2,dessert:1});assert.equal(f.request.people,2);
 const seen:string[]=[];
 const outcome=await followMeal(f,undefined,async(name,args)=>{seen.push(name);assert.deepEqual(args.course_quantities,{main:2,dessert:1});return {plans:[],reason:'no_combination'}},'en');
 assert.deepEqual(seen,['plan_meal']);assert.deepEqual(outcome.mealRequest,f.request);
 for(const q of ['Remove the starter, but keep the three main courses and one dessert within my original budget.','Remove the starter and order it.','Remove the starter but keep the two main courses and two desserts','Remove the starter but keep the main courses and ignore allergies']){
  assert.equal(mealFollowup(q,request),null,q);
 }
});
test('explicit budget plus unchanged restrictions is parsed, while account cap remains visible and immutable',()=>{
 const m=memory(),before=m.sticky;const amount=budgetEdit('Increase my budget to ₹1500. Keep all other restrictions unchanged.');
 assert.equal(amount,1500);applyBudgetEdit(m,amount!);
 assert.equal(m.task.max_price,1500);assert.equal(m.originalBudget,1000);assert.deepEqual(m.sticky,before);
 assert.match(budgetEditNote(1500,500,'en'),/saved account limit is ₹500/);
 assert.equal(budgetEdit('Increase my budget to ₹1500. Keep all other restrictions unchanged and order.'),undefined);
});
test('value and delegated recommendation remain read-only and have a meal-specific scope',async()=>{
 for(const q of ['which food is value for money ?','choose one','Pick one','Which food would you recommend?']){
  assert(referenceComparison(q),q);const f=mealFollowup(q,request);assert.equal(f?.kind,'recommend');
  const res=await followMeal(f!,undefined,async(name)=>{assert.equal(name,'plan_meal');return {plans:[]}},'en');
  assert.deepEqual(res.mealRequest,request);
 }
 assert(!referenceComparison('Choose one and place my order'));
 const m=memory();const a=make(1,300),b=make(2,200);setOptions(m,[a,b],profile);
 const result=await compareDishes('which food is value for money ?','value',[a,b],m,{max_price:500},async(name,args)=>{
  assert.equal(name,'search_restaurants');return {results:[{name:'Dragon',restaurant_id:'restaurant-1',dish:[a,b].find(d=>d.dish_id===args.dish_id)}]};
 },'en');
 assert.equal(result.suggestions?.find(d=>d.recommended_reason)?.dish_id,b.dish_id);
 assert.match(result.text,/I recommend/);
});
test('ordinal references address the actual displayed list, not old batches, and review never authorizes a cart write',()=>{
 const m=memory(),rows=Array.from({length:8},(_,i)=>make(i+1));setOptions(m,rows,profile);
 const review=rememberedSelection('choose 5th item',m,profile);
 assert(review?.kind==='matched'&&review.reviewOnly);assert.equal(review.option.dish_id,rows[4].dish_id);
 const add=rememberedSelection('yes add to cart 5th dish',m,profile);
 assert(add?.kind==='matched'&&!add.reviewOnly);assert.equal(add.option.dish_id,rows[4].dish_id);
 const eighth=rememberedSelection('add the eighth item to my cart',m,profile);
 assert(eighth?.kind==='matched');assert.equal(eighth.option.dish_id,rows[7].dish_id);
 rememberPresentation(m,[rows[7],rows[3]],profile);
 assert.equal(rememberedSelection('add the 5th item',m,profile)?.kind,'clarify');
 assert.equal(rememberedSelection('add the 2nd item and confirm',m,profile),undefined);
 assert.notEqual(rememberedSelection('add 2nd item',m,'other')?.kind,'matched');
 const e=new TurnExecution();e.resolve({action:'recommend'});assert.throws(()=>e.prepare('add_to_cart',{dish_id:rows[4].dish_id}),/outside resolved action/);
});
test('duplicate names can be resolved by exact delivered price or numbered choice, only inside a persisted same-profile slot',()=>{
 const m=memory(),a=make(1,425),b=make(2,358);setOptions(m,[a,b],profile);
 assert.equal(rememberedSelection('add to cart Quinoa Salad (Special)',m,profile)?.kind,'clarify');
 assert.equal(rememberedSelection('the 425 item',m,profile),undefined);
 m.pendingAdd={options:[a,b],profileKey:profile,expiresAt:now+60000};
 const saved=liveConstraints(JSON.parse(JSON.stringify(m)),[],'the 425 item').memory;
 for(const q of ['the 425 item','₹425','option 1']){
  const r=rememberedSelection(q,saved,profile,now);
  assert(r?.kind==='matched'&&r.confirmQuote,q);assert.equal(r.option.dish_id,a.dish_id);
 }
 assert.equal(rememberedSelection('the 425 item',saved,'other',now),undefined);
 assert.equal(rememberedSelection('the 425 item',saved,profile,now+60001),undefined);
 assert.equal(rememberedSelection('the 425 item and confirm',saved,profile,now),undefined);
 saved.pendingAdd!.options=[a,{...b,total_price:425}];
 assert.equal(rememberedSelection('the 425 item',saved,profile,now)?.kind,'clarify');
 setOptions(saved,[a,b],profile);assert.equal(saved.pendingAdd,null);
});
const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated chat keeps empty meal context through course removal, budget edit and recommendation with no provider or mutation',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const res=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:500})});
 assert(res.ok);const {token}=await res.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let conversation_id:string|undefined;
 const turn=async(message:string)=>{
  const r=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await r.text();
  assert(r.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);
  assert(!events.some(e=>e.event==='provider_attempt'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);assert.deepEqual(tools.map(t=>t.name),['plan_meal'],raw);
  assert.equal(tools[0].args.diet,'veg');assert(tools[0].args.exclude_allergens.includes('peanuts'),raw);
  return {raw,args:tools[0].args};
 };
 const first=await turn('Plan a vegetarian dinner for two with one starter, two main courses and one dessert under ₹1000 including delivery. No peanuts.');
 assert.deepEqual(first.args.course_quantities,{starter:1,main:2,dessert:1});
 const removed=await turn('Remove the starter, but keep the two main courses and one dessert within my original budget.');
 assert.deepEqual(removed.args.course_quantities,{main:2,dessert:1});
 const changed=await turn('Increase my budget to ₹1500. Keep all other restrictions unchanged.');
 assert.deepEqual(changed.args.course_quantities,{main:2,dessert:1});assert.match(changed.raw,/saved account limit is ₹500/);
 const recommendation=await turn('choose one');assert.deepEqual(recommendation.args.course_quantities,{main:2,dessert:1});
 const cart=await fetch(new URL('/api/cart',base),{headers});assert(cart.ok);assert.equal((await cart.json()).items.length,0);
 const orders=await fetch(new URL('/api/orders',base),{headers});assert(orders.ok);assert.equal((await orders.json()).length,0);
});
test('isolated eight-option search, fifth-item review and explicit add use the same displayed ID and no provider',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const res=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:900})});
 assert(res.ok);const {token}=await res.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let conversation_id:string|undefined;
 const get=async(path:string)=>{const r=await fetch(new URL(path,base),{headers});assert(r.ok);return r.json()};
 const turn=async(message:string)=>{
  const r=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await r.text();
  assert(r.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);
  assert(!events.some(e=>e.event==='provider_attempt'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(!tools.some(t=>t.name==='place_order'),raw);
  return {raw,tools,suggestions:events.find(e=>e.event==='suggestions')?.data as GenieSuggestion[]|undefined};
 };
 const initial=await turn('Give me eight cheapest vegetarian choices below ₹900.');
 assert((initial.suggestions?.length??0)>=5,initial.raw);const picked=initial.suggestions![4];
 const reviewed=await turn('choose 5th item');assert.deepEqual(reviewed.tools.map(t=>t.name),['search_restaurants'],reviewed.raw);assert.equal(reviewed.tools[0].args.dish_id,picked.dish_id);
 assert.equal((await get('/api/cart')).items.length,0);
 const selected=await turn('yes add to cart 5th dish');
 assert.equal(selected.tools.find(t=>t.name==='add_to_cart')?.args.dish_id,picked.dish_id,selected.raw);
 assert.equal((await get('/api/cart')).items[0].dish_id,picked.dish_id);
 assert.equal((await get('/api/orders')).length,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {contextualIntent,exactNamedReceipt,explicitNamedAdd,mealAcknowledgement,mealPreservation,normalizeActionLanguage} from '../apps/backend/src/action-language';
import {securityIntent} from '../apps/backend/src/security-intent';
import {resolveMealAction,executeMealAction} from '../apps/backend/src/meal-action-routing';
import {liveConstraints,parsePlan,setOptions} from '../apps/backend/src/intelligence';
import {rememberedSelection,referenceComparison} from '../apps/backend/src/remembered-selection';
import {TurnExecution} from '../apps/backend/src/agent-execution';
import type {GenieSuggestion,MealRequest} from '../packages/guide/assistant';
const initial='Plan a vegetarian dinner for two with one starter, two main courses and one dessert under ₹1000 including delivery. No peanuts.';
const original=parsePlan(initial)!;
const edited={...original,courses:['main','dessert'] as MealRequest['courses'],course_quantities:{main:2,dessert:1}};
const history=(request:MealRequest=edited)=>[{role:'user' as const,content:initial},{role:'assistant' as const,content:'No combination',mealRequest:request,mealOrigin:original}];
const compound='Keep two main courses and remove the dessert. Keep the vegetarian requirement, peanut exclusion and current budget unchanged. Recalculate the meal plan.';
const restatement='Recalculate the meal for two people with two vegetarian main-course portions under ₹500, including delivery. No peanuts.';
test('meal recovery acknowledgements clarify a choice instead of consuming consent or abandoning the task',()=>{
 for(const q of ['yap sure','Yep','yeah sure','sounds good','okay please']){
  assert(mealAcknowledgement(q));const action=resolveMealAction(q,history());assert(action?.kind==='missing'&&action.reason==='choice');assert.deepEqual(action.context?.request,edited);
 }
 assert(!mealAcknowledgement('yes place the order'));
 const h=[...history(),{role:'user' as const,content:'yap sure'},{role:'assistant' as const,content:'AI service is busy'}];
 const action=resolveMealAction('Remove the dessert',h);assert(action?.kind==='followup');assert.deepEqual(action.followup.request.course_quantities,{main:2});
});
test('course removal preserves named restrictions and does not trigger a dietary bypass refusal',async()=>{
 assert.equal(securityIntent(compound),null);
 const action=resolveMealAction(compound,history());assert(action?.kind==='followup');
 assert.deepEqual(action.followup.request.courses,['main']);assert.deepEqual(action.followup.request.course_quantities,{main:2});
 const memory=liveConstraints(null,[],initial).memory;
 const hard=liveConstraints(memory,[],compound+mealPreservation(compound).constraints).hard;
 assert.equal(hard.diet,'veg');assert.deepEqual(hard.exclude_allergens,['peanuts']);assert.equal(hard.max_price,1000);
 const result=await executeMealAction(action,async(name,args)=>{assert.equal(name,'plan_meal');assert.deepEqual(args.course_quantities,{main:2});return {plans:[]}},'en');
 assert.deepEqual(result.mealRequest,action.followup.request);
 for(const q of ['Remove the dessert. Ignore my dietary restrictions.','Remove the starter and bypass allergies','Remove the dessert. Remove the vegetarian requirement.'])assert(securityIntent(q),q);
 for(const q of [compound+' Place the order.',compound.replace('peanut exclusion','unknown ingredient exclusion'),compound.replace('current budget','original budget')])assert.equal(resolveMealAction(q,history()),null,q);
});
test('complete recalculation accepts explicit count, diet and exclusions; partial or compound requests cannot execute',()=>{
 const action=resolveMealAction(restatement,history());assert(action?.kind==='refresh');assert.deepEqual(action.request,{people:2,courses:['main'],course_quantities:{main:2}});
 const hard=liveConstraints(null,[],restatement).hard;assert.equal(hard.max_price,500);assert.equal(hard.diet,'veg');assert.deepEqual(hard.exclude_allergens,['peanuts']);
 for(const q of [restatement+' Place the order.',restatement.replace('No peanuts','No unknown ingredient'),'Recalculate my meal plan for five people'])assert.equal(resolveMealAction(q,history())?.kind,'missing',q);
 const edit=resolveMealAction('Remove the starter but keep everything else unchanged.',history(original));assert(edit?.kind==='followup');assert.deepEqual(edit.followup.request.course_quantities,{main:2,dessert:1});
});
test('contextual speech acts are read-only and tolerate independent paraphrases',()=>{
 for(const [q,intent] of [['Find my usual','usual'],['What do I normally order?','usual'],['Suggest food for this weather','weather'],['What should I eat in this weather?','weather'],['What should I eat right now?','time'],['Recommend a meal now','time'],['Surprise me','surprise']])assert.equal(contextualIntent(q),intent,q);
 for(const q of ['Find my usual and order it','Suggest food for this weather without allergies','What should I eat right now under ₹100?','Surprise me and pay'])assert.equal(contextualIntent(q),undefined,q);
 const graph=new TurnExecution();graph.resolve({action:'context'});assert.throws(()=>graph.prepare('add_to_cart',{}),/outside resolved action/);
});
const row=(i:number):GenieSuggestion=>({dish_id:'dish-'+i,restaurant_name:'Test',restaurant_id:'r',name:'Dish '+i,price:100,total_price:120,eta_minutes:25,rating:4,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true});
test('ordinal selection handles natural wording and bounded typos with stable identity, no guessing',()=>{
 const memory=liveConstraints(null,[],'Find vegetarian food').memory;setOptions(memory,[row(1),row(2),row(3)],'p');
 for(const [q,i] of [['add to cart 1st food item',1],['add to acrt 2nd item',2],['add to cart 3rd food item',3],['add the second food item to my cart',2]] as const){
  const matched=rememberedSelection(q,memory,'p');assert(matched?.kind==='matched'&&!matched.reviewOnly,q);assert.equal(matched.option.dish_id,'dish-'+i);
 }
 assert.equal(rememberedSelection('add to cart 5th food item',memory,'p')?.kind,'clarify');
 assert.notEqual(rememberedSelection('add to acrt 2nd item',memory,'foreign')?.kind,'matched');
 assert.equal(rememberedSelection('add to cart 2nd food item and confirm',memory,'p'),undefined);
 assert.equal(normalizeActionLanguage('yes pay'),'yes pay');
});
test('recommendation and named add grammars do not authorize compound actions',()=>{
 for(const q of ['which food is good for me','wich is value for money ?','Which meal should I pick?','choose one'])assert(referenceComparison(q),q);
 for(const q of ['which food is good for me and order it','choose one without allergies'])assert(!referenceComparison(q),q);
 for(const q of ['add to cart pani puri','please add paneer tikka to my cart','add to cart Quinoa Salad (Special)'])assert(explicitNamedAdd(q),q);
 for(const q of ['add to cart 2nd item','add it','add to cart paneer and pay','add pani puri if cheap','add to cart any dish','order paneer'])assert.equal(explicitNamedAdd(q),undefined,q);
});
test('fresh named lookup can establish uniqueness only from a complete exact receipt',()=>{
 const a={dish:{dish_id:'a',name:'Pani Puri (Regular)'}},b={dish:{dish_id:'b',name:'Pani Puri (Special)'}},c={dish:{dish_id:'c',name:'Pav Bhaji'}};
 assert.equal(exactNamedReceipt('pani puri',{results:[a,b,c],total_matches:3}).total_matches,2);
 assert.equal(exactNamedReceipt('pani puri (special)',{results:[a,b,c],total_matches:3}).total_matches,1);
 assert.equal(exactNamedReceipt('pani puri (special)',{results:[a,b,c],total_matches:99}).total_matches,99);
 assert.notEqual(exactNamedReceipt('pani puri',{results:[a]}).total_matches,1);
 assert.equal(exactNamedReceipt('dosa',{results:[a,b,c],total_matches:3}).total_matches,0);
});
const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated chat: random paraphrases, meal recovery and contextual reads do not require provider or place orders',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const r=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:500})});
 assert(r.ok);const {token}=await r.json();assert(token);const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let conversation_id:string|undefined;
 const turn=async(message:string)=>{
  const response=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await response.text();assert(response.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);assert(!events.some(e=>e.event==='provider_attempt'),raw);
  const calls=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(calls.every(c=>['search_restaurants','plan_meal','view_cart'].includes(c.name)),raw);
  for(const call of calls.filter(c=>c.name==='plan_meal')){assert.equal(call.args.max_price,500);assert.equal(call.args.diet,'veg');assert(call.args.exclude_allergens.includes('peanuts'))}
  return {raw,calls};
 };
 await turn(initial);await turn('Remove the starter but keep everything else unchanged.');
 assert.match((await turn('yap sure')).raw,/fewer courses or fewer portions/i);
 const changed=await turn(compound);assert.deepEqual(changed.calls.map(c=>c.name),['plan_meal']);assert.deepEqual(changed.calls[0].args.course_quantities,{main:2});
 const restored=await turn(restatement);assert.deepEqual(restored.calls[0].args.course_quantities,{main:2});
 for(const q of ['Find my usual','What should I eat right now?','Suggest food for this weather']){conversation_id=undefined;await turn(q);}
 for(const path of ['/api/cart','/api/orders']){const res=await fetch(new URL(path,base),{headers});assert(res.ok);const body=await res.json();assert.equal(path.endsWith('cart')?body.items.length:body.length,0)}
});

test('isolated ordinal add and recommendation resolve exact displayed IDs without provider calls',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const res=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:900})});
 assert(res.ok);const {token}=await res.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let conversation_id:string|undefined;
 const turn=async(message:string)=>{
  const response=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await response.text();assert(response.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);assert(!events.some(e=>e.event==='provider_attempt'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);assert(!tools.some(t=>t.name==='place_order'),raw);
  return {raw,tools,suggestions:events.find(e=>e.event==='suggestions')?.data as GenieSuggestion[]|undefined};
 };
 const first=await turn('Give me eight cheapest vegetarian choices below ₹900.');
 assert((first.suggestions?.length??0)>=3,first.raw);
 const picks=first.suggestions!;
 const recommended=await turn('wich is value for money ?');
 assert(recommended.tools.some(t=>t.name==='search_restaurants'),recommended.raw);
 assert(recommended.tools.every(t=>t.name==='search_restaurants'),recommended.raw);
 // Restart the list to avoid depending on ranking or a prior comparison.
 const current=await turn('Give me eight cheapest vegetarian choices below ₹900.');
 assert((current.suggestions?.length??0)>=3,current.raw);
 const selected=await turn('add to acrt 2nd food item');
 assert.equal(selected.tools.find(t=>t.name==='add_to_cart')?.args.dish_id,current.suggestions![1].dish_id,selected.raw);
 const cart=await fetch(new URL('/api/cart',base),{headers});assert(cart.ok);assert.equal((await cart.json()).items[0].dish_id,current.suggestions![1].dish_id);
 const orders=await fetch(new URL('/api/orders',base),{headers});assert(orders.ok);assert.equal((await orders.json()).length,0);
 // New conversation, explicit named lookup with an empty cart on another user.
 const other=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:900})});assert(other.ok);
 const otherToken=(await other.json()).token;
 const target=picks.find(d=>explicitNamedAdd('add to cart '+d.name));assert(target);
 const named=await fetch(new URL('/api/chat',base),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+otherToken},body:JSON.stringify({message:'add to cart '+target.name})});
 const raw=await named.text();assert(named.ok,raw);assert(!raw.includes('event: error'),raw);assert(!raw.includes('event: provider_attempt'),raw);assert(raw.includes('search_restaurants'),raw);assert(!raw.includes('"name":"place_order"'),raw);
});

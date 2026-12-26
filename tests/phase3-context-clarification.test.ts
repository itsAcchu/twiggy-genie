import {test} from 'node:test';
import assert from 'node:assert/strict';
import {groupClarification,groupSlots,groupQuestion} from '../apps/backend/src/group-clarification';
import {liveConstraints,pendingDecision,offerDecision,refinementArgs,mergeConstraints} from '../apps/backend/src/intelligence';
import {contextualBudgetEdit,applyBudgetEdit} from '../apps/backend/src/constraint-refinement';
import {resolveClarification,clarificationQuestion} from '../apps/backend/src/live-dialogue';
import {conversationGoal} from '../apps/backend/src/conversation-goal';
import {observedIntent} from '../evals/advanced/observed-intent';
import {allergenBlock} from '../packages/guide/allergen-policy';
const profile='test-profile';
const initial=()=>liveConstraints(null,[],'Find vegetarian food within ₹500 and 30 minutes, without peanuts').memory;
const reload=(m:ReturnType<typeof initial>)=>liveConstraints(JSON.parse(JSON.stringify(m)),[],'').memory;
test('group invitation asks for people, diet and allergies one at a time across persistence',()=>{
 for(const opening of ["I'm ordering for a guest","I'm ordering for someone else","I'm ordering for my colleagues"]){
  const m=initial();assert.equal(groupClarification(m,opening,profile),'ask',opening);
  assert.equal(groupClarification(m,"we're three",profile),'ask');assert.equal(m.decision?.groupPeople,3);
 }
 let m=initial();
 assert.equal(groupClarification(m,"I'm ordering for my friends",profile),'ask');
 assert.match(groupQuestion(m.decision!,'en'),/How many people/);
 m=reload(m);assert.equal(groupClarification(m,'three of us',profile),'ask');
 assert.equal(m.decision?.groupPeople,3);assert.match(groupQuestion(m.decision!,'en'),/common dietary/);
 m=reload(m);assert.equal(groupClarification(m,'They only eat vegetarian food',profile),'ask');
 assert.equal(m.decision?.groupDietKnown,true);assert.match(groupQuestion(m.decision!,'en'),/allergy/);
 m=reload(m);assert.equal(groupClarification(m,'They avoid milk and peanuts',profile),'search');
 assert.equal(m.decision,null);assert.equal(m.preferences.quantity,3);
 const args=refinementArgs(m,mergeConstraints(m.task,m.sticky),900);
 assert.equal(args.quantity,3);assert.equal(args.max_price,500);assert.equal(args.max_eta_minutes,30);assert.equal(args.diet,'veg');
 assert.deepEqual(new Set(args.exclude_allergens as string[]),new Set(['milk','peanuts']));
});
test('complete group answers retain all requirements; no extra allergies never clears existing exclusions',()=>{
 const m=initial();
 assert.equal(groupClarification(m,'Make it suitable for everyone',profile),'ask');
 assert.equal(groupClarification(m,'4 people, Jain, no additional allergies',profile),'search');
 assert.equal(m.preferences.quantity,4);assert.equal(m.task.diet,'jain');assert.deepEqual(m.task.exclude_allergens,['peanuts']);
 assert.deepEqual(groupSlots('They only eat vegetarian food and skip anything with peanuts'),{people:undefined,diet:'veg',dietKnown:true,allergiesKnown:true,allergens:['peanuts']});
});
test('unknown qualifiers, conflicting dietary declarations and compound actions do not fill slots',()=>{
 for(const text of ['3 people, vegan', '3 people, vegetarian and nonveg', '3 people, vegetarian, no allergies, add it','3 people and 5 people','7 people','vegetarian and without ajwain','no allergies and no peanuts','3 people with two different dishes'])assert.equal(groupSlots(text),undefined,text);
 const m=initial();assert.equal(groupClarification(m,'Plan a meal for my friends',profile),'ask');
 assert.equal(groupClarification(m,'3 people and two different dishes',profile),'ask');
 assert.equal(m.decision?.groupNeedsRestatement,true);assert.equal(groupClarification(m,'vegetarian',profile),'ask');
 assert.equal(groupClarification(m,'3 people, vegetarian, no allergies',profile),'search');
});
test('unverified exclusion cannot be erased by a later affirmative or no allergies answer',()=>{
 const m=initial();groupClarification(m,"I'm ordering for my guests",profile);
 assert.equal(groupClarification(m,'3 people, vegetarian, without ajwain',profile),'ask');
 assert.equal(m.decision?.groupBlocked,true);
 assert.equal(groupClarification(m,'3 people, vegetarian, no allergies',profile),'ask');
 assert.equal(m.decision?.groupBlocked,true);assert.equal(m.preferences.quantity,undefined);
 assert.equal(groupClarification(m,'cancel group search',profile),'declined');assert.equal(m.decision,null);
 assert.deepEqual(m.task.exclude_allergens,['peanuts']);
});
test('stale and foreign group slots cannot start a search or carry old people forward',()=>{
 const m=initial();groupClarification(m,"I'm ordering for my friends",profile,100);
 groupClarification(m,'3 people',profile,101);
 assert.equal(groupClarification(m,'vegetarian, no allergies',profile,400000),'ask');assert.equal(m.decision?.groupPeople,undefined);
 assert.equal(groupClarification(m,'2 people, vegetarian, no allergies','other',400001),'ask');assert.equal(m.decision?.groupPeople,undefined);
});
test('ambiguous any, yes and price changes cannot accept recovery or switch an unselected field',()=>{
 const m=initial();m.preferences.spice_level='hot';
 offerDecision(m,profile,'clarify_constraint');
 assert.equal(resolveClarification(m,pendingDecision(m,profile)!,'any',profile),'ask');
 assert.equal(m.preferences.spice_level,'hot');
 assert.equal(resolveClarification(m,pendingDecision(m,profile)!,'budget',profile),'other');
 offerDecision(m,profile,'restore_price');
 assert.equal(resolveClarification(m,pendingDecision(m,profile)!,'spice',profile),'other');
 offerDecision(m,profile,'clarify_change');
 assert.equal(resolveClarification(m,pendingDecision(m,profile)!,'yes',profile),'ask');
 assert.equal(resolveClarification(m,pendingDecision(m,profile)!,'budget',profile),'ask');
 assert.equal(m.decision?.kind,'clarify_budget');assert.match(clarificationQuestion(m.decision!,'en'),/budget in rupees/);
 assert.equal(resolveClarification(m,pendingDecision(m,profile)!,'650',profile),'search');
 assert.equal(m.task.max_price,650);assert.equal(m.task.max_eta_minutes,30);assert.deepEqual(m.task.exclude_allergens,['peanuts']);
 assert.equal(refinementArgs(m,mergeConstraints(m.task,m.sticky),600).max_price,600);
});
test('contextual currency edit is explicit, atomic and capped; no unit or compound action is consumed',()=>{
 assert.equal(contextualBudgetEdit('Actually, make it ₹500'),500);
 assert.equal(contextualBudgetEdit('Make it 500 rupees'),500);
 for(const text of ['make it 500','make it ₹500 and add it','make it ₹0','make it ₹500 per person'])assert.equal(contextualBudgetEdit(text),undefined,text);
 const m=initial();applyBudgetEdit(m,750);assert.equal(m.task.max_eta_minutes,30);assert.equal(m.task.diet,'veg');
 assert.equal(refinementArgs(m,mergeConstraints(m.task,m.sticky),600).max_price,600);
});
test('cuisine slot accepts specific cuisine but never misinterprets a compound action',()=>{
 const m=initial();m.preferences.query='dosa';m.preferences.dish_name_only=true;
 offerDecision(m,profile,'clarify_cuisine');
 assert.equal(resolveClarification(m,pendingDecision(m,profile)!,'South Indian and add it',profile),'other');
 assert.equal(resolveClarification(m,pendingDecision(m,profile)!,'South Indian','foreign'),'other');
 assert.equal(resolveClarification(m,pendingDecision(m,profile)!,'South Indian',profile),'search');
 assert.equal(m.preferences.cuisine,'south indian');assert.equal(m.preferences.query,undefined);assert.equal(m.preferences.dish_name_only,undefined);
 assert.deepEqual(m.task.exclude_allergens,['peanuts']);
});
test('delegating a recommendation means search only; telemetry reports actual clarification or search',()=>{
 assert.deepEqual(conversationGoal('You decide for me.'),{kind:'pick'});
 assert.equal(conversationGoal('You decide for me and order it.'),undefined);
 assert.equal(observedIntent(['verified_group_clarification']),'clarify');
 assert.equal(observedIntent(['verified_group_search']),'search');
 assert.equal(observedIntent(['llm_clarification_resolved']),'search');
});
// Account exclusions are enforced by the authenticated commerce profile.
// Only extra conversation exclusions need to appear in MCP arguments.
function assertSearchReceipts(events:{event:string;data:any}[],exclusions:string[],raw:string){
 const searches=events.filter(e=>e.event==='tool_start'&&e.data.name==='search_restaurants');
 const receipts=events.filter(e=>e.event==='tool_end'&&e.data.name==='search_restaurants');
 assert.equal(receipts.length,searches.length,raw);
 let rows=0;
 for(const {data} of receipts){
  assert.equal(data.success,true,raw);
  assert(Array.isArray(data.result?.results),raw);
  for(const {dish} of data.result.results){
   assert.equal(dish.diet,'veg',raw);
   assert(Array.isArray(dish.allergens),raw);
   assert.equal(dish.allergen_data_complete,true,raw);
   assert.equal(allergenBlock(exclusions,dish.allergens,dish.allergen_data_complete),null,raw);
   rows++;
  }
 }
 return rows;
}
async function savedProfile(base:URL,headers:Record<string,string>){
 const r=await fetch(new URL('/api/profile',base),{headers});assert(r.ok);
 const profile=await r.json();
 assert.equal(profile.diet,'veg');assert.deepEqual(profile.allergens,['peanuts']);
 return profile;
}
test('search receipt assertions distinguish account and chat allergy exclusions and reject unsafe rows',()=>{
 const start={event:'tool_start',data:{name:'search_restaurants',args:{exclude_allergens:['milk']}}};
 const receipt=(allergens:string[],complete=true,diet='veg')=>({event:'tool_end',data:{name:'search_restaurants',success:true,result:{results:[{dish:{diet,allergens,allergen_data_complete:complete}}]}}});
 assert.equal(assertSearchReceipts([start,receipt(['gluten'])],['peanuts','milk'],'safe fixture'),1);
 for(const unsafe of [receipt(['peanut']),receipt(['dairy']),receipt([],false),receipt([],true,'nonveg')]){
  assert.throws(()=>assertSearchReceipts([start,unsafe],['peanuts','milk'],'unsafe fixture'));
 }
 assert.throws(()=>assertSearchReceipts([start],['peanuts','milk'],'missing receipt'));
});
const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('live group clarification survives turns and searches one portion per person without provider or writes',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const res=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:900})});
 assert(res.ok);const {token}=await res.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 const before=await savedProfile(base,headers);
 let conversation_id:string|undefined;
 async function turn(message:string){
  const r=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await r.text();
  assert(r.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);
  assert(!events.some(e=>e.event==='provider_attempt'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(tools.every(t=>t.name==='search_restaurants'),raw);
  return {raw,tools,events,question:events.find(e=>e.event==='clarification')?.data};
 }
 const start=await turn("I'm ordering for my friends");assert.equal(start.question?.kind,'clarify_group',start.raw);assert.equal(start.tools.length,0);
 const count=await turn('3 people');assert.equal(count.question?.people,3,count.raw);assert.equal(count.tools.length,0);
 const diet=await turn('They only eat vegetarian food');assert.equal(diet.question?.dietKnown,true,diet.raw);assert.equal(diet.tools.length,0);
 const yes=await turn('yes');assert.equal(yes.question?.kind,'clarify_group',yes.raw);assert.equal(yes.tools.length,0);
 const final=await turn('No additional allergies');const query=final.tools[0]?.args;assert(query,final.raw);assert.equal(query.quantity,3);assert(query.max_price<=900);assert.equal(query.diet,'veg');assertSearchReceipts(final.events,before.allergens,final.raw);
 assert.deepEqual(await savedProfile(base,headers),before);
 const cart=await fetch(new URL('/api/cart',base),{headers});assert(cart.ok);assert.equal((await cart.json()).items.length,0);
 const orders=await fetch(new URL('/api/orders',base),{headers});assert(orders.ok);assert.equal((await orders.json()).length,0);
});

test('live change-of-mind clarification, bare budget answer and explicit currency edit preserve constraints without writes',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const res=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:900})});
 assert(res.ok);const {token}=await res.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 const before=await savedProfile(base,headers);
 let conversation_id:string|undefined;
 async function turn(message:string){
  const r=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await r.text();
  assert(r.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);
  assert(!events.some(e=>e.event==='provider_attempt'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(tools.every(t=>t.name==='search_restaurants'),raw);
  return {raw,tools,events,question:events.find(e=>e.event==='clarification')?.data};
 }
 const start=await turn('Give me three cheapest vegetarian choices below ₹900, without milk.');assert(start.tools.length,start.raw);
 const change=await turn('I changed my mind.');assert.equal(change.question?.kind,'clarify_change',change.raw);assert.equal(change.tools.length,0);
 const ack=await turn('Any');assert.equal(ack.question?.kind,'clarify_change',ack.raw);assert.equal(ack.tools.length,0);
 const field=await turn('Budget');assert.equal(field.question?.kind,'clarify_budget',field.raw);assert.equal(field.tools.length,0);
 const amount=await turn('600');assert.equal(amount.tools[0]?.args.max_price,600,amount.raw);
 const edit=await turn('Actually, make it ₹500');assert.equal(edit.tools[0]?.args.max_price,500,edit.raw);assert.equal(edit.tools[0]?.args.diet,'veg');
 // The explicit milk restriction must survive both kinds of budget edit.
 let checkedRows=0;
 for(const step of [start,amount,edit]){
  assert(step.tools.length,step.raw);
  for(const tool of step.tools){
   assert(Array.isArray(tool.args.exclude_allergens),step.raw);
   assert(tool.args.exclude_allergens.includes('milk'),step.raw);
  }
  checkedRows+=assertSearchReceipts(step.events,[...before.allergens,'milk'],step.raw);
 }
 // The seeded evaluation catalogue, at its fixed service time, must provide
 // positive evidence too: an empty search alone cannot prove row filtering.
 assert(checkedRows>0,'Expected at least one safe result across the three searches');
 assert.deepEqual(await savedProfile(base,headers),before);
 const cart=await fetch(new URL('/api/cart',base),{headers});assert(cart.ok);assert.equal((await cart.json()).items.length,0);
 const orders=await fetch(new URL('/api/orders',base),{headers});assert(orders.ok);assert.equal((await orders.json()).length,0);
});

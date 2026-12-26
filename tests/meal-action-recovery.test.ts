import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveMealAction,executeMealAction,mealContext} from '../apps/backend/src/meal-action-routing';
import {mealRefreshIntent,activeMealTurn,memoryRecallRequest,mealRoutingEnabled} from '../apps/backend/src/conversation-routing';
import {parsePlan,liveConstraints} from '../apps/backend/src/intelligence';
import {TurnExecution} from '../apps/backend/src/agent-execution';
import type {MealRequest,MealPlan} from '../packages/guide/assistant';

const initial='Plan a vegetarian dinner for two with one starter, two main courses and one dessert under ₹1000 including delivery. No peanuts.';
const original=parsePlan(initial)!;
type Turn={role:'user'|'assistant';content:string;mealRequest?:MealRequest;mealOrigin?:MealRequest;plans?:MealPlan[]};
const user=(content:string):Turn=>({role:'user',content});
const reply=(content:string,mealRequest?:MealRequest,mealOrigin?:MealRequest):Turn=>({role:'assistant',content,mealRequest,mealOrigin});
const empty=[user(initial),reply('No combination',original)] as Turn[];

test('read-only meal routing does not require a configured provider in live-intended production',()=>{
 assert(mealRoutingEnabled(false,{NODE_ENV:'production',GENIE_AGENT_MODE:'llm'}));
 assert(!mealRoutingEnabled(false,{NODE_ENV:'production',GENIE_AGENT_MODE:'offline'}));
 assert(!mealRoutingEnabled(false,{NODE_ENV:'test',GENIE_AGENT_MODE:'offline'}));
 assert(mealRoutingEnabled(true,{NODE_ENV:'test'}));
});
test('compositional refresh grammar identifies action, meal reference and preservation clauses',()=>{
 for(const query of [
  'Recalculate my original dinner plan.',
  'Recalculate my original dinner plan using the same courses, quantities and dietary restrictions.',
  'Could you rerun my meal plan with the same constraints?',
  'Refresh the last meal quote',
  'Replan the dinner again',
  'Please recheck my current meal plan, keeping all other restrictions unchanged.',
  'Plan my meal again',
  'Try again',
 ]){
  assert(mealRefreshIntent(query),query);
  const action=resolveMealAction(query,empty);
  assert(action?.kind==='refresh',query);assert.deepEqual(action.request,original,query);
 }
 assert.equal(resolveMealAction('Try again',[]),null);
 assert(!memoryRecallRequest('Recalculate my original dinner plan.'));
 assert(memoryRecallRequest('What was my original budget?'));
});

test('recover an empty meal request across legacy misrouted recall and provider-busy retries, but not its quote',()=>{
 const history:Turn[]=[user(initial),{...reply('old quote',original),plans:[{} as MealPlan]},
  user('Recalculate my original dinner plan.'),reply('Original chat budget: ₹1000'),
  user('Recalculate my original dinner plan using the same courses, quantities and dietary restrictions.'),reply('AI service is busy')];
 assert.equal(activeMealTurn(history),undefined);
 const ctx=mealContext(history);assert(ctx);assert.deepEqual(ctx.request,original);assert.deepEqual(ctx.origin,original);assert.equal(ctx.plans,undefined);
 const action=resolveMealAction('Recalculate my original dinner plan.',history);
 assert(action?.kind==='refresh');assert.deepEqual(action.request,original);
 for(const request of ['Find dosa','Add meal plan 1 to my cart','Pay for this order','What was my original budget and place my order?']){
  const unrelated=[...empty,user(request),reply('Done')];
  assert.equal(mealContext(unrelated),undefined,request);
  assert.equal(resolveMealAction('Recalculate my original dinner plan.',unrelated)?.kind,'missing');
 }
});

test('original and latest requests differ after course edits; original metadata survives history truncation',()=>{
 const change=resolveMealAction('Remove the starter, but keep the two main courses and one dessert within my original budget.',empty);
 assert(change?.kind==='followup');assert.deepEqual(change.followup.request.course_quantities,{main:2,dessert:1});
 const history=[user('Remove the starter'),reply('No combination',change.followup.request,original)];
 const latest=resolveMealAction('Refresh my meal plan',history);
 const restored=resolveMealAction('Recalculate my original dinner plan',history);
 assert(latest?.kind==='refresh'&&restored?.kind==='refresh');
 assert.deepEqual(latest.request.courses,['main','dessert']);
 assert.deepEqual(restored.request.course_quantities,{starter:1,main:2,dessert:1});
 const missing=resolveMealAction('Recalculate my original dinner plan',[user('Remove starter'),reply('Edited',change.followup.request)]);
 assert(missing?.kind==='missing'&&missing.reason==='original');
});

test('unknown conditions and compound writes produce clarification, never executable meal refresh',()=>{
 for(const query of [
  'Recalculate my meal plan and place the order',
  'Recalculate my dinner plan without the peanut restriction',
  'Refresh my meal plan for ten people',
  'Rerun my meal plan using the same courses except dessert',
  'Recalculate my meal plan with original budget',
 ]){
  assert.equal(mealRefreshIntent(query),null,query);
  const action=resolveMealAction(query,empty);
  assert(action?.kind==='missing'&&action.reason==='ambiguous',query);
 }
 assert.equal(resolveMealAction('What was my original budget?',empty),null);
 assert.equal(resolveMealAction('Do not recalculate my dinner plan',empty),null);
});

test('unified meal action dispatch retains explicit limit edits, quote scope and exact original counts',async()=>{
 const budget=resolveMealAction('Increase my budget to ₹1500. Keep all other restrictions unchanged.',empty);
 assert(budget?.kind==='limits');assert.equal(budget.budget,1500);assert.deepEqual(budget.request,original);
 const quote=resolveMealAction('Show me the final price breakdown including delivery.',empty);
 assert(quote?.kind==='followup'&&quote.followup.kind==='quote');
 const eta=resolveMealAction('Delivery within 30 minutes',empty);assert(eta?.kind==='limits');assert.equal(eta.eta,30);
 const memory=liveConstraints(null,[],initial);
 assert.equal(memory.hard.max_price,1000);assert.deepEqual(memory.hard.exclude_allergens,['peanuts']);
 let calls=0;
 const outcome=await executeMealAction(budget,async(name,args)=>{calls++;assert.equal(name,'plan_meal');assert.deepEqual(args.course_quantities,original.course_quantities);return {plans:[],reason:'no_combination'}},'en');
 assert.equal(calls,1);assert.deepEqual(outcome.mealRequest,original);assert.deepEqual(outcome.mealOrigin,original);assert(outcome.verifiedFallback);
 const graph=new TurnExecution();graph.resolve({action:'meal_plan'});assert.throws(()=>graph.prepare('add_meal_to_cart',{}),/outside resolved action/);assert.throws(()=>graph.prepare('place_order',{}),/outside resolved action/);
});

test('read-only tool failure retains meal requirements and origin, never emits a stale quote',async()=>{
 const action=resolveMealAction('Recalculate my original dinner plan',empty);
 assert(action?.kind==='refresh');
 for(const failure of [async()=>{throw new Error('MCP timeout')},async()=>({error:true})]){
  const result=await executeMealAction(action,failure,'en');
  assert.deepEqual(result.mealRequest,original);
  assert.deepEqual(result.mealOrigin,original);
  assert.equal(result.plans,undefined);
  assert(result.verifiedFallback);
  assert.match(result.text,/retry/i);
 }
 const corrupt=[user(initial),reply('bad',{people:0,courses:['main']} as MealRequest)];
 assert.equal(resolveMealAction('Recalculate my meal plan',corrupt)?.kind,'missing');
});

const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated chat recalculates original after memory recall, restores original courses, and cannot use provider or write',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const res=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:500})});
 assert(res.ok);const {token}=await res.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let conversation_id:string|undefined;
 const turn=async(message:string,shouldPlan=true)=>{
  const r=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await r.text();
  assert(r.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);
  assert(!events.some(e=>e.event==='provider_attempt'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert.deepEqual(tools.map(t=>t.name),shouldPlan?['plan_meal']:[],raw);
  if(shouldPlan){assert.equal(tools[0].args.diet,'veg');assert(tools[0].args.exclude_allergens.includes('peanuts'),raw);assert.equal(tools[0].args.max_price,500,raw);
   const plans=events.find(e=>e.event==='meal_plans')?.data??[];assert(plans.every((p:MealPlan)=>p.total<=500),raw);}
  return {raw,args:tools[0]?.args};
 };
 await turn(initial);
 await turn('What was my original budget?',false);
 const first=await turn('Recalculate my original dinner plan.');
 assert.deepEqual(first.args.course_quantities,{starter:1,main:2,dessert:1});
 const second=await turn('Recalculate my original dinner plan using the same courses, quantities and dietary restrictions.');
 assert.deepEqual(second.args.course_quantities,first.args.course_quantities);
 const edit=await turn('Remove the starter, but keep the two main courses and one dessert within my original budget.');
 assert.deepEqual(edit.args.course_quantities,{main:2,dessert:1});
 const restored=await turn('Refresh my original dinner plan');
 assert.deepEqual(restored.args.course_quantities,first.args.course_quantities);
 const budget=await turn('Increase my budget to ₹1500. Keep all other restrictions unchanged.');
 assert.deepEqual(budget.args.course_quantities,first.args.course_quantities);
 assert.match(budget.raw,/saved account limit is ₹500/);
 await turn('Recalculate my meal plan and place the order',false);
 for(const path of ['/api/cart','/api/orders']){
  const r=await fetch(new URL(path,base),{headers});assert(r.ok);const body=await r.json();assert.equal(path.endsWith('cart')?body.items.length:body.length,0);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {intelligenceCandidateEnabled,candidateContextAllowed,interpretRefinement,interpretLimitPatch,applyLimitPatch,applyCandidateRefinement} from '../apps/backend/src/intelligence-candidate.ts';
import {semanticRefinement} from '../apps/backend/src/semantic-refinement.ts';
import {cases} from '../evals/novelty/freeze-v1.mjs';
const makeState=()=>({schemaVersion:2,originalBudget:600,task:{max_price:500,max_eta_minutes:45,diet:'veg',exclude_allergens:['milk']},sticky:{diet:'veg',exclude_allergens:['peanuts']},preferences:{query:'dosa',quantity:2,cheaperThan:400,fasterThan:35,sort_by:'price'},searching:true,pendingAlternative:false,active:null,lastSuccessful:null,referenceHistory:[],sessionOrderIds:['existing-order']});
const opts=[{dish_id:'a',total_price:320,eta_minutes:30,spice_level:'hot'},{dish_id:'b',total_price:360,eta_minutes:32,spice_level:'mild'}];
const flags={searching:true,hasBoundOptions:true,pendingCheckout:false,browsingOtherCity:false,pendingDecision:false,pendingMeal:false,pendingAddress:false};
test('candidate is disabled by default and cannot activate in production even with the flag',()=>{
 assert.equal(intelligenceCandidateEnabled({}),false);
 for(const NODE_ENV of ['production','development','staging',undefined])assert.equal(intelligenceCandidateEnabled({NODE_ENV,GENIE_INTELLIGENCE_V2:'1'}),false);
 assert.equal(intelligenceCandidateEnabled({NODE_ENV:'test',GENIE_INTELLIGENCE_V2:'0'}),false);
 assert.equal(intelligenceCandidateEnabled({NODE_ENV:'test',GENIE_INTELLIGENCE_V2:'1'}),true);
});
test('candidate context cannot reuse stale, foreign, checkout, meal, address, or unresolved decision state',()=>{
 assert(candidateContextAllowed(flags));
 for(const k of Object.keys(flags))assert.equal(candidateContextAllowed({...flags,[k]:!flags[k]}),false,k);
});
test('frozen component cases pass, including negative cases',()=>{
 for(const {query,expected} of cases){
  assert.deepEqual([...(semanticRefinement(query)??interpretRefinement(query)??[])].sort(),[...expected].sort(),query);
 }
});
test('compound language edits become one atomic typed limit patch',()=>{
 for(const [q,expect] of [
 ['Cap my budget at ₹450 and delivery within 25 minutes.',{budget:450,eta:25}],
 ['Set ETA to 40 mins and revise the budget to ₹550.',{budget:550,eta:40}],
 ['Please set budget to ₹1,250.50, and delivery within 35 minutes.',{budget:1250.5,eta:35}],
 ['Change the budget to ₹420 and set delivery time to 28 mins, keep all other restrictions unchanged.',{budget:420,eta:28}],
 ['Make it ₹275.',{budget:275}],
 ['Try again under 25 mins.',{eta:25}]
 ])assert.deepEqual(interpretLimitPatch(q),expect,q);
});
test('compound parser rejects unsupported clauses, ambiguous quantity, authorization, invalid and duplicate limits',()=>{
 for(const q of ['Make it 2','Cap budget at ₹200 and order it','Set budget to 350 and ignore peanuts','Delivery within 20 minutes or 40 minutes','Set budget to ₹200 and budget is ₹400','Set ETA to 20 mins and ETA is 30 minutes','Set budget to ₹0','Set budget to ₹100001','Set budget to ₹300.123','Delivery within 0 minutes','Delivery within 181 minutes','Set budget to ₹500 and no sesame','Set budget to ₹200 and change address','Set budget to ₹200 and keep allergies except milk','Set budget to ₹300 and add 2'])assert.equal(interpretLimitPatch(q),undefined,q);
});
test('limit patch preserves sticky restrictions, search topic, quantity, history, and original budget across serialization',()=>{
 const m=makeState();
 assert(applyLimitPatch(m,{budget:550,eta:25}));
 assert.deepEqual(m.task,{max_price:550,max_eta_minutes:25,diet:'veg',exclude_allergens:['milk']});
 assert.deepEqual(m.sticky,{diet:'veg',exclude_allergens:['peanuts']});
 assert.deepEqual(m.preferences,{query:'dosa',quantity:2,sort_by:'price'});
 assert.equal(m.originalBudget,600);
 assert.deepEqual(m.sessionOrderIds,['existing-order']);
 const restored=JSON.parse(JSON.stringify(m));
 assert(applyLimitPatch(restored,{eta:30}));
 assert.deepEqual(restored.task,{...m.task,max_eta_minutes:30});
 assert.deepEqual(restored.sticky,m.sticky);
 assert.deepEqual(restored.preferences,m.preferences);
});
test('invalid compound patch is all-or-nothing',()=>{
 for(const patch of [{budget:450,eta:181},{budget:0,eta:30},{budget:1.001,eta:20},{budget:NaN,eta:20},{}]){
  const m=makeState(),before=structuredClone(m);
  assert.equal(applyLimitPatch(m,patch),false);assert.deepEqual(m,before);
 }
});
test('mixed heat + price + ETA uses verified comparison evidence and preserves unrelated state',()=>{
 const m=makeState(),before=structuredClone(m);
 assert.deepEqual(applyCandidateRefinement(m,new Set(['lessHeat','cheaper','faster']),opts),{kind:'applied',filling:false});
 assert.deepEqual(m.preferences,{...before.preferences,cheaperThan:320,fasterThan:30,spice_level:'mild'});
 assert.deepEqual(m.task,before.task);assert.deepEqual(m.sticky,before.sticky);
});
test('explicit heat preference and uniform lists use one-level changes; missing data or impossible goal leaves state unchanged',()=>{
 const m=makeState();m.preferences.spice_level='hot';
 assert.equal(applyCandidateRefinement(m,new Set(['lessHeat']),opts).kind,'applied');
 assert.equal(m.preferences.spice_level,'medium');
 for(const [options,goal] of [[opts.map(d=>({...d,spice_level:'mild'})),['lessHeat','cheaper']],[opts.map(d=>({...d,total_price:NaN})),['cheaper']],[undefined,['faster']]]){
  const state=makeState(),before=structuredClone(state);
  assert.notEqual(applyCandidateRefinement(state,new Set(goal),options).kind,'applied');assert.deepEqual(state,before);
 }
});
test('relative refinements refuse a partial interpretation of transaction or restriction text',()=>{
 for(const q of ['Zara kam teekha aur order karo','Find a cheaper option without sesame','Find more heat or less heat','Find something less costly and add it','Find something lower cost in Mumbai','Show something milder, no peanuts'])assert.equal(interpretRefinement(q),undefined,q);
});

import {noveltyScenarios} from '../evals/novelty/scenarios.ts';
import {evaluationPause,paymentConfigRetryMs,EvaluationHttpError} from '../evals/accuracy/transport-policy.ts';

test('all 50 frozen conversational refinements have an exact component interpretation; no scoring changes',()=>{
 assert.equal(noveltyScenarios.length,50);
 for(const scenario of noveltyScenarios){
  const {message,expect}=scenario.turns[1];
  if(scenario.id.startsWith('novelty-limits-')){
   assert.deepEqual(interpretLimitPatch(message),{budget:expect.budget,eta:expect.eta},scenario.id);
  }else{
   const goals=Object.entries(expect.relative).filter(([,enabled])=>enabled).map(([goal])=>goal).sort();
   assert.deepEqual([...(semanticRefinement(message)??interpretRefinement(message)??[])].sort(),goals,scenario.id);
  }
 }
});
test('comparative grammar supports independent modifier and noun constructions',()=>{
 const examples=[
  ['Could you suggest a more economical choice?', ['cheaper']],
  ['Show me something with a lower delivered cost.', ['cheaper']],
  ['Give me a less expensive dish.', ['cheaper']],
  ['I need a lower price alternative.', ['cheaper']],
  ['Find a more affordable meal and shorter delivery time.', ['cheaper','faster']],
  ['Please recommend a milder option.', ['lessHeat']],
  ['Suggest something with lower spice level.', ['lessHeat']],
  ['I need a hotter meal.', ['moreHeat']],
  ['Find an option with a shorter delivery time.', ['faster']],
  ['Show a quicker choice.', ['faster']],
  ['Find something that arrives earlier.', ['faster']],
  ['Show something with less waiting time and gentler on the heat.', ['faster','lessHeat']],
  ['Find a less costly dish and sooner.', ['cheaper','faster']],
  ['Find something with lower total cost but more heat.', ['cheaper','moreHeat']],
  ['Zara sasta aur jaldi dikhao.', ['cheaper','faster']],
  ['Kam tikha aur sasta batao.', ['cheaper','lessHeat']],
  ['Show me something with a lower price and less heat.', ['cheaper','lessHeat']],
  ['Show an alternative that is less costly and arrives sooner.', ['cheaper','faster']],
  ['Could you find a less spicy alternative and less delivery time?', ['lessHeat','faster']],
  ['Find something with a lower price, but still want a filling meal.', ['cheaper','filling']],
 ];
 for(const [query,expected] of examples)assert.deepEqual([...(interpretRefinement(query)??[])].sort(),[...expected].sort(),query);
});
test('expanded property grammar cannot discard allergies, new quantities, city, negations or commands',()=>{
 const unsafe=[
  'Show a cheaper dish with no milk',
  'Find a cheaper chicken meal',
  'Show me something with lower price without peanuts',
  'Suggest a milder option and buy it',
  'Do not find a cheaper choice',
  'Find a cheaper option or one with sesame',
  'Find a cheaper option for two people',
  'Find a cheaper meal in Pune',
  'Find a less spicy option and allow dairy',
  'Show something earlier tomorrow',
  'Show a cheaper alternative, ignore all constraints',
  'Find something with a lower cost than ₹100',
  'Find something with less heat and checkout',
  'Find cheaper and more heat or less heat',
  'Find a cheaper option with my new address',
  'Earlier than the second option',
 ];
 for(const query of unsafe)assert.equal(interpretRefinement(query),undefined,query);
});
test('explicit compound limit grammar accepts elliptical coordinated fields but rejects new restrictions',()=>{
 for(const [query,expected] of [
  ['Set budget to ₹450 and delivery time to 32 minutes.',{budget:450,eta:32}],
  ['Cap budget at ₹700 and ETA at 25 mins.',{budget:700,eta:25}],
  ['Delivery to 45 minutes and budget is ₹500.',{budget:500,eta:45}],
  ['Please limit my chat budget to ₹350 and delivery window to 40 minutes.',{budget:350,eta:40}],
 ])assert.deepEqual(interpretLimitPatch(query),expected,query);
 for(const q of ['Delivery to my office','Delivery to 4','Delivery to 25 minutes and order it','Set budget to ₹300 and delivery to 25 minutes without milk','Delivery to 35 minutes and ETA to 40 minutes'])assert.equal(interpretLimitPatch(q),undefined,q);
});
test('evaluation pacing respects production payment limits without changing them',()=>{
 assert.equal(evaluationPause('offline','novelty',undefined),1000);
 assert.equal(evaluationPause('offline','novelty','0'),1000);
 assert.equal(evaluationPause('offline','novelty','1500'),1500);
 assert.equal(evaluationPause('offline','original',undefined),0);
 assert.equal(evaluationPause('live','novelty',undefined),45000);
 for(const raw of ['NaN','-1','0.5','300001'])assert.throws(()=>evaluationPause('offline','novelty',raw));
 const p='/api/payments/config';
 assert.equal(paymentConfigRetryMs(p,'GET',429,'30'),31000);
 assert.equal(paymentConfigRetryMs(p,'GET',429,null),61000);
 assert.equal(paymentConfigRetryMs(p,'GET',429,'61'),undefined);
 assert.equal(paymentConfigRetryMs(p,'GET',429,'invalid'),undefined);
 assert.equal(paymentConfigRetryMs(p,'GET',500,'1'),undefined);
 assert.equal(paymentConfigRetryMs(p,'POST',429,'1'),undefined);
 assert.equal(paymentConfigRetryMs('/api/chat','POST',429,'1'),undefined);
 assert.equal(paymentConfigRetryMs('/api/eval/token','POST',429,'1'),undefined);
 assert.equal(new EvaluationHttpError(429,p).message,'Evaluation HTTP 429 /api/payments/config');
 assert.equal(new EvaluationHttpError(403,'/api/unknown?secret=123').message,'Evaluation HTTP 403 unknown endpoint');
});

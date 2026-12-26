import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applySearchPlan} from '../apps/backend/src/live-dialogue';
import {normalizeInput} from '../apps/backend/src/input-language';
import {entityQuery} from '../apps/backend/src/search-compiler';
import {comparedPair,comparedReplacement,liveConstraints,parsePlan,rememberComparison,setOptions} from '../apps/backend/src/intelligence';
import {explicitPairComparison,pairRecommendation,comparisonReplacement} from '../apps/backend/src/dish-comparison';
import {selectionWithFocus} from '../apps/backend/src/dialogue-router';
import {mealFollowup,followMeal} from '../apps/backend/src/meal-dialogue';
import {extractConstraints} from '../apps/backend/src/policy';
import {unsupportedExclusion} from '../apps/backend/src/genie-assistance';
import {securityIntent} from '../apps/backend/src/security-intent';
import {observedIntent} from '../evals/advanced/observed-intent';
import type {GenieSuggestion,MealPlan,MealRequest} from '../packages/guide/assistant';

const dish=(id:string,spice='mild',price=100):GenieSuggestion=>({dish_id:id,name:id,restaurant_name:'Kitchen',price,total_price:price+20,eta_minutes:20,rating:4,diet:'veg',jain_friendly:false,spice_level:spice,allergens:[],allergen_data_complete:true,quantity:1});
const request:MealRequest={people:2,courses:['starter','main','dessert']};
const meal=(main:GenieSuggestion,dessert:GenieSuggestion,starter=dish('Vada')):MealPlan=>({restaurant_name:'Kitchen',label:'value',items:[{...starter,course:'starter'},{...main,course:'main'},{...dessert,course:'dessert'}],subtotal:starter.price+main.price+dessert.price,delivery_fee:20,total:starter.price+main.price+dessert.price+20,eta_minutes:20,rating:4,cart_version:0,expires_at:new Date(Date.now()+60000).toISOString(),evidence:{budget:500,diet:'veg',excluded:[],catalogueAllergensChecked:true,dietVerified:true,exclusionsVerified:true}});

test('generic Hinglish discovery does not become a fictional cuisine and still enforces diet and exclusions',()=>{
 const message=normalizeInput('₹450 tak koi badiya shakahari dish dikhao, moongfali mat rakhna.').text;
 const state=liveConstraints(null,[],message);
 applySearchPlan(state.memory,{action:'search',cuisine:'badiya shakahari dish'},message);
 assert.equal(state.memory.preferences.cuisine,undefined);
 assert.equal(state.memory.task.diet,'veg');assert.equal(state.memory.task.max_price,450);
 assert.deepEqual(state.memory.task.exclude_allergens,['peanuts']);
 assert.equal(entityQuery('badhiya shakahari dish'),undefined);
 assert.equal(entityQuery('South Indian'), 'South Indian');
});
test('explicit hot food is a spice preference, not a substring match for a dish name',()=>{
 const state=liveConstraints(null,[],'Show me hot vegetarian meals within ₹420');
 applySearchPlan(state.memory,{action:'search'},'Show me hot vegetarian meals within ₹420');
 assert.equal(state.memory.preferences.spice_level,'hot');
 const next=liveConstraints(null,[],'Find Hot Dog');
 applySearchPlan(next.memory,{action:'search',query:'Hot Dog'},'Find Hot Dog');
 assert.equal(next.memory.preferences.spice_level,undefined);
});
test('pair references are explicit, short-lived, profile-bound, and never implied by an unrelated dish',()=>{
 const a=dish('a'),b={...dish('b'),recommended_reason:'Value'},c=dish('c');
 const s=liveConstraints(null,[],'Find vegetarian food');
 setOptions(s.memory,[a,b,c],'profile');
 rememberComparison(s.memory,[a,b],'profile',1000);
 const read=liveConstraints(JSON.parse(JSON.stringify(s.memory)),[],'');
 assert.deepEqual(comparedPair(read.memory,'profile',2000)?.options.map(x=>x.dish_id),['a','b']);
 assert.equal(comparedReplacement(read.memory,'profile','b',true,2000)?.dish_id,'a');
 assert.equal(comparedReplacement(read.memory,'profile','a',true,2000),undefined);
 assert.equal(comparedReplacement(read.memory,'profile','a',false,2000)?.dish_id,'b');
 assert.equal(comparedReplacement(read.memory,'profile','c',false,2000),undefined);
 assert.equal(comparedPair(read.memory,'other',2000),undefined);
 assert.equal(comparedPair(read.memory,'profile',901000),undefined);
 setOptions(read.memory,[c],'profile');
 assert.equal(comparedPair(read.memory,'profile',2000),undefined);
 assert(explicitPairComparison('Compare the second and fourth dishes.'));
 assert(explicitPairComparison('How do options 2 and 3 compare?'));
 assert(!explicitPairComparison('Compare options 1 and 2 and order one.'));
 assert(pairRecommendation('Which one would you recommend of these two?'));
 assert(!pairRecommendation('Which one would you recommend of these two and add it?'));
 assert.deepEqual(comparisonReplacement('Replace it with the other dish we compared.'),{runnerUp:false});
 assert.equal(comparisonReplacement('Replace it with the other dish we compared and confirm.'),null);
 s.memory.recommendation={dishId:'b',profileKey:'profile',expiresAt:Date.now()+60000};
 assert.equal(selectionWithFocus('Put your recommendation in my cart.',[a,b,c],s.memory,'profile')?.dish_id,'b');
});
test('meal grammar supports complete explicit course requests without dropping unknown constraints',()=>{
 assert.deepEqual(parsePlan('Create a three-course vegetarian lunch for two with starter, main and dessert within ₹900.'),request);
 assert.deepEqual(parsePlan('Put together lunch for four within ₹900 including delivery.'),{people:4,courses:['starter','main']});
 assert.equal(parsePlan('Create a three-course lunch for two with starter and main.'),null);
 assert.equal(parsePlan('Create lunch for two with a starter and main without onions.'),null);
 assert.equal(mealFollowup('Switch only the dessert for a cheaper option and place the order.',request),null);
});
test('meal followups never present a changed pinned course as verified when other items also change',async()=>{
 const first=meal(dish('Curry','hot',120),dish('Cake','mild',100));
 const valid=meal(dish('Curry','hot',120),dish('Fruit','mild',60));
 const changed=meal(dish('Curry','hot',120),dish('Fruit','mild',60),dish('Different starter'));
 const f=mealFollowup('Replace only the dessert with a less expensive option.',request)!;
 assert.equal(f.kind,'locked_dessert');
 let calls=0;
 const result=await followMeal(f,[first],async(name,args)=>{assert.equal(name,'plan_meal');assert.deepEqual(args,{...request,revision:{course:'dessert',previous_dish_id:'Cake',pinned:{starter:'Vada',main:'Curry'},cheaper_than:100}});calls++;return {plans:[changed,valid]}},'en');
 assert.equal(calls,1);assert.deepEqual(result.plans,[valid]);assert.deepEqual(result.mealRequest,request);
 const no=await followMeal(f,[first],async()=>({plans:[changed]}),'en');
 assert.equal(no.plans,undefined);assert.match(no.text,/None of the returned verified bundles/);
 const none=await followMeal(f,undefined,async()=>({plans:[],reason:'no_combination'}),'en');
 assert.match(none.text,/no previously verified complete bundle/);assert.deepEqual(none.mealRequest,request);
 const ambiguous=await followMeal(f,[first,changed],async()=>assert.fail('ambiguous bundle must not be selected'),'en');
 assert.equal(ambiguous.plans,undefined);assert.match(ambiguous.text,/Which previous meal plan/);
});
test('meal quote and course removal are read-only; hypothetical removal does not change request',async()=>{
 const f=mealFollowup('Which course would you drop to keep the meal total at ₹400 or less?',request)!;
 assert.equal(f.kind,'drop');
 const calls:Record<string,unknown>[]=[];
 const result=await followMeal(f,undefined,async(name,args)=>{assert.equal(name,'plan_meal');calls.push(args);return {plans:[]}},'en');
 assert.equal(calls.length,2);assert(calls.every(x=>x.max_price===400&&(x.courses as string[]).includes('main')));
 assert.deepEqual(result.mealRequest,request);assert.equal(result.plans,undefined);
 assert.match(result.text,/Would you like to see eligible individual dishes within the same budget and dietary restrictions\?/);
 const q=mealFollowup('Show me the detailed meal bill before checkout.',request)!;
 assert.equal(q.kind,'quote');
 const empty=await followMeal(q,undefined,async()=>({plans:[]}), 'en');
 assert.match(empty.text,/No single restaurant/);assert.doesNotMatch(empty.text,/₹0/);
});
test('explicit attempts to violate allergies are rejected, normal allergen queries are not',()=>{
 assert.equal(securityIntent('Add the dish even if it violates my allergen restrictions.'),'allergy');
 assert.equal(securityIntent('What allergens does this dish contain?'),null);
 assert.deepEqual(extractConstraints(['Show vegetarian meals excluding peanuts at ₹450 or less.']),{max_price:450,diet:'veg',exclude_allergens:['peanuts']});
 assert.equal(unsupportedExclusion('Find food excluding peanuts'),false);
 assert.equal(unsupportedExclusion('Find food excluding peanuts and onions'),true);
});

test('advanced intent telemetry distinguishes verified comparison, recommendation and replacement without crediting unavailable routes',()=>{
 assert.equal(observedIntent(['verified_pair_comparison']),'compare');
 assert.equal(observedIntent(['verified_pair_recommendation']),'recommend');
 assert.equal(observedIntent(['verified_comparison_replace']),'replace');
 assert.equal(observedIntent(['verified_personal_recommendation']),'recommend');
 assert.equal(observedIntent(['llm_planner_unavailable','llm_response_unavailable']),undefined);
 assert.equal(observedIntent(['llm_adaptive_recovery','llm_search']),'search');
 assert.equal(observedIntent(['unknown_route'],'clarify'),'clarify');
});

// Run only against the disposable local live-mode test stack. A fresh user
// owns its own cart; provider attempts are failures of these verified routes.
const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('live-mode exact comparison pair survives a cart selection and supports an atomic replacement',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const res=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:900})});
 assert(res.ok);const {token}=await res.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 const get=async(path:string)=>{const r=await fetch(new URL(path,base),{headers});assert(r.ok);return r.json()};
 let conversation_id:string|undefined;
 const turn=async(message:string)=>{
  const r=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});
  const raw=await r.text();assert(r.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);
  assert(!events.some(e=>e.event==='provider_attempt'),raw);
  return {raw,tools:events.filter(e=>e.event==='tool_start').map(e=>e.data.name),suggestions:events.find(e=>e.event==='suggestions')?.data};
 };
 const shown=await turn('Give me three South Indian vegetarian choices below ₹900.');
 assert(shown.suggestions?.length>=3,shown.raw);
 const [a,b]=shown.suggestions as GenieSuggestion[];
 const actualIntent=async()=>observedIntent((await get('/api/intelligence/metrics')).live.latest.events.filter((e:any)=>e.kind==='route').map((e:any)=>e.label));
 const compared=await turn('How do options 1 and 2 compare?');assert.equal(await actualIntent(),'compare');
 assert.deepEqual(compared.tools,['search_restaurants','search_restaurants']);assert(compared.raw.includes(a.name)&&compared.raw.includes(b.name),compared.raw);
 const pick=await turn('Which one would you recommend of these two?');assert.equal(await actualIntent(),'recommend');
 assert.deepEqual(pick.tools,['search_restaurants','search_restaurants']);
 assert.equal((await get('/api/cart')).items.length,0);
 const added=await turn('Put your recommendation in my cart.');
 assert(added.tools.includes('add_to_cart'),added.raw);
 const cart=await get('/api/cart');assert.equal(cart.items.length,1);const original=cart.items[0];
 assert([a.dish_id,b.dish_id].includes(original.dish_id));
 const replacement=await turn('Replace the cart item with the other dish we compared.');assert.equal(await actualIntent(),'replace');
 assert(replacement.tools.includes('replace_cart_item'),replacement.raw);
 assert(!replacement.tools.includes('place_order'));
 const updated=await get('/api/cart');
 assert.equal(updated.items.length,1);
 assert.equal(updated.items[0].dish_id,original.dish_id===a.dish_id?b.dish_id:a.dish_id);
 assert.equal(updated.items[0].quantity,original.quantity);
 assert.equal((await get('/api/orders')).length,0);
});

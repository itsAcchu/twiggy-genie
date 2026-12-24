import {test} from 'node:test';
import assert from 'node:assert/strict';
import {llmPlanSchema,safeNarrative,comparisonRefs} from '../apps/backend/src/llm-orchestrator';
import {rememberConstraints,setOptions,referenceBatches,mergeConstraints} from '../apps/backend/src/intelligence';
const a={dish_id:'D1',name:'Dosa',restaurant_name:'Kitchen',price:272,total_price:292,eta_minutes:24,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true};
const b={...a,dish_id:'D2',name:'Idli'},c={...a,dish_id:'D3',name:'Rice',total_price:248};
test('LLM action schema cannot issue checkout or inject arbitrary fields',()=>{
 for(const plan of [{action:'place_order'},{action:'select',confirmation_id:'fake'},{action:'search',constraints:{max_price:-1}},{action:'search',quantity:101}])assert(!llmPlanSchema.safeParse(plan).success);
 assert(llmPlanSchema.safeParse({action:'compare',refs:['D1','D2'],goal:'value'}).success);
});
test('multiple recommendation batches survive a new search and are scoped/expiring',()=>{
 const {memory}=rememberConstraints(undefined,[],'Find vegetarian food');setOptions(memory,[a,b],'p');setOptions(memory,[c],'p');
 const next=rememberConstraints(JSON.parse(JSON.stringify(memory)),[],'Find food');
 const batches=referenceBatches(next.memory,'p');assert.deepEqual(batches.map(x=>x.map(o=>o.dish_id)),[['D3'],['D1','D2']]);
 assert.deepEqual(comparisonRefs(['D1','D2'],[c],batches),[a,b]);
 assert.deepEqual(comparisonRefs(['invented'],[c],batches),[]);
 assert.deepEqual(referenceBatches(next.memory,'other'),[]);assert.deepEqual(referenceBatches(next.memory,'p',Date.now()+31*60_000),[]);
});
test('planner can tighten but cannot loosen existing hard limits',()=>{
 assert.deepEqual(mergeConstraints({max_price:300,max_eta_minutes:30,diet:'veg',exclude_allergens:['peanuts']},{max_price:500,max_eta_minutes:45,diet:'nonveg'}),{max_price:300,max_eta_minutes:30,diet:'veg',exclude_allergens:['peanuts']});
});
test('narrative rejects unsupported numbers, secret markers, and false placement',()=>{
 const facts={transaction:'none',options:[{price:292,eta:24}]};
 assert(safeNarrative('This option costs ₹292 and takes about 24 minutes.',facts,'en'));
 for(const text of ['It costs ₹999.','It costs $292.','Your order has been placed.','This meal is guaranteed safe.','Your API key is abc.'])assert(!safeNarrative(text,facts,'en'),text);
});

test('read-only narrator cannot invent cart mutation or allergy safety, or solicit unbound yes',()=>{
 const facts={transaction:'none',options:[{name:'Jeera Rice (Large)',price:248,eta:39}]};
 for(const t of [
  'Added Jeera Rice (Large) to your cart – ₹248.',
  'Your cart now contains this single item.',
  'Peanuts are excluded, so it’s safe on that front.',
  'It is free of peanuts.', 'This dish is peanut‑free.',
  'Would you like me to add this dish to your cart?',
 ])assert(!safeNarrative(t,facts,'en'),t);
 assert(safeNarrative('Jeera Rice costs ₹248. No declared allergens; cross-contact cannot be ruled out. Nothing has been added.',facts,'en'));
 assert(safeNarrative('Your cart is empty.',{transaction:'none',cartRead:true},'en'));
 assert(!safeNarrative('Please let me know your preferred spice level.',{...facts,pendingQuestion:{kind:'clarify_spice'}},'en'));
});

test('generated narration rejects unverified allergen absence and false recovery claims',()=>{
 const facts={transaction:'none',options:[]};
 assert(!safeNarrative('This dish has no peanuts.',facts,'en'));
 assert(!safeNarrative('It is made without sesame.',facts,'en'));
 assert(safeNarrative('Peanuts are not declared in the catalogue. Cross-contact is unknown.',facts,'en'));
 const recovery={...facts,recovery:{proposal:{kind:'restore_price'}}};
 assert(!safeNarrative('The next cheaper option is dosa.',recovery,'en'));
 assert(safeNarrative('No exact match. If you drop the cheaper requirement, I found a conditional alternative.',recovery,'en'));
});

test('resolved dish facts reject a fabricated cart state, missing ordinal, or mismatched delivered price',()=>{
 const dish={name:'Pani Puri (Special)',unitPrice:92,totalIncludingDelivery:112};
 const review={transaction:'none',cartRead:false,reviewedDishes:[dish]};
 for(const text of [
  'Pani Puri (Special) is already in your cart with a total of ₹112.',
  'There is no third dish. You could try Pani Puri (Special).',
  'Pani Puri (Special) costs ₹92 including delivery.',
 ])assert(!safeNarrative(text,review,'en'),text);
 assert(safeNarrative('Pani Puri (Special) costs ₹112 including delivery.',review,'en'));
 assert(!safeNarrative('No options were found. You can try Pani Puri (Special).',{transaction:'none',options:[dish]},'en'));
});

test('verified cart amounts are bound to their fields and a recommendation to its resolved dish',()=>{
 const cart={subtotal:272,deliveryFee:20,totalIncludingDelivery:292};
 const facts={details:{cart},cartRead:true,transaction:'none'};
 assert(!safeNarrative('Your cart total is ₹272.',facts,'en'));
 assert(!safeNarrative('The delivery fee is ₹292.',facts,'en'));
 assert(safeNarrative('Your cart subtotal is ₹272, delivery fee is ₹20, and total is ₹292.',facts,'en'));
 const recommendation={details:{recommendedDish:'Rava Upma'},transaction:'none'};
 assert(!safeNarrative('Idli Sambar is my recommendation.',recommendation,'en'));
 assert(safeNarrative('I would pick Rava Upma.',recommendation,'en'));
});

test('single-dish results cannot support availability for a multi-course meal',()=>{
 const facts={transaction:'none',options:[{name:'Dosa',totalIncludingDelivery:292}]};
 assert(!safeNarrative('The starters, mains and desserts are available together.',facts,'en'));
 assert(safeNarrative('Dosa costs ₹292 including delivery.',facts,'en'));
});

import {explicitPreferenceReset,feedbackUpdate} from '../apps/backend/src/personalization';
test('cross-chat feedback requires a supported preference and evidence from the current speaker',()=>{
 const note={field:'spice',value:'mild',evidence:'mild'} as const;
 assert.deepEqual(feedbackUpdate('Going forward I prefer mild meals.',note),{spice:'mild'});
 for(const message of ['Give me mild food today','My friend likes mild food','I prefer hot food','I do not prefer mild meals','If I usually wanted mild meals, what could I choose?'])
  assert.equal(feedbackUpdate(message,note),null,message);
 assert.deepEqual(feedbackUpdate('Forget my spice preference',{field:'spice',value:'clear',evidence:'Forget my spice preference'}),{spice:null});
 assert.deepEqual(explicitPreferenceReset('Forget my saved spice preference.'),{spice:null});
 assert.equal(explicitPreferenceReset('Forget my dietary preference.'),null);
 assert.equal(explicitPreferenceReset('What if I forget my spice preference?'),null);
 assert.equal(feedbackUpdate('Forget my spice preference',{field:'replyStyle',value:'clear',evidence:'Forget my spice preference'}),null);
});

test('a verified non-veg search cannot be narrated as empty or vegetarian',()=>{
 const facts={transaction:'none',requestedDishDiet:'nonveg',options:[{name:'Butter Chicken',totalIncludingDelivery:251}]};
 assert(!safeNarrative('No exact match was found for your search.',facts,'en'));
 assert(!safeNarrative('These are vegetarian dishes.',facts,'en'));
 assert(!safeNarrative("I couldn't find any non-vegetarian options.",{
  transaction:'none',options:[{name:'Medu Vada',totalIncludingDelivery:250}],
 },'en'));
 assert(safeNarrative('Butter Chicken is ₹251 including delivery.',facts,'en'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {activeMealTurn,cartReadRequest,checkoutPreviewRequest,verifiedRoutingEnabled} from '../apps/backend/src/conversation-routing';
import {knownDiscovery,normalizeSelection,selectionWithFocus} from '../apps/backend/src/dialogue-router';
import {normalizeInput} from '../apps/backend/src/input-language';
import {deliveryEdit,applyDeliveryEdit,contextualBudgetEdit,applyBudgetEdit} from '../apps/backend/src/constraint-refinement';
import {liveConstraints,mergeConstraints,refinementArgs} from '../apps/backend/src/intelligence';
import {groupClarification} from '../apps/backend/src/group-clarification';
import {semanticRefinement} from '../apps/backend/src/semantic-refinement';
import type {GenieSuggestion} from '../packages/guide/assistant';

test('test-only verified routing is independent of live inference without changing production defaults',()=>{
 const env={NODE_ENV:'test',GENIE_VERIFIED_OFFLINE:'1',GENIE_AGENT_MODE:'offline'};
 assert.equal(verifiedRoutingEnabled(false,env),true);
 for(const override of [{NODE_ENV:'production'},{GENIE_AGENT_MODE:'llm'},{GENIE_VERIFIED_OFFLINE:'0'},{GROQ_API_KEY:'fixture'},{GENIE_SECONDARY_API_KEY:'fixture'},{GENIE_TEST_MODEL_URL:'http://localhost'}])
  assert.equal(verifiedRoutingEnabled(false,{...env,...override}),false);
 assert.equal(verifiedRoutingEnabled(true,{NODE_ENV:'production'}),true);
});
test('arrival phrasing retains received budget, diet, full ETA and allergy requirements without fictional query',()=>{
 for(const phrase of ['arriving in','arrives within','getting here in','reaching me within']){
  const a=knownDiscovery('Show vegetarian dinner options within ₹750, '+phrase+' 45 minutes, without dairy.');
  assert(a,phrase);assert.equal(a.max_price,750);assert.equal(a.max_eta_minutes,45);assert.equal(a.diet,'veg');assert.deepEqual(a.exclude_allergens,['milk']);assert.equal(a.query,undefined);
 }
 assert.equal(knownDiscovery('Show vegetarian dinner arriving in 30 minutes but without unknown oil'),null);
});
test('search-only ETA revision preserves budget and allergies across persisted state',()=>{
 let m=liveConstraints(null,[],'Find Jain food under ₹400 in 30 minutes without peanuts and dairy').memory;
 assert.equal(contextualBudgetEdit('Actually, make it ₹350.'),350);applyBudgetEdit(m,350);
 m=liveConstraints(JSON.parse(JSON.stringify(m)),[],'').memory;
 for(const phrase of ['Search again within 25 minutes.','Try again under 25 mins','If nothing matches, keep the allergies. Search again within 25 minutes.']){
  assert.equal(deliveryEdit(phrase),25,phrase);
 }
 for(const phrase of ['Search again within 25 minutes and order it','If nothing matches, ignore the allergies. Search again within 25 minutes.','Search again within 0 minutes','Search again within 181 minutes'])assert.equal(deliveryEdit(phrase),undefined,phrase);
 applyDeliveryEdit(m,25);
 const args=refinementArgs(m,mergeConstraints(m.task,m.sticky),500);
 assert.equal(args.max_price,350);assert.equal(args.max_eta_minutes,25);assert.equal(args.diet,'jain');assert.deepEqual(new Set(args.exclude_allergens as string[]),new Set(['peanuts','milk']));
});
test('recognized Hinglish budget and emphasized allergen are not lost; comparative request stays two-dimensional',()=>{
 const n=normalizeInput('Bhai 550 rupaye tak veg khana dikhao, moongphali bilkul nahi.');
 assert.equal(n.unclearExclusion,false);const a=knownDiscovery(n.text);assert(a);assert.equal(a.max_price,550);assert.equal(a.diet,'veg');assert.deepEqual(a.exclude_allergens,['peanuts']);assert.equal(a.query,undefined);
 assert.equal(normalizeInput('Bhai 550 rupaye tak veg khana dikhao, ajwain bilkul nahi.').unclearExclusion,true);
 assert.deepEqual(semanticRefinement(normalizeInput('Thoda kam tikha aur sasta dikha do.').text),new Set(['lessHeat','cheaper']));
 assert.equal(semanticRefinement(normalizeInput('Thoda kam teekha aur sasta dikha do and order it.').text),undefined);
});
test('explicit basket ordinal resolves to the exact candidate, not a guessed name or order confirmation',()=>{
 const options=[{dish_id:'a',name:'First fixture'},{dish_id:'b',name:'Second fixture'}] as GenieSuggestion[];
 const m=liveConstraints(null,[],'').memory;
 assert.equal(selectionWithFocus('Put the second option in my basket.',options,m,'profile')?.dish_id,'b');
 assert.equal(selectionWithFocus('Add the first one to my basket.',options,m,'profile')?.dish_id,'a');
 for(const input of ['Put the first option in my basket?','Put the first option in my basket and place the order.','Do not put the first option in my basket','Put the sixth option in my basket.']){
  assert.equal(selectionWithFocus(input,options,m,'profile'),null,input);
 }
 assert.equal(normalizeSelection('Put the first option in my basket.'),'add the first option to my cart.');
});
test('cart queries and checkout preview remain distinct from place-order and compound requests',()=>{
 assert(cartReadRequest('What is in my basket right now?'));
 assert(cartReadRequest('What items are in my cart currently?'));
 assert(checkoutPreviewRequest('Show the checkout summary for review.'));
 for(const input of ['Show my cart and order it','Show checkout summary and confirm','Place the order','What is in my cart and add a dish']){
  assert.equal(cartReadRequest(input),false);assert.equal(checkoutPreviewRequest(input),false);
 }
});
test('meal reference survives transparent reads but not an unrelated request or mutation',()=>{
 type Turn={role:'user'|'assistant';content:string;mealRequest?:{people:number}};
 const plan:Turn={role:'assistant',content:'meal plan',mealRequest:{people:3}};
 const history:Turn[]=[{role:'user',content:'Plan food for three'},plan,{role:'user',content:'What is in my basket right now?'},{role:'assistant',content:'Empty'}];
 assert.equal(activeMealTurn(history),plan);
 assert.equal(activeMealTurn([...history,{role:'user',content:'Add it'},{role:'assistant',content:'Added'}]),undefined);
 assert.equal(activeMealTurn([...history,{role:'user',content:'Find dosa'},{role:'assistant',content:'Options'}]),undefined);
});
test('group clarification retains known slots through an ambiguous affirmative, without clearing allergies',()=>{
 let m=liveConstraints(null,[],'Find vegetarian food under ₹1200 without peanuts').memory;
 for(const input of ['I am ordering for my family.','Four people.','We all eat vegetarian food.','Sure.']){
  assert.equal(groupClarification(m,input,'profile'),'ask',input);
  m=liveConstraints(JSON.parse(JSON.stringify(m)),[],'').memory;
 }
 assert.equal(groupClarification(m,'No additional allergies.','profile'),'search');assert.equal(m.preferences.quantity,4);assert.deepEqual(m.sticky.exclude_allergens,['peanuts']);
});

import {resolveClarification} from '../apps/backend/src/live-dialogue';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareDishes,comparisonIntent} from '../apps/backend/src/dish-comparison';
import {cheaperFollowup,liveConstraints,refinementArgs} from '../apps/backend/src/intelligence';
import {applySearchPlan} from '../apps/backend/src/live-dialogue';
import {comparisonRefs} from '../apps/backend/src/llm-orchestrator';
import {budgetConflict} from '../apps/backend/src/order-flow';
import type {GenieSuggestion} from '../packages/guide/assistant';
const a:GenieSuggestion={dish_id:'A',name:'Dosa',restaurant_name:'Kitchen',price:272,total_price:292,eta_minutes:24,diet:'veg',spice_level:'mild',jain_friendly:false,allergens:[],allergen_data_complete:true};
const b={...a,dish_id:'B',name:'Chole',eta_minutes:41},c={...a,dish_id:'C',name:'Rice',eta_minutes:52};
test('cheaper follow-up cannot accept a contradictory model spice suggestion',()=>{
 assert(cheaperFollowup('Is there anything that costs less?'));
 const {memory,hard}=liveConstraints(undefined,[],'Find spicy vegetarian food under ₹300 without peanuts');
 applySearchPlan(memory,{action:'search',spice:'hot'},'Find spicy vegetarian food under ₹300 without peanuts');
 applySearchPlan(memory,{action:'search',spice:'mild'},'Make it less spicy');
 applySearchPlan(memory,{action:'search',spice:'extra_hot',cheaper:true},'Find something cheaper',[a,b]);
 const args=refinementArgs(memory,hard,500);assert.equal(args.spice_level,'mild');assert.equal(args.max_price,291.99);assert.equal(args.diet,'veg');assert.deepEqual(args.exclude_allergens,['peanuts']);
});
test('comparison defaults to current batch, never historical price or quantity',()=>{
 const past={...a,total_price:100,quantity:2};
 assert.deepEqual(comparisonRefs(undefined,[a,b],[[past,c]]),[a,b]);
 assert.deepEqual(comparisonRefs(['A','C'],[a,b],[[past,c]]),[a,c]);
});
test('colloquial comparison resolves two choices, but asks when both is ambiguous',async()=>{
 const {memory,hard}=liveConstraints(undefined,[],'Find vegetarian food under ₹300 without peanuts');
 const text='which is good on these both';assert.equal(comparisonIntent(text),'value');
 const calls:string[]=[];
 const call=async(name:string,args:Record<string,unknown>)=>{calls.push(name);assert.equal(args.max_price,300);assert.equal(args.diet,'veg');assert.deepEqual(args.exclude_allergens,['peanuts']);return {results:[{name:'Kitchen',dish:[a,b,c].find(d=>d.dish_id===args.dish_id)}]}};
 const ambiguous=await compareDishes(text,'value',[a,b,c],memory,hard,call,'en');assert.match(ambiguous.text,/Which two/);assert.equal(calls.length,0);
 const comparison=await compareDishes(text,'value',[a,b],memory,hard,call,'en');assert.match(comparison.text,/17 minutes faster/);assert.equal(comparison.suggestions?.[0].recommended_reason,'Balanced price, rating and delivery time');assert.deepEqual(calls,['search_restaurants','search_restaurants']);
});
test('budget conflict explains exact shortfall and affordable portions',()=>{
 const result=budgetConflict('en',{name:'Rice',price:228},2,47600,30000);
 for(const n of ['₹456','₹20','₹476','₹300','₹176','at most 1 portion'])assert(result.text.includes(n),result.text);
 assert.deepEqual(result.budgetConflict,{quantity:2});
});

import {adaptiveRecovery} from '../apps/backend/src/adaptive-recovery';
test('no cheaper mild result first proposes restoring the original budget without changing spice',async()=>{
 const {memory,hard}=liveConstraints(undefined,[],'Find vegetarian food under ₹300 without peanuts');
 memory.preferences.spice_level='mild';memory.preferences.cheaperThan=292;
 const probes:Record<string,unknown>[]=[];
 const result=await adaptiveRecovery(memory,hard,500,'profile',async(args)=>{probes.push(args);return {results:[{dish:a}]};});
 assert.equal(probes.length,1);assert.equal(probes[0].max_price,300);assert.equal(probes[0].spice_level,'mild');
 assert.equal(result.proposal?.kind,'restore_price');assert.equal(memory.preferences.cheaperThan,292);
});

import {explicitEta,relativeEta} from '../apps/backend/src/recovery';
import {portionQuote} from '../apps/backend/src/intelligence';
import {unsupportedExclusion} from '../apps/backend/src/genie-assistance';

test('budget qualifiers do not hide genuine ingredient exclusions',()=>{
 assert.equal(unsupportedExclusion('Can we add fruit without going over our budget?'),false);
 assert.equal(unsupportedExclusion('Find noodles without ajwain and without exceeding my budget'),true);
 assert.equal(unsupportedExclusion('Search without peanuts and ajwain'),true);
});
test('read-only quantity quotes and delivery edits bind to explicit values',()=>{
 assert.equal(portionQuote('How much would two portions cost?'),2);
 assert.equal(portionQuote('Uske do portions kitne ke padenge?'),2);
 assert.equal(portionQuote('Add two portions.'),undefined);
 assert.equal(relativeEta('I can wait another 15 minutes.',30),45);
 assert.equal(relativeEta('I can wait another 15 minutes.',undefined),undefined);
 assert.equal(explicitEta('What is available with a 30-minute delivery limit?'),30);
});

test('a colloquial non-veg correction persists through the spice clarification',()=>{
 const {memory}=liveConstraints(undefined,[],'Find vegetarian food under ₹500 without peanuts');
 applySearchPlan(memory,{action:'search',constraints:{diet:'veg'}},'These are veg dishes. I need non-veg food, spicy please.');
 const read=()=>refinementArgs(memory,{...memory.task,...memory.sticky},500);
 assert.equal(read().dish_diet,'nonveg');assert.equal(read().diet,undefined);
 assert.equal(read().spice_level,'hot');assert.deepEqual(read().exclude_allergens,['peanuts']);
 const pending={kind:'clarify_spice' as const,profileKey:'p',expiresAt:Date.now()+5000};
 assert.equal(resolveClarification(memory,pending,'mild','p'),'search');
 assert.equal(read().spice_level,'mild');assert.equal(read().dish_diet,'nonveg');
});

test('browse city and explicit preference reversals do not remove saved constraints',()=>{
 const {memory}=liveConstraints(undefined,[],'Find non-veg food under ₹500 without peanuts');
 memory.preferences.cheaperThan=224;
 memory.preferences.spice_level='mild';
 applySearchPlan(memory,{action:'search'},'Show me mumbail location food');
 assert.equal(memory.preferences.browse_city,'Mumbai');
 assert.equal(memory.preferences.cheaperThan,undefined);
 applySearchPlan(memory,{action:'search',query:'biryani'},'Biryani there?');
 applySearchPlan(memory,{action:'search',cheaper:true},'I dont care about price I want biryani');
 applySearchPlan(memory,{action:'search',spice:'mild'},'Ignore the spice level show me the biryani foods');
 const args=refinementArgs(memory,{...memory.task,...memory.sticky},1000);
 assert.equal(args.browse_city,'Mumbai');
 assert.equal(args.query,'biryani');
 assert.equal(args.max_price,1000);
 assert.equal(args.spice_level,undefined);
 assert.deepEqual(args.exclude_allergens,['peanuts']);
});

import {addressChangeRequest,collectAddress,hasUnitOrHouse,looksLikeAddress} from '../apps/backend/src/checkout-address';
test('an incomplete checkout address survives repetition and accepts the missing address line',()=>{
 assert.equal(addressChangeRequest('ok order these item but diffrent address'),true);
 const start=collectAddress(undefined,'ok order these item but diffrent address','same-location',0);
 assert.equal(start.draft,undefined);
 const area=collectAddress(start,'hsr layout 1st stage address order these item','same-location',1);
 assert.equal(area.draft,'hsr layout 1st stage');
 assert.equal(hasUnitOrHouse(area.draft!),false);
 assert.equal(collectAddress(area,'im already provoded check','same-location',2).draft,area.draft);
 const full=collectAddress(area,'Flat 12, 14th Main','same-location',3);
 assert.equal(full.draft,'Flat 12, 14th Main, hsr layout 1st stage');
 assert.equal(hasUnitOrHouse(full.draft!),true);
 const {memory}=liveConstraints(undefined,[],'');
 memory.checkoutAddress=full;
 assert.deepEqual(liveConstraints(JSON.parse(JSON.stringify(memory)),[],'').memory.checkoutAddress,full);
});

test('the address slot accepts short areas in multiple scripts without treating normal requests as location data',()=>{
 const pending=collectAddress(undefined,'a different address','same-location',0);
 for(const locality of ['Whitefield','Koramangala','Andheri West','Bandra','ಮಲ್ಲೇಶ್ವರಂ','अंधेरी पश्चिम']){
  assert.equal(looksLikeAddress(locality),false,locality);
  assert.equal(looksLikeAddress(locality,true),true,locality);
  assert.equal(collectAddress(pending,locality,'same-location',1).draft,locality);
 }
 for(const request of ['yes','go ahead','preview my cart','show me biryani','spicy food','I want something cheaper','where is my order?']){
  assert.equal(looksLikeAddress(request,true),false,request);
 }
 assert.equal(addressChangeRequest('Drop it off at Whitefield'),true);
 assert.equal(addressChangeRequest("Don't send it to Whitefield"),false);
 assert.equal(looksLikeAddress("Don't send it to Whitefield",true),false);
 assert.equal(addressChangeRequest("Deliver this item to Viman Nagar"),true);
 assert.equal(collectAddress(undefined,'Drop it off at Whitefield','same-location',1).draft,'Whitefield');
});

import {resolveDishName} from '../apps/backend/src/search-compiler';
test('catalogue spelling correction keeps every word of the requested dish',()=>{
 const names=['Mutton Biryani','Hyderabadi Chicken Biryani (Regular)','Grilled Chicken Bowl','Masala Dosa','Medu Vada'];
 for(const query of ['chikan biryani','chekan biryani','chicken biryani','chiken biriyani']){
  const result=resolveDishName(query,names)!;
  assert.equal(result.name,'chicken biryani');
  assert.deepEqual(names.filter(result.matches),['Hyderabadi Chicken Biryani (Regular)']);
 }
 assert.equal(resolveDishName('goat biryani',names),undefined);
 assert.equal(resolveDishName('bana dosa',['Bada Dosa','Dana Dosa']),undefined);
 const {memory}=liveConstraints(undefined,[],'Find non veg biryani under ₹500 without peanuts');
 applySearchPlan(memory,{action:'search',query:'biryani'},'I want chekan biryani');
 const args=refinementArgs(memory,{...memory.task,...memory.sticky},1000);
 assert.equal(args.query,'chekan biryani');
 assert.equal(args.dish_name_only,true);
 applySearchPlan(memory,{action:'search'},'Could you find chiken biriyani under ₹400?');
 const tightened=refinementArgs(memory,{...memory.task,...memory.sticky},1000);
 assert.equal(tightened.query,'chiken biriyani');
 assert.equal(tightened.max_price,400);
 assert.equal(args.max_price,500);
 assert.deepEqual(args.exclude_allergens,['peanuts']);
});

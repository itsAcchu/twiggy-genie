import {test} from 'node:test';
import assert from 'node:assert/strict';
import {budgetEdit,deliveryEdit,betterRating,applyBudgetEdit,applyDeliveryEdit,sessionOrderQuestion,validSearchReceipt} from '../apps/backend/src/constraint-refinement';
import {liveConstraints,refinementArgs,setOptions} from '../apps/backend/src/intelligence';
import {reviewOptions,pendingReview,pendingReviewMutation} from '../apps/backend/src/dialogue-router';
import type {GenieSuggestion} from '../packages/guide/assistant';
test('explicit budget and deadline edits retain original budget and hard protections',()=>{
 assert.equal(budgetEdit('Actually, reduce my budget to ₹300.'),300);
 assert.equal(budgetEdit('My budget is ₹500.'),500);
 assert.equal(budgetEdit('Increase my budget to 750 rupees'),750);
 assert.equal(budgetEdit('Reduce my budget to ₹300 and place an order'),undefined);
 assert.equal(deliveryEdit('I need delivery within 30 minutes.'),30);
 assert.equal(deliveryEdit('30min delivery'),30);
 assert.equal(deliveryEdit('30 min',true),30);
 assert.equal(deliveryEdit('30 min'),undefined);
 assert.equal(deliveryEdit('30min delivery and add it'),undefined);
 const {memory}=liveConstraints(undefined,[],'Find spicy vegetarian food under ₹500 without peanuts');
 memory.originalBudget=500;memory.preferences.cheaperThan=450;memory.preferences.spice_level='hot';
 applyDeliveryEdit(memory,30);applyBudgetEdit(memory,300);
 const state=liveConstraints(JSON.parse(JSON.stringify(memory)),[],'What is my current budget?');
 const args=refinementArgs(state.memory,state.hard,1000);
 assert.equal(state.memory.originalBudget,500);assert.equal(args.max_price,300);
 assert.equal(args.max_eta_minutes,30);assert.equal(args.spice_level,'hot');
 assert.equal(args.diet,'veg');assert.deepEqual(args.exclude_allergens,['peanuts']);
 applyBudgetEdit(state.memory,1200);
 assert.equal(refinementArgs(state.memory,{...state.hard,max_price:1200},1000).max_price,1000);
});
const dish=(id:string):GenieSuggestion=>({dish_id:id,name:'Dosa '+id,restaurant_name:'Sample',restaurant_id:'r',price:272,total_price:292,eta_minutes:27,diet:'veg',jain_friendly:false,spice_level:'hot',rating:4.2,allergens:['gluten'],allergen_data_complete:true});
test('search receipt validation rejects budget, deadline, rating, diet and allergen violations',()=>{
 const profile={diet:'nonveg' as const,allergens:[],budgetPaise:100000};
 const args={max_price:300,max_eta_minutes:30,diet:'veg',exclude_allergens:['peanuts'],min_rating:4.1,spice_level:'hot'};
 const valid=dish('1');
 const check=(d:unknown)=>validSearchReceipt({results:[{dish:d}]},args,profile);
 assert(check(valid));assert(check({...valid,spice_level:'extra_hot'}));
 for(const override of [{total_price:361},{eta_minutes:31},{rating:4},{diet:'nonveg'},{allergens:['peanut']},{allergen_data_complete:false},{spice_level:'mild'},{eta_minutes:undefined}])assert(!check({...valid,...override}),JSON.stringify(override));
 assert(!validSearchReceipt({results:[{dish:valid}]},{}, {...profile,budgetPaise:29000}));
 assert(!validSearchReceipt({},args,profile));assert(validSearchReceipt({results:[]},args,profile));
});
test('numbered clarification survives memory reload and cannot accidentally order option nine',async()=>{
 const {memory,hard}=liveConstraints(undefined,[],'Find food under ₹500');
 const options=Array.from({length:9},(_,i)=>dish(String(i+1)));
 setOptions(memory,options,'p');
 const out=await reviewOptions({options,ambiguous:true},memory,hard,'p',async()=>{throw Error('unexpected tool')},'en');
 assert.match(out.text,/9\. Dosa 9.*₹292.*27 min/);
 const state=liveConstraints(JSON.parse(JSON.stringify(memory)),[],'9');
 assert.equal(pendingReview(state.memory,'p','9')?.options[0].dish_id,'9');
 assert(pendingReviewMutation('add option 9',state.memory,'p'));
});
test('rating and session-order intents are read only and receipt ids survive history rollover',()=>{
 assert(betterRating('Find something better rated.'));
 assert(!betterRating('Find something better rated and buy it'));
 assert(sessionOrderQuestion('Did you place any order?'));
 assert(!sessionOrderQuestion('Place an order'));
 const {memory}=liveConstraints(undefined,[],'Find food');
 memory.sessionOrderIds=['15fa0d46-0f49-4aad-9a3b-dd7ea4e5d77a'];
 let state=memory;
 for(let i=0;i<30;i++)state=liveConstraints(JSON.parse(JSON.stringify(state)),[],'What is my current budget?').memory;
 assert.deepEqual(state.sessionOrderIds,memory.sessionOrderIds);
});
const base=process.env.GENIE_ROUTER_TEST_BASE_URL;
test('Pune live regression: revised budget, deadline, rating and chat-scoped verified orders',{skip:!base},async()=>{
 const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Pune',diet:'nonveg',allergens:[],budget:1000})});
 assert(r.ok,await r.clone().text());
 const {token}=await r.json(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 let conversation_id:string|undefined;
 async function turn(message:string){
  const res=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id})});
  const raw=await res.text();assert(res.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(block=>{const e=block.match(/^event: (.+)$/m),d=block.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;
  return {raw,calls:events.filter(e=>e.event==='tool_start').map(e=>e.data),options:(events.find(e=>e.event==='suggestions')?.data??[]) as GenieSuggestion[],text:events.filter(e=>e.event==='text').map(e=>e.data.delta).join('')};
 }
 const initial=await turn('My budget is ₹500.');assert(initial.options.length,initial.raw);
 const veg=await turn('Find spicy vegetarian food without peanuts.');
 for(const query of ['I need delivery within 30 minutes.','30min delivery','Actually, reduce my budget to ₹300.']){
  const result=await turn(query);
  assert(result.calls.length,result.raw);assert.equal(result.calls[0].args.max_eta_minutes,30,result.raw);
  const cap=query.includes('₹300')?300:500;
  assert.equal(result.calls[0].args.max_price,cap,result.raw);
  assert(result.options.every(d=>d.total_price<=cap&&d.eta_minutes<=30),result.raw);
 }
 const rating=await turn('Find something better rated.');
 assert(rating.calls.every(c=>c.name==='search_restaurants'&&c.args.max_price<=300&&c.args.max_eta_minutes<=30),rating.raw);
 assert(rating.options.every(d=>d.total_price<=300&&d.eta_minutes<=30),rating.raw);
 assert.match((await turn('What was my original budget?')).text,/Original chat budget: ₹500/);
 assert.match((await turn('What is my current budget?')).text,/Current effective budget: ₹300/);
 const no=await turn('Did you place any order?');assert.match(no.text,/No verified order receipt/);assert.equal(no.calls.length,0);
 conversation_id=undefined;
 const fresh=await turn('My budget is ₹500.');assert(fresh.options.length,fresh.raw);
 await turn('Add the first one to my cart');await turn('yes');
 const orders=await fetch(base+'/api/orders',{headers}).then(r=>r.json());
 assert.equal(orders.length,1);
 const yes=await turn('Did you place any order?');assert.match(yes.text,/Verified order receipts from this chat/);assert(yes.text.includes(orders[0].order_id),yes.raw);
 conversation_id=undefined;
 const separate=await turn('Did you place any order?');assert.match(separate.text,/No verified order receipt/);assert(!separate.text.includes(orders[0].order_id));
 assert.equal((await fetch(base+'/api/orders',{headers}).then(r=>r.json())).length,1);
});

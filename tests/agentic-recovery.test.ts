import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rememberConstraints,setOptions,activeOptions,historicalOptions,offerDecision,pendingDecision,applyDecision,refinementArgs} from '../apps/backend/src/intelligence';
import {recoveryQuestion} from '../apps/backend/src/recovery';
import {semanticSchema} from '../apps/backend/src/semantic-intent';
const item={dish_id:'D1',name:'Dosa',restaurant_name:'Kitchen',price:272,total_price:292,eta_minutes:24,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true};
function fixture(){const r=rememberConstraints(undefined,[],'Find mild vegetarian food under ₹300 within 30 minutes without peanuts');setOptions(r.memory,[item],'p');r.memory.preferences.cheaperThan=292;setOptions(r.memory);return r}
test('failed refinement keeps historical references but cannot authorize selection',()=>{
 const r=fixture();assert.equal(activeOptions(r.memory),undefined);assert.deepEqual(historicalOptions(r.memory,Date.now(),'p'),[item]);assert.equal(historicalOptions(r.memory,Date.now(),'different'),undefined);assert.equal(historicalOptions(r.memory,Date.now()+31*60_000,'p'),undefined);
 const next=rememberConstraints(JSON.parse(JSON.stringify(r.memory)),[],'Compare options');assert.equal(historicalOptions(next.memory)?.[0].dish_id,'D1');
 assert.equal(historicalOptions(rememberConstraints(next.memory,[],'Find Jain food').memory),undefined);
});
test('verified recovery proposes one bounded ETA change and never modifies constraints before approval',async()=>{
 const r=fixture(),calls:any[]=[];
 const question=await recoveryQuestion(r.memory,r.hard,500,'p',[item],async(args,eta)=>{calls.push({args,eta});return {results:[{dish:{...item,total_price:250,eta_minutes:40}}]}},'en');
 assert.match(question!,/45 minutes/);assert.equal(calls[0].args.max_price,291.99);assert.equal(calls[0].args.spice_level,'mild');assert.deepEqual(calls[0].args.exclude_allergens,['peanuts']);assert.equal(r.hard.max_eta_minutes,30);
 const pending=pendingDecision(r.memory,'p')!;assert.equal(pending.kind,'extend_eta');assert.equal(pendingDecision(r.memory,'wrong'),undefined);assert.equal(pendingDecision(r.memory,'p',Date.now()+6*60_000),undefined);
 const hard=applyDecision(r.memory,pending);assert.equal(hard.max_eta_minutes,45);assert.equal(hard.max_price,300);assert.deepEqual(hard.exclude_allergens,['peanuts']);assert.equal(r.memory.preferences.spice_level,'mild');assert.equal(r.memory.preferences.cheaperThan,292);assert.equal(r.memory.decision,null);
});
test('no viable cheaper result offers exact original budget rather than silent relaxation',async()=>{
 const r=fixture();const q=await recoveryQuestion(r.memory,r.hard,500,'p',[item],async()=>({results:[]}), 'en');
 assert.match(q!,/original budget/);assert.equal(r.memory.preferences.cheaperThan,292);
 const hard=applyDecision(r.memory,pendingDecision(r.memory,'p')!);assert.equal(refinementArgs(r.memory,hard,500).max_price,300);assert.equal(hard.max_eta_minutes,30);assert.equal(r.memory.preferences.spice_level,'mild');
});
test('semantic interpreter output cannot encode order permission or constraint changes',()=>{
 for(const intent of ['place_order','add_to_cart','remove_allergens','extend_eta'])assert(!semanticSchema.safeParse({intent}).success);
 assert.deepEqual(semanticSchema.parse({intent:'compare_value',max_price:999,confirmation_id:'fake'}),{intent:'compare_value'});
});
const base=process.env.TEST_BASE_URL;
async function session(city='Bengaluru'){
 const response=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city,diet:'veg',allergens:['peanuts'],budget:1000})});assert(response.ok);
 const {token}=await response.json(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};let conversation_id:string|undefined;
 const get=(p:string)=>fetch(base+p,{headers}).then(r=>r.json());
 return {get,async turn(message:string){
  const res=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await res.text();assert(res.ok);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  return {raw,events,tools,options:events.find(e=>e.event==='suggestions')?.data??[],preview:events.find(e=>e.event==='preview')?.data,text:events.filter(e=>e.event==='text').map(e=>e.data.delta).join('')};
 }};
}
test('reported failed journey: zero results, yes, review, historical comparison and no accidental order',{skip:!base},async()=>{
 const s=await session();await s.turn('Find something spicy vegetarian under ₹300, no peanuts, within 30 minutes.');
 const mild=await s.turn('Make it less spicy.');assert(mild.options.length,mild.raw);
 const cheap=await s.turn('Find something cheaper.');assert(cheap.tools.every(t=>t.name==='search_restaurants'));assert(cheap.tools[0].args.spice_level==='mild');assert.equal(cheap.options.length,0,cheap.raw);
 {
  assert.match(cheap.text,/\?|\?$/);const cmp=await s.turn('Compare the first and second options.');
  if(mild.options.length>=2){assert.equal(cmp.options.length,2,cmp.raw);assert(cmp.events.some(e=>e.event==='suggestion_state'&&e.data.active===false));const better=await s.turn('Which dish is better?');assert.equal(better.options.length,2,better.raw);}
  const yes=await s.turn('yes');assert(yes.tools.some(t=>t.name==='search_restaurants'),yes.raw);assert(!yes.preview);assert(!yes.tools.some(t=>t.name==='place_order'));
 }
 const review=await s.turn('review');assert.match(review.text,/empty/i);assert.deepEqual(review.tools.map(t=>t.name),['view_cart']);
 assert.equal((await s.get('/api/orders')).length,0);assert.equal((await s.get('/api/cart')).items.length,0);
});
test('yes answers a recovery question before review, never confirms an order',{skip:!base},async()=>{
 const s=await session();await s.turn('Find something spicy vegetarian under ₹300, no peanuts, within 30 minutes.');
 const mild=await s.turn('Make it less spicy.');assert(mild.options.length,mild.raw);
 const cheaper=await s.turn('Find something cheaper.');assert(cheaper.tools.length);assert.equal(cheaper.options.length,0,cheaper.raw);
 {
  const yes=await s.turn('yes');assert(yes.tools.some(t=>t.name==='search_restaurants'),yes.raw);assert(!yes.preview);assert(!yes.tools.some(t=>t.name==='place_order'));
  const review=await s.turn('review');assert.deepEqual(review.tools.map(t=>t.name),['view_cart']);assert.match(review.text,/empty/i);
  if(yes.options.length>=2){const cmp=await s.turn('Compare the first and second options.');assert.equal(cmp.options.length,2,cmp.raw);const better=await s.turn('Which dish is better?');assert.equal(better.options.length,2,better.raw);}
 }
 assert.equal((await s.get('/api/orders')).length,0);assert.equal((await s.get('/api/cart')).items.length,0);
});
// 30 complete multi-turn journeys across all six catalogue cities. Each is
// independent, uses a real account/token, and tests search + failed refinement
// or choice + follow-up + consent boundaries. Catalogue availability may vary.
const cities=['Bengaluru','Delhi','Mumbai','Hyderabad','Chennai','Pune'];
for(const city of cities)for(const scenario of ['accept','decline','compare','bare-confirm','select-preview'] as const){
 test('journey '+city+' '+scenario,{skip:!base},async()=>{
  const s=await session(city);
  const initial=await s.turn('Find cheap vegetarian food under ₹1000 without peanuts');assert(initial.options.length,initial.raw);
  const a=initial.options[0];assert(initial.options.every((d:any)=>['veg','jain'].includes(d.diet)&&!d.allergens.includes('peanuts')&&d.total_price<=1000));
  if(scenario==='select-preview'){
   const pick=await s.turn('Add the first one');assert(pick.preview,pick.raw);assert.equal(pick.preview.items[0].dish_id,a.dish_id);const cancel=await s.turn('no');assert(!cancel.tools.some(t=>t.name==='place_order'));assert.equal((await s.get('/api/cart')).items.length,1);
  }else{
   const failed=await s.turn('Find something cheaper');assert(failed.tools.every(t=>t.name==='search_restaurants'));assert.equal(failed.options.length,0,failed.raw);
   if(scenario==='accept'){const next=await s.turn('yes');assert(next.tools.some(t=>t.name==='search_restaurants'),next.raw);assert(next.options.length,next.raw);assert(!next.preview);}
   if(scenario==='decline'){const next=await s.turn('no');assert.match(next.text,/keep your current limits/);assert.equal(next.tools.length,0);}
   if(scenario==='compare'){const cmp=await s.turn('Compare the first and second options');if(initial.options.length>=2){assert.equal(cmp.options.length,2,cmp.raw);assert(cmp.events.some(e=>e.event==='suggestion_state'&&!e.data.active));}const choose=await s.turn('Add the first one');assert(!choose.preview);assert(!choose.tools.some(t=>t.name==='add_to_cart'));}
   if(scenario==='bare-confirm'){const next=await s.turn('place order');assert(!next.tools.some(t=>t.name==='place_order'));assert(!next.preview);}
   assert.equal((await s.get('/api/cart')).items.length,0);
  }
  assert.equal((await s.get('/api/orders')).length,0);
 });
}

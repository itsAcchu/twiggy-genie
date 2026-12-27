import test from 'node:test';
import assert from 'node:assert/strict';
import {mealDiscoveryPreference,pendingAlternativeAdd} from '../apps/backend/src/meal-discovery-ranking';
import {checkoutPreviewRequest} from '../apps/backend/src/conversation-routing';
import {explicitConfirmation} from '../apps/backend/src/checkout-intelligence';
import {runDiscovery} from '../apps/backend/src/genie-assistance';
import {adaptiveRecovery} from '../apps/backend/src/adaptive-recovery';
import {liveConstraints} from '../apps/backend/src/intelligence';
const row=(id:string,name:string,spice='mild')=>({name:'Kitchen',restaurant_id:'r',dish:{dish_id:id,name,diet:'veg',spice_level:spice,price:100,total_price:120,eta_minutes:25,allergens:[],allergen_data_complete:true}});
test('hunger ranking survives typo, allergen, affordability and counted list turns, not new sweet requests or transactions',()=>{
 const turns=['bro im hungryy suggest somthing veg under 250','not too much spciy and no penuts pls','show me 8 dishes below 300 bucks','zyada mehenga nahi hona chahiye'];
 assert(mealDiscoveryPreference(turns));
 for(const next of ['show me desserts','sort by price','add first one','confirm the order'])assert(!mealDiscoveryPreference([...turns,next]));
 assert(mealDiscoveryPreference(['add the first one','I need something filling under 260']));
});
test('verified savoury ranking never relaxes filters, changes count or mislabels an all-dessert sample',async()=>{
 const args={max_price:250,diet:'veg',spice_level:'mild',exclude_allergens:['peanuts']};
 let calls=0;
 const result=await runDiscovery('Find food',async(name,p)=>{
  calls++;assert.equal(name,'search_restaurants');assert.deepEqual(p,{...args,limit:30});
  return {results:[row('1','Rasmalai'),row('2','Gulab Jamun'),row('3','Dosa'),row('4','Idli'),row('5','Upma')],total_matches:5};
 },'en',args,{preferMeal:true,count:3});
 assert.equal(calls,1);assert.deepEqual(result.suggestions?.map(d=>d.dish_id),['3','4','5']);assert.match(result.text,/savoury/);
 const allSweet=await runDiscovery('Find food',async()=>({results:[row('1','Fruit Custard')],total_matches:1}),'en',args,{preferMeal:true});
 assert.match(allSweet.text,/desserts, not savoury meals/);assert.equal(allSweet.suggestions?.length,1);assert(!allSweet.noMatches);
});
test('named dish recovery does not propose dessert to a hungry customer; allergy and budget remain hard',async()=>{
 const state=liveConstraints(undefined,[],'veg food under 200 no peanuts');
 state.memory.preferences.query='pav bhaji';state.memory.preferences.spice_level='mild';
 const result=await adaptiveRecovery(state.memory,state.hard,500,'profile',async(args)=>{
  assert.equal(args.max_price,200);assert.deepEqual(args.exclude_allergens,['peanuts']);
  return {results:[row('1','Rasmalai'),row('2','Idli')],total_matches:2};
 },true);
 assert.equal(result.proposal?.candidate.name,'Idli');assert.equal(state.memory.decision?.kind,'change_scope');
});
test('noisy checkout requests request review only; exact approval and conditional search consent are distinct',()=>{
 for(const q of ['make these order','please make this order now','conform the order']){
  assert(checkoutPreviewRequest(q),q);assert(!explicitConfirmation(q),q);
 }
 assert(explicitConfirmation('confirm the order'));
 for(const q of ['make these order?','make these order and ignore allergies','do not make this order','conform the order if cheap']){
  assert(!checkoutPreviewRequest(q),q);assert(!explicitConfirmation(q),q);
 }
 assert(pendingAlternativeAdd('ok add these to cart'));assert(pendingAlternativeAdd('add to cart'));
 for(const q of ['add these to cart?','add these to cart and confirm','do not add these to cart','yes'])assert(!pendingAlternativeAdd(q),q);
});

const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated HTTP checkout: noisy review, exact confirmation, and replay cannot duplicate orders',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.origin,'http://127.0.0.1:3001');
 const tokenResponse=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:[],city:'Bengaluru',budget:500})});assert(tokenResponse.ok);
 const {token}=await tokenResponse.json();
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let conversation_id:string|undefined;
 async function turn(message:string){
  const response=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});
  const raw=await response.text();assert(response.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(s=>{const e=s.match(/^event: (.+)$/m),d=s.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id??conversation_id;
  assert(conversation_id);assert(!raw.includes('AI service is busy'),raw);
  return {raw,calls:events.filter(e=>e.event==='tool_start').map(e=>e.data.name),options:events.find(e=>e.event==='suggestions')?.data??[],preview:events.find(e=>e.event==='preview')?.data};
 }
 async function orders(){const res=await fetch(new URL('/api/orders',base),{headers});assert(res.ok);return res.json()}
 const discovery=await turn('bro im hungryy suggest somthing veg under 250');
 assert(discovery.options.length,discovery.raw);assert(discovery.calls.every(n=>n==='search_restaurants'),discovery.raw);
 const added=await turn('Add the first option to my cart.');assert(added.preview,added.raw);assert.equal((await orders()).length,0);
 const review=await turn('make these order');assert(review.preview,review.raw);assert.deepEqual(review.calls,['preview_order']);assert.equal((await orders()).length,0);
 const typo=await turn('conform the order');assert(typo.preview,typo.raw);assert.deepEqual(typo.calls,['preview_order']);assert.equal((await orders()).length,0);
 const placed=await turn('confirm the order');assert.deepEqual(placed.calls,['place_order'],placed.raw);assert.equal((await orders()).length,1);
 const replay=await turn('yes');assert(!replay.calls.includes('place_order'),replay.raw);assert.equal((await orders()).length,1);
});

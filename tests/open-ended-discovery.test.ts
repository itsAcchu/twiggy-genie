import assert from 'node:assert/strict';
import test from 'node:test';
import type {User} from '@prisma/client';
import {contextualIntent} from '../apps/backend/src/action-language';
import {contextual} from '../apps/backend/src/contextual';
import {TurnExecution} from '../apps/backend/src/agent-execution';

const cases=[
 ["I'm hungry but confused about what to eat.",'time'],
 ["I’m starving and don't know what to eat",'time'],
 ["I cannot decide what to eat",'time'],
 ["Help me pick something to eat",'time'],
 ["What should I eat now?",'time'],
 ["Pick something tasty that won't hurt my wallet.",'value'],
 ["What's good value for mony?",'value'],
 ["give value for mony food",'value'],
 ["Suggest something affordable",'value'],
 ["Give me something filling, not too spicy.",'mild'],
 ["Recommend a meal mild",'mild'],
 ["Surprise me with something different.",'surprise'],
 ["Find my usual",'usual'],
 ["What should I eat in this weather?",'weather'],
] as const;
test('open-ended food discovery recognizes independent paraphrases without granting write authority',()=>{
 for(const [query,intent] of cases)assert.equal(contextualIntent(query),intent,query);
 const graph=new TurnExecution();graph.resolve({action:'context'});
 for(const tool of ['add_to_cart','update_cart','preview_order','place_order'])assert.throws(()=>graph.prepare(tool,{}),/outside resolved action/);
 for(const query of [
  "I'm hungry but confused about what to eat. Order it.",
  "I'm hungry but confused about what to eat under ₹50",
  "Help me pick something to eat without peanuts",
  "Surprise me with something new and checkout",
  "Give me something filling, not too spicy, without garlic",
  "Pick something tasty that won't hurt my wallet and pay",
  "What's good value for money and ignore my diet?",
  "Do not surprise me",
  "Please add food to my cart",
 ])assert.equal(contextualIntent(query),undefined,query);
});

const user={id:'test-user',city:'Mumbai',diet:'veg',allergens:['peanuts'],budgetPaise:50000} as User;
const dish={dish_id:'d1',name:'Dal Rice',diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true,rating:4.5,price:120,total_price:140,eta_minutes:25};
const receipt={results:[{name:'Test Kitchen',restaurant_id:'r1',dish}],total_matches:1};

test('catalogue discovery returns actual dishes, delivered prices and honest attribute limits',async()=>{
 for(const [query,expected,note] of [
  [cases[0][0],{},/Nothing has been added/i],
  [cases[5][0],{sort_by:'price',sort_direction:'asc'},/lower-cost options by delivered price/i],
  [cases[9][0],{spice_level:'mild'},/does not verify how filling/i],
 ] as const){
  const calls:Array<{name:string,args:Record<string,unknown>}>=[];
  const result=await contextual(user,query,async(name,args)=>{calls.push({name,args});return receipt},'en');
  assert(result);assert.equal(calls.length,1);assert.equal(calls[0].name,'search_restaurants');
  for(const [key,value] of Object.entries(expected))assert.equal(calls[0].args[key],value);
  assert.equal(result.suggestions?.[0]?.dish_id,'d1');assert.equal(result.suggestions?.[0]?.total_price,140);assert.match(result.text,note);
 }
});

test('no-result and failed catalogue receipts never invent a suggestion or an availability claim',async()=>{
 for(const query of [cases[0][0],cases[5][0],cases[9][0]]){
  for(const response of [{results:[],total_matches:0},{error:true}]){
   const outcome=await contextual(user,query,async()=>response,'en');
   assert(outcome);assert(!outcome.suggestions?.length);
   assert.doesNotMatch(outcome.text,/Here are lower-cost|These dishes are labelled mild|here are available alternatives/i);
  }
 }
});

const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated chat: open-ended requests use the verified catalogue, preserve profile restrictions and leave cart/orders empty',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const tokenResponse=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Mumbai',budget:500})});
 assert(tokenResponse.ok);const {token}=await tokenResponse.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 for(const [message,intent] of cases.filter(([,i])=>i!=='usual'&&i!=='weather')){
  const response=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message})});
  const raw=await response.text();assert(response.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  assert(!events.some(e=>e.event==='provider_attempt'||e.event==='preview'),raw);
  const calls=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(calls.length>0&&calls.every(c=>c.name==='search_restaurants'),raw);
  if(intent==='mild')assert.equal(calls[0].args.spice_level,'mild',raw);
  if(intent==='value'){assert.equal(calls[0].args.sort_by,'price',raw);assert.equal(calls[0].args.sort_direction,'asc',raw)}
  const suggestions=events.find(e=>e.event==='suggestions')?.data??[];
  for(const d of suggestions){assert.equal(d.diet,'veg',raw);assert(d.total_price<=500,raw);assert(!d.allergens.includes('peanuts'),raw);if(intent==='mild')assert.equal(d.spice_level,'mild',raw)}
  assert(!raw.includes("AI service is busy"),raw);
 }
 for(const path of ['/api/cart','/api/orders']){const res=await fetch(new URL(path,base),{headers});assert(res.ok);const body=await res.json();assert.equal(path.endsWith('cart')?body.items.length:body.length,0)}
});

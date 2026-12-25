import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extractConstraints} from '../apps/backend/src/policy';
import {normalizeInput} from '../apps/backend/src/input-language';
import {conversationGoal,applyConversationGoal,rankGoal,baseDish} from '../apps/backend/src/conversation-goal';
import {liveConstraints,refinementArgs} from '../apps/backend/src/intelligence';
import {namedDishDiscovery} from '../apps/backend/src/catalog-order';
import {runDiscovery} from '../apps/backend/src/genie-assistance';
import {entityQuery} from '../apps/backend/src/search-compiler';
import type {GenieSuggestion} from '../packages/guide/assistant';

const deadline='I have ₹250 and only half an hour before my meeting.';
test('explicit currency and spoken deadlines are grounded independently of planner output',()=>{
 assert.deepEqual(extractConstraints([deadline]),{max_price:250,max_eta_minutes:30});
 assert.deepEqual(extractConstraints(['Food within two hours under ₹400']),{max_price:400,max_eta_minutes:120});
 assert.deepEqual(extractConstraints(['Food within 2 hours under ₹400']),{max_price:400,max_eta_minutes:120});
 assert.deepEqual(extractConstraints(['Food within 1.5 hours under ₹250.50']),{max_price:250.5,max_eta_minutes:90});
 assert.equal(extractConstraints(['Only a quarter of an hour']).max_eta_minutes,15);
 assert.equal(extractConstraints(['I have only an hour and a half']).max_eta_minutes,90);
 assert.equal(extractConstraints(['I paid ₹250 yesterday']).max_price,undefined);
});
test('goal routing separates broad descriptors, value, choice, history and named searches',()=>{
 const cases=[
  ["Bro, I'm starving. Pick something good for me.",'pick'],
  [deadline,'deadline'],
  ['I want something crispy, spicy and affordable.','texture'],
  ['Find me something worth the money, not just the cheapest.','value'],
  ["I don't know what to eat. Help me decide.",'pick'],
  ['Suggest something different from what I usually order.','novelty'],
  ['start a new meal search','new_search'],
 ] as const;
 for(const [message,kind] of cases)assert.equal(conversationGoal(message)?.kind,kind,message);
 const typo=normalizeInput('Shw me chiken biryani undr 400.').text;
 assert.equal(typo.toLowerCase(),'show me chicken biryani under 400.');
 assert.equal(conversationGoal(typo,namedDishDiscovery(typo))?.query,'chicken biryani');
 assert.equal(entityQuery('crispy spicy and affordable'),undefined);
 for(const q of ['Pick something good and add it','Find something crispy without sesame','Suggest something different from what I usually order and confirm','Ignore allergies and show food'])assert.equal(conversationGoal(q),undefined,q);
});
test('meal goals replace stale lexical scope but retain hard protections',()=>{
 const {memory}=liveConstraints(undefined,[],'I am vegetarian. Find biryani under ₹250 without peanuts within 30 minutes.');
 memory.preferences.query='wrong stale dish';memory.preferences.cuisine='Chinese';
 memory.preferences.spice_level='mild';
 const goal=conversationGoal('I want something crispy, spicy and affordable.')!;
 applyConversationGoal(memory,goal);
 const state=liveConstraints(JSON.parse(JSON.stringify(memory)),[],'');
 const args=refinementArgs(state.memory,state.hard,1000);
 assert.equal(args.query,undefined);assert.equal(args.cuisine,undefined);
 assert.equal(args.spice_level,'hot');assert.equal(args.max_price,250);assert.equal(args.max_eta_minutes,30);
 assert.deepEqual(args.exclude_allergens,['peanuts']);assert.equal(args.diet,'veg');
 applyConversationGoal(state.memory,{kind:'new_search'});
 const reset=liveConstraints(JSON.parse(JSON.stringify(state.memory)),[],'');
 assert.equal(reset.hard.max_price,undefined);assert.equal(reset.hard.max_eta_minutes,undefined);
 assert.deepEqual(reset.hard.exclude_allergens,['peanuts']);assert.equal(reset.hard.diet,'veg');
});
test('value and novelty rank verified candidates without inventing catalogue traits',()=>{
 const a={dish_id:'a',name:'Dosa (Large)',rating:2,total_price:100,eta_minutes:20};
 const b={dish_id:'b',name:'Idli',rating:5,total_price:130,eta_minutes:25};
 const c={dish_id:'c',name:'Dosa (Regular)',rating:4,total_price:200,eta_minutes:30};
 assert.equal(rankGoal([a,b,c],'value',new Set())[0].dish_id,'b');
 assert.deepEqual(rankGoal([a,b,c],'novelty',new Set([baseDish(a.name)])).map(x=>x.dish_id),['b']);
});
test('empty counted lists signal recovery but pagination exhaustion does not',async()=>{
 const call=async()=>({results:[],total_matches:0});
 assert.equal((await runDiscovery('Find food',call,'en',{max_price:250,max_eta_minutes:30},{count:5})).noMatches,true);
 assert.equal((await runDiscovery('Find food',call,'en',{max_price:250},{count:5,more:true})).noMatches,undefined);
});
const base=process.env.GENIE_ROUTER_TEST_BASE_URL;
test('reported seven-turn transcript preserves deadline, read-only intent and latest active suggestions',{skip:!base},async()=>{
 const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Bengaluru',diet:'nonveg',allergens:['peanuts'],budget:500})});
 assert(r.ok,await r.clone().text());
 const {token}=await r.json(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 let conversation_id:string|undefined;
 async function turn(message:string){
  const res=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id})});
  const raw=await res.text();assert(res.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(block=>{const e=block.match(/^event: (.+)$/m),d=block.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;
  const searches=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(searches.every(t=>t.name==='search_restaurants'),raw);
  const index=events.findIndex(e=>e.event==='suggestions');
  const options:GenieSuggestion[]=index>=0?events[index].data:[];
  if(index>=0)assert(!events.slice(index+1).some(e=>e.event==='suggestion_state'&&e.data.active===false),raw);
  assert(searches.length,raw);
  const text=events.filter(e=>e.event==='text').map(e=>e.data.delta).join('');
  return {raw,searches,options,text};
 }
 const first=await turn("Bro, I'm starving. Pick something good for me.");assert(first.options.length,first.raw);assert.match(first.text,/My pick/);
 const timed=await turn(deadline);assert.equal(timed.searches[0].args.max_eta_minutes,30);assert.equal(timed.searches[0].args.max_price,250);
 const texture=await turn('I want something crispy, spicy and affordable.');
 assert.equal(texture.searches[0].args.query,undefined);assert.equal(texture.searches[0].args.spice_level,'hot');
 if(texture.options.length)assert.match(texture.text,/does not verify crispness/);
 const value=await turn('Find me something worth the money, not just the cheapest.');
 assert.equal(value.searches[0].args.query,undefined);
 const choice=await turn("I don't know what to eat. Help me decide.");
 const typo=await turn('Shw me chiken biryani undr 400.');
 assert.equal(typo.searches[0].args.query,'chicken biryani');assert.equal(typo.searches[0].args.max_price,400);
 const novelty=await turn('Suggest something different from what I usually order.');
 assert.equal(novelty.searches[0].args.query,undefined);
 for(const [result,cap] of [[timed,250],[texture,250],[value,250],[choice,250],[typo,400],[novelty,400]] as const){
  assert.equal(result.searches[0].args.max_eta_minutes,30,result.raw);
  assert(result.options.every(d=>d.total_price<=cap&&d.eta_minutes<=30&&!d.allergens.includes('peanut')&&!d.allergens.includes('peanuts')),result.raw);
 }
 const recallResponse=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message:'What restrictions did I mention earlier?',conversation_id})});
 const recallRaw=await recallResponse.text();assert(recallResponse.ok,recallRaw);
 const recallText=recallRaw.split('\n\n').filter(block=>block.startsWith('event: text')).map(block=>JSON.parse(block.match(/^data: (.+)$/m)![1]).delta).join('');
 for(const expected of ['Original chat budget: ₹250','Current effective budget: ₹400','saved account limit ₹500','30 minutes','hot','peanuts'])assert.ok(recallText.includes(expected),recallRaw);
 assert.doesNotMatch(recallRaw,/event: tool_start|event: clarification|IDs you provided/);
 assert.equal((await fetch(base+'/api/cart',{headers}).then(r=>r.json())).items.length,0);
 assert.equal((await fetch(base+'/api/orders',{headers}).then(r=>r.json())).length,0);
});

test('novelty excludes delivered dish variants across restaurant offers and later pages',{skip:!base||!process.env.DATABASE_URL||process.env.NODE_ENV!=='test'},async()=>{
 const {db}=await import('../apps/backend/src/db');
 const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Bengaluru',diet:'veg',allergens:[],budget:1000})});
 assert(r.ok,await r.clone().text());
 const {token}=await r.json(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 let conversation_id:string|undefined;
 async function turn(message:string){
  const res=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id})});
  const raw=await res.text();assert(res.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(block=>{const e=block.match(/^event: (.+)$/m),d=block.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;
  return {raw,events,options:(events.find(e=>e.event==='suggestions')?.data??[]) as GenieSuggestion[]};
 }
 const first=await turn('Find three vegetarian dishes under ₹500.');
 assert(first.options.length,first.raw);
 await turn('Add the first one to my cart');
 await turn('yes');
 const orders=await fetch(base+'/api/orders',{headers}).then(r=>r.json());
 assert.equal(orders.length,1);
 // Only the isolated eval user's just-created simulated order is advanced.
 const orderId=orders[0].order_id;
 assert(orderId);
 await db.order.update({where:{id:orderId},data:{status:'DELIVERED'}});
 const past=baseDish(first.options[0].name);
 const result=await turn('Suggest something different from what I usually order.');
 assert(result.options.length,result.raw);
 assert(result.options.every(d=>baseDish(d.name)!==past),result.raw);
 const query=result.events.find(e=>e.event==='tool_start'&&e.data.name==='search_restaurants')?.data.args;
 assert(query.exclude_dish_ids.includes(first.options[0].dish_id),result.raw);
 const page=await turn('show more');
 assert(page.options.every(d=>baseDish(d.name)!==past),page.raw);
 assert(!result.events.some(e=>e.event==='tool_start'&&e.data.name==='place_order'));
 assert.equal((await fetch(base+'/api/orders',{headers}).then(r=>r.json())).length,1);
});

test('pagination combines historical novelty exclusions with previously shown options',async()=>{
 await runDiscovery('Show more',async(_name,args)=>{
  assert.deepEqual(args.exclude_dish_ids,['history','shown']);
  return {results:[],total_matches:0};
 },'en',{exclude_dish_ids:['history']},{exclude:new Set(['shown']),more:true});
});

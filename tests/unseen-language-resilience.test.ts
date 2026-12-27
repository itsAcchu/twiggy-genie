import assert from 'node:assert/strict';
import test from 'node:test';
import {normalizeInput} from '../apps/backend/src/input-language';
import {normalizeMealPhrases} from '../apps/backend/src/meal-phrases';
import {knownDiscovery,discoveryCount,constraintOnlyDiscovery,applyKnownDiscovery} from '../apps/backend/src/dialogue-router';
import {contextualIntent,casualCatalogueIntent} from '../apps/backend/src/action-language';
import {namedDishDiscovery} from '../apps/backend/src/catalog-order';
import {conversationGoal} from '../apps/backend/src/conversation-goal';
import {resolveDishName} from '../apps/backend/src/search-compiler';
import {extractConstraints} from '../apps/backend/src/policy';
import {unsupportedExclusion,runDiscovery} from '../apps/backend/src/genie-assistance';
import {liveConstraints,refinementArgs} from '../apps/backend/src/intelligence';
import {resolveMealAction} from '../apps/backend/src/meal-action-routing';
import {TurnExecution} from '../apps/backend/src/agent-execution';

const norm=(q:string)=>normalizeMealPhrases(normalizeInput(q).text);
test('noisy Indian discovery composes speech act, result count, price and diet',()=>{
 for(const [q,budget,count] of [
  ['bro im hungryy suggest somthing veg under 250',250,undefined],
  ["yaar i'm hungry, show me eight veg dishes below 280 bucks",280,8],
  ['show me 8 dishes below 300 bucks',300,8],
  ['dude recommend sumthing veg within 190 bucks',190,undefined],
 ] as const){
  const t=norm(q),args=knownDiscovery(t);assert(args,q);
  assert.equal(args.max_price,budget,q);assert.equal(discoveryCount(t),count,q);
  assert.equal(args.query,undefined,q);if(/veg/.test(q))assert.equal(args.diet,'veg',q);
 }
});
test('allergy typo aliases preserve both exclusions and reject unknown list members',()=>{
 for(const q of ['im allergic to penuts and milk suggest something under 300',"I'm allergic to peantus and dairy, show me veg food below 250 bucks"]){
  const t=norm(q);assert(!unsupportedExclusion(t),t);assert.deepEqual(knownDiscovery(t)?.exclude_allergens,['milk','peanuts'],t);
 }
 for(const q of ['im allergic to penuts and garlic suggest something under 300','not too much spciy and no penuts and garlic pls','no penuts and mysteryingredient','zyada mehenga nahi hona chahiye aur garlic nahi']){
  const p=normalizeInput(q);assert(p.unclearExclusion||unsupportedExclusion(p.text),q);
 }
});
test('constraint-only follow-up retains earlier budget and cuisine and does not manufacture an allergen',()=>{
 const initial=norm('suggest veg food under 250');const state=liveConstraints(undefined,[],initial);
 applyKnownDiscovery(state.memory,knownDiscovery(initial)!);
 state.memory.preferences.cuisine='south indian';
 const q=norm('not too much spciy and no penuts pls'),next=liveConstraints(state.memory,[],q),edit=constraintOnlyDiscovery(q);
 assert.deepEqual(edit,{spice:'mild'});assert.deepEqual(next.hard.exclude_allergens,['peanuts']);
 assert.equal(next.hard.max_price,250);assert.equal(next.memory.preferences.cuisine,'south indian');
 const affordability=normalizeInput('zyada mehenga nahi hona chahiye');
 assert(!affordability.unclearExclusion);assert.deepEqual(constraintOnlyDiscovery(affordability.text),{affordable:true});
 assert.equal(extractConstraints([affordability.text]).max_price,undefined);
 assert.equal(constraintOnlyDiscovery(norm('not too much spicy and no penuts and add it')),undefined);
});
test('cuisine switches consume conversational time words without dropping explicit filters',()=>{
 for(const [q,cuisine] of [
  ['feel like eating something north indian today','north indian'],
  ['actually mood changed, south indian instead','south indian'],
  ['craving some chinese food tonight','chinese'],
  ["I'm in the mood for street food today",'street food'],
 ]){
  const t=norm(q);assert.equal(contextualIntent(t),'cuisine',q);assert.equal(casualCatalogueIntent(t)?.kind,'cuisine');assert.equal(knownDiscovery(t)?.cuisine,cuisine,q);
 }
 const t=norm('actually mood changed, south indian instead under 300');
 assert.equal(knownDiscovery(t)?.cuisine,'south indian');assert.equal(knownDiscovery(t)?.max_price,300);
 assert.equal(contextualIntent(norm('actually mood changed, south indian instead and order it')),undefined);
});
test('counted group requests preserve all course quantities and reject extra conditions',()=>{
 for(const q of ['we are three people need 3 main courses and 2 starters under 900',"there are 3 guests, we need 3 mains and 2 starters below 900 bucks",'we have three friends and want 3 main courses and 2 starters under 900',"we're 3 guests, need 3 mains and 2 starters below 900"]){
  const t=norm(q),action=resolveMealAction(t,[]);assert(action?.kind==='new',t);
  assert.equal(action.request.people,3);assert.deepEqual(action.request.course_quantities,{main:3,starter:2});assert.equal(extractConstraints([t]).max_price,900);
 }
 assert(!resolveMealAction(norm('we are three people need 3 main courses and 2 starters under 900 and order it'),[]));
 assert(!resolveMealAction(norm('we are three people need 3 main courses and 2 starters under 900 without garlic'),[]));
});
test('named food uses complete catalogue spelling evidence, never an arbitrary substitute',()=>{
 for(const q of ['find me a good pav bhajji under 200','suggest a nice masala dossa under 300','find me a good pav bhajji']){
  const t=norm(q),name=namedDishDiscovery(t);assert(name,q);assert.equal(conversationGoal(t,name)?.kind,'named',q);
  const resolved=resolveDishName(name,['Pav Bhaji (Large)','Masala Dosa','Dal Makhani']);assert(resolved,q);
  assert(resolved.matches(/pav/i.test(q)?'Pav Bhaji (Large)':'Masala Dosa'));assert(!resolved.matches('Dal Makhani'));
 }
 assert.equal(resolveDishName('pav bhajji',['Dal Makhani']),undefined);
});
test('complete noisy read-only requests use verified receipts and cannot authorize writes',async()=>{
 const query=norm('show me 8 dishes below 300 bucks'),state=liveConstraints(undefined,[],query);
 applyKnownDiscovery(state.memory,knownDiscovery(query)!);
 const graph=new TurnExecution();graph.resolve({action:'search'});
 const args=refinementArgs(state.memory,state.hard,500);
 const result=await runDiscovery(query,async(name,p)=>{
  graph.prepare(name,p);assert.equal(p.max_price,300);assert.equal(p.limit,8);
  const receipt={results:Array.from({length:8},(_,i)=>({name:'Kitchen '+i,restaurant_id:'r'+i,dish:{dish_id:'d'+i,name:'Dosa '+i,price:100,total_price:120,eta_minutes:25,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true}})),total_matches:8};
  graph.observe(name,p,receipt,true);return receipt;
 },'en',args,{count:discoveryCount(query)});
 assert.equal(result.suggestions?.length,8);
 for(const tool of ['add_to_cart','preview_order','place_order','update_cart'])assert.throws(()=>graph.prepare(tool,{}),/outside resolved action/);
});

const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated HTTP/MCP: reported and independent queries work without inference or cart writes',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.origin,'http://127.0.0.1:3001');
 const tokenResponse=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:[],city:'Bengaluru',budget:1000})});assert(tokenResponse.ok);const {token}=await tokenResponse.json();
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};let id:string|undefined;
 async function turn(message:string,expected:Record<string,unknown>,tool='search_restaurants',fresh=false){
  if(fresh)id=undefined;
  const res=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id:id})});const raw=await res.text();assert(res.ok,raw);
  const events=raw.split('\n\n').flatMap(s=>{const e=s.match(/^event: (.+)$/m),d=s.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  id=events.find(e=>e.event==='conversation')?.data.id??id;assert(id);
  assert(!events.some(e=>['error','provider_attempt','preview'].includes(e.event)),raw);
  assert(!raw.includes('AI service is busy'),raw);
  const calls=events.filter(e=>e.event==='tool_start').map(e=>e.data);assert(calls.length,raw);assert(calls.every(c=>c.name===tool),raw);
  for(const [key,value] of Object.entries(expected))assert.deepEqual(calls[0].args[key],value,raw);
  assert(events.some(e=>e.event==='tool_end'&&e.data.name===tool&&e.data.success),raw);
  return events;
 }
 await turn('bro im hungryy suggest somthing veg under 250',{max_price:250,diet:'veg'},'search_restaurants',true);
 await turn('not too much spciy and no penuts pls',{max_price:250,spice_level:'mild',exclude_allergens:['peanuts']});
 await turn('zyada mehenga nahi hona chahiye',{max_price:250,sort_by:'price',exclude_allergens:['peanuts']});
 await turn('show me 8 dishes below 300 bucks',{max_price:300,limit:8},'search_restaurants',true);
 await turn('feel like eating something north indian today',{cuisine:'north indian'},'search_restaurants',true);
 await turn('actually mood changed, south indian instead',{cuisine:'south indian'});
 await turn('find me a good pav bhajji under 200',{max_price:200,query:'pav bhajji',dish_name_only:true},'search_restaurants',true);
 await turn('im allergic to penuts and milk suggest something under 300',{max_price:300,exclude_allergens:['milk','peanuts']},'search_restaurants',true);
 await turn('we are three people need 3 main courses and 2 starters under 900',{people:3,course_quantities:{main:3,starter:2},max_price:900},'plan_meal',true);
 const cart=await fetch(new URL('/api/cart',base),{headers});assert(cart.ok);assert.equal((await cart.json()).items.length,0);
 const orders=await fetch(new URL('/api/orders',base),{headers});assert(orders.ok);assert.equal((await orders.json()).length,0);
});

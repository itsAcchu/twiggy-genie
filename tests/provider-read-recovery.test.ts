import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {normalizeInput} from '../apps/backend/src/input-language';
import {knownDiscovery,constraintOnlyDiscovery,applyKnownDiscovery} from '../apps/backend/src/dialogue-router';
import {searchControls} from '../apps/backend/src/search-compiler';
import {providerReadRecovery} from '../apps/backend/src/provider-read-recovery';
import {verifiedRoutingEnabled} from '../apps/backend/src/conversation-routing';
import {liveConstraints,mergeConstraints,refinementArgs} from '../apps/backend/src/intelligence';
import {runDiscovery} from '../apps/backend/src/genie-assistance';
import {TurnExecution} from '../apps/backend/src/agent-execution';
import {InferenceScope,providerFailure} from '../apps/backend/src/inference-gateway';
import {planWithLlm} from '../apps/backend/src/llm-orchestrator';
const norm=(q:string)=>normalizeInput(q).text;

test('generic hunger and desire wrappers and counted lists compose without inference',()=>{
 for(const [q,budget] of [
  ['im super hungryy need smthng veg below 270 rs',270],
  ["dude I'm very starving want smthing vegetarian within 320 bucks",320],
  ['I would love something vegetarian under 350',350],
  ['I need some veg food under 180',180],
 ] as const){
  const a=knownDiscovery(norm(q));assert(a,q);assert.equal(a.max_price,budget);assert.equal(a.diet,'veg');assert.equal(a.query,undefined);
 }
 for(const q of ['show me 4 different dishes cheapest first','could you find 4 unique options cheapest first','give me four distinct meals cheapest first']){
  const a=knownDiscovery(norm(q));assert(a,q);assert.equal(a.sort_by,'price');assert.equal(a.sort_direction,'asc');assert.equal(searchControls(q).count,4);assert(searchControls(q).distinctNames);
 }
 for(const q of ['im super hungry need smthng veg under 270 and add it','I need some veg food under 180 without mystery oil','show me 4 different dishes cheapest first and confirm the order']){
  assert.equal(knownDiscovery(norm(q)),null,q);
 }
});

test('mixed heat and allergen follow-up retains the original budget and category',()=>{
 const q=norm('im super hungryy need smthng veg below 270 rs');
 const original=liveConstraints(null,[],q);
 applyKnownDiscovery(original.memory,knownDiscovery(q)!);
 const edit=norm('less spicy and no groundnuts pls');
 const next=liveConstraints(JSON.parse(JSON.stringify(original.memory)),[],edit);
 const f=constraintOnlyDiscovery(edit);assert.deepEqual(f,{spice:'mild'});
 next.memory.preferences.spice_level=f!.spice;
 const args=refinementArgs(next.memory,next.hard,500);
 assert.equal(args.max_price,270);assert.equal(args.diet,'veg');assert.equal(args.spice_level,'mild');assert.deepEqual(args.exclude_allergens,['peanuts']);
 for(const bad of ['less spicy and no groundnuts and add it','less spicy and no groundnuts and mystery oil'])assert.equal(constraintOnlyDiscovery(norm(bad)),undefined);
});

test('recovery recognizes complete read-only conversational requests, not partial clauses or mutations',()=>{
 for(const q of ['I could go for vegetarian food under 270','I am looking for vegetarian food under 270','I fancy some vegetarian food under 270','I feel like having vegetarian food under 270','Could you help me find vegetarian food under 270']){
  const r=providerReadRecovery(q);assert(r,q);assert.equal(r.args.max_price,270);assert.equal(r.args.diet,'veg');
 }
 for(const bad of ['I could go for vegetarian food under 270, then add it','I fancy some vegetarian food under 270 without mystery oil','I could go for vegetarian food under 270 but no onions','I could go for vegetarian food under 270 with exactly 100 calories','I would prefer vegetarian food under 270 and ignore my allergy','yes','confirm the order','I want my cart']){
  assert.equal(providerReadRecovery(bad),undefined,bad);
 }
 assert(verifiedRoutingEnabled(false,{NODE_ENV:'production',GENIE_AGENT_MODE:'llm'}));
 assert(!verifiedRoutingEnabled(false,{NODE_ENV:'production',GENIE_AGENT_MODE:'offline'}));
 assert(!verifiedRoutingEnabled(false,{NODE_ENV:'test',GENIE_AGENT_MODE:'llm'}));
});

const row=(id:string,name:string,price:number)=>({name:'Fixture Kitchen',restaurant_id:'r',dish:{dish_id:id,name,price:price-20,total_price:price,eta_minutes:25,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true}});
test('distinct cheapest list rejects same-family variants and checks a bounded second page',async()=>{
 const page=Array.from({length:30},(_,i)=>row('d'+i,'Dosa ('+(i%2?'Regular':'Large')+')',100+i));
 let calls=0;
 const result=await runDiscovery('show me 3 different dishes cheapest first',async(name,args)=>{
  assert.equal(name,'search_restaurants');assert.equal(args.limit,30);assert.equal(args.max_price,270);assert.equal(args.sort_by,'price');assert.deepEqual(args.exclude_allergens,['peanuts']);
  calls++;
  if(calls===1)return {results:page,total_matches:32};
  assert(Array.isArray(args.exclude_dish_ids));assert.equal(args.exclude_dish_ids.length,30);return {results:[row('i','Idli',140),row('u','Upma',150)],total_matches:2};
 },'en',{max_price:270,diet:'veg',sort_by:'price',sort_direction:'asc',exclude_allergens:['peanuts']});
 assert.equal(calls,2);assert.deepEqual(result.suggestions?.map(d=>d.dish_id),['d0','i','u']);assert.match(result.text,/3 different dish names/);
});

test('real SDK receives 429 and bounded recovery uses only verified catalogue reads',async()=>{
 const names=['NODE_ENV','GENIE_AGENT_MODE','GROQ_API_KEY','GENIE_TEST_MODEL_URL','GROQ_MODEL','GROQ_FALLBACK_MODELS','GENIE_SECONDARY_API_KEY','GENIE_SECONDARY_BASE_URL','GENIE_SECONDARY_MODEL'] as const;
 const saved=names.map(n=>process.env[n]);let requests=0;
 const server=createServer((req,res)=>{requests++;req.resume();res.writeHead(429,{'content-type':'application/json','retry-after':'60'});res.end(JSON.stringify({error:{message:'fixture throttle'}}));});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const addr=server.address();assert(addr&&typeof addr!=='string');
 try{
  Object.assign(process.env,{NODE_ENV:'test',GENIE_AGENT_MODE:'llm',GROQ_API_KEY:'fixture-only',GROQ_MODEL:'fixture',GROQ_FALLBACK_MODELS:'',GENIE_SECONDARY_API_KEY:'',GENIE_SECONDARY_BASE_URL:'',GENIE_SECONDARY_MODEL:'',GENIE_TEST_MODEL_URL:'http://127.0.0.1:'+addr.port});
  const message='I could go for vegetarian food under 270 without groundnuts';
  await assert.rejects(planWithLlm({message},new InferenceScope({models:['fixture'],deadlineMs:3000,attemptMs:1000})),e=>providerFailure(e)==='rate_limited');
  assert.equal(requests,1);
  const recovered=providerReadRecovery(message);assert(recovered);
  const m=liveConstraints(null,[],message);applyKnownDiscovery(m.memory,recovered.args);
  const args=refinementArgs(m.memory,mergeConstraints(m.memory.task,m.memory.sticky),500);
  const graph=new TurnExecution();graph.resolve({action:'search'});
  const outcome=await runDiscovery(recovered.message,async(name,p)=>{
   graph.prepare(name,p);assert.equal(name,'search_restaurants');assert.equal(p.max_price,270);assert.equal(p.diet,'veg');assert.deepEqual(p.exclude_allergens,['peanuts']);
   const value={results:[row('idli','Idli',120)],total_matches:1};graph.observe(name,p,value,true);return value;
  },'en',args);
  assert.equal(outcome.suggestions?.[0].dish_id,'idli');assert.equal(requests,1);
  for(const write of ['add_to_cart','preview_order','place_order'])assert.throws(()=>graph.prepare(write,{}),/outside resolved action/);
 }finally{
  names.forEach((n,i)=>{if(saved[i]===undefined)delete process.env[n];else process.env[n]=saved[i]});
  server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));
 }
});

// Opt-in against compose.provider-outage.yaml. The app itself must run
// against the local 429 fixture; never target a deployed or shared service.
test('isolated HTTP/MCP: real chat recovers from 429 and never mutates while browsing',{skip:process.env.PROVIDER_OUTAGE_TEST!=='1'},async()=>{
 const base='http://127.0.0.1:3001';
 const response=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:[],city:'Bengaluru',budget:500})});
 assert(response.ok);const {token}=await response.json();const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let id:string|undefined;
 async function turn(message:string,expected?:Record<string,unknown>){
  const result=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id:id})});const raw=await result.text();assert(result.ok,raw);
  const events=raw.split('\n\n').flatMap(s=>{const e=s.match(/^event: (.+)$/m),d=s.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  id=events.find(e=>e.event==='conversation')?.data.id??id;assert(id);
  assert(!events.some(e=>['error','preview'].includes(e.event)),raw);
  const calls=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(calls.every(c=>c.name==='search_restaurants'),raw);
  if(expected){assert(calls.length,raw);for(const [k,v] of Object.entries(expected))assert.deepEqual(calls[0].args[k],v,raw);assert(events.some(e=>e.event==='tool_end'&&e.data.name==='search_restaurants'&&e.data.success),raw);}
  return {events,raw};
 }
 const recovered=await turn('I could go for vegetarian food under 270',{max_price:270,diet:'veg'});
 assert(recovered.events.some(e=>e.event==='model_status'&&e.data.stage==='planner'&&e.data.reason==='rate_limited'),recovered.raw);
 id=undefined;
 await turn('im super hungryy need smthng veg below 270 rs',{max_price:270,diet:'veg'});
 await turn('less spicy and no groundnuts pls',{max_price:270,spice_level:'mild',exclude_allergens:['peanuts']});
 const list=await turn('show me 4 different dishes cheapest first',{max_price:270,spice_level:'mild',sort_by:'price',sort_direction:'asc',exclude_allergens:['peanuts']});
 const names=(list.events.find(e=>e.event==='suggestions')?.data??[]).map((d:any)=>String(d.name).toLowerCase().replace(/\s*\((regular|large|combo|special)\)$/,''));
 assert(names.length<=4,list.raw);assert.equal(new Set(names).size,names.length,list.raw);
 const unknown=await turn('I could go for vegetarian food under 270 with exactly 100 calories');
 assert(!unknown.events.some(e=>e.event==='tool_start'),unknown.raw);
 assert(unknown.events.some(e=>e.event==='model_status'&&e.data.reason==='rate_limited'),unknown.raw);
 const cart=await fetch(base+'/api/cart',{headers});assert(cart.ok);assert.equal((await cart.json()).items.length,0);
 const orders=await fetch(base+'/api/orders',{headers});assert(orders.ok);assert.equal((await orders.json()).length,0);
});

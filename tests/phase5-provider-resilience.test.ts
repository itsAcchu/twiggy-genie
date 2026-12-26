import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {Admission,InferenceError,InferenceScope,type Attempt} from '../apps/backend/src/inference-gateway';
import {QuotaBudget,resetDuration,estimatedRequestTokens} from '../apps/backend/src/provider-quota';
import {planWithLlm,renderWithLlm,comparisonDeltas} from '../apps/backend/src/llm-orchestrator';
const good={usage:{inputTokens:11,outputTokens:5,totalTokens:16}};
const headers=(kind:'tokens'|'requests',remaining:number,limit:number,reset:string)=>({
 ['x-ratelimit-remaining-'+kind]:String(remaining),['x-ratelimit-limit-'+kind]:String(limit),['x-ratelimit-reset-'+kind]:reset,
});
const scope=(admission:Admission,models=['primary'],attempts:Attempt[]=[])=>new InferenceScope({models,admission,deadlineMs:3000,attemptMs:1500,onAttempt:a=>attempts.push(a)});

test('quota durations and counts are validated; daily requests and minute tokens stay separate',()=>{
 assert.equal(resetDuration('2m59.56s'),179560);
 assert.equal(resetDuration('1h2m3.5s'),3723500);
 assert.equal(resetDuration('250ms'),250);
 for(const bad of ['-1s','10','1s junk','1h2h','8d','0s',''])assert.equal(resetDuration(bad),undefined);
 let now=100;const q=new QuotaBudget(()=>now);
 q.observe({...headers('requests',0,100,'24h'),...headers('tokens',8000,8000,'1m')});
 assert.equal(q.wait(100),86400000);
 now+=60000;assert.equal(q.wait(100),86340000);
 now+=86340000;assert.equal(q.wait(100),0);
 q.observe(headers('tokens',9000,8000,'1m'));assert.equal(q.wait(9999),0);
});

test('conservative reservations account for in-flight tokens and never restore stale credit',()=>{
 let now=0;const q=new QuotaBudget(()=>now);
 q.observe(new Headers(headers('tokens',1000,8000,'1m')),{requests:1,tokens:300});
 assert.equal(q.wait(700),0);q.reserve(600);
 assert.equal(q.wait(101),60000);
 now=1000;q.observe(headers('tokens',1000,8000,'59s'));assert.equal(q.wait(101),59000);
 q.observe(headers('tokens',0,8000,'1m'));assert.equal(q.wait(1),60000);
 now=61000;assert.equal(q.wait(8000),0);
 assert(estimatedRequestTokens('system','ನಮಸ್ಕಾರ',100)>estimatedRequestTokens('system','',100));
});

test('successful quota response blocks a second stage and a new turn without fake attempts',async()=>{
 const limiter=new Admission(1,0),attempts:Attempt[]=[],s=scope(limiter,['primary'],attempts);
 await s.run('planner',async()=>({...good,response:{headers:headers('requests',0,100,'1h')}}));
 const blocked=(e:unknown)=>e instanceof InferenceError&&e.reason==='rate_limited'&&e.retryAfterMs!>3500000;
 await assert.rejects(s.run('narrator',async()=>assert.fail('unexpected narrator call')),blocked);
 await assert.rejects(scope(limiter).run('planner',async()=>assert.fail('unexpected next turn call')),blocked);
 assert.equal(attempts.length,1);assert.equal(attempts[0].usage?.totalTokens,16);
});

test('auth failure is cached across turns; unrelated configured secondary remains available',async()=>{
 const limiter=new Admission(1,0);
 await assert.rejects(scope(limiter).run('planner',async()=>{throw {statusCode:401}}),{message:'authentication'});
 await assert.rejects(scope(limiter).run('planner',async()=>assert.fail('credentials retried')),e=>e instanceof InferenceError&&e.reason==='authentication'&&e.retryAfterMs!>50000);
 const secondary=await scope(limiter,['primary','fallback','secondary:backup']).run('planner',async({model})=>{assert.equal(model,'secondary:backup');return good});
 assert.equal(secondary.usage.totalTokens,16);
});

test('model unavailable is cached across turns without disabling a healthy configured model',async()=>{
 const limiter=new Admission(1,0),calls:string[]=[];
 await scope(limiter,['primary','fallback']).run('planner',async({model})=>{calls.push(model);if(model==='primary')throw {statusCode:404};return good});
 await scope(limiter,['primary','fallback']).run('planner',async({model})=>{calls.push(model);return good});
 assert.deepEqual(calls,['primary','fallback','fallback']);
});

test('provider cooldown never consumes an independent secondary admission slot',async()=>{
 const limiter=new Admission(1,0),attempts:Attempt[]=[];
 await scope(limiter,['primary','fallback','secondary:backup'],attempts).run('planner',async({model})=>{
  if(model==='primary')throw {statusCode:429,responseHeaders:{'retry-after':'60'}};
  assert.equal(model,'secondary:backup');return good;
 });
 assert.deepEqual(attempts.map(a=>[a.model,a.status]),[['primary','error'],['secondary:backup','ok']]);
});

test('real SDK captures successful quota headers and preempts narration with no external API calls',async()=>{
 let hits=0;
 const server=createServer(async(req,res)=>{
  for await(const _ of req){};hits++;
  res.writeHead(200,{'content-type':'application/json',...headers('tokens',0,8000,'1m')});
  res.end(JSON.stringify({id:'fixture',object:'chat.completion',created:1,model:'primary',choices:[{index:0,message:{role:'assistant',content:'{"action":"answer"}'},finish_reason:'stop'}],usage:{prompt_tokens:11,completion_tokens:5,total_tokens:16}}));
 });
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const names=['NODE_ENV','GROQ_API_KEY','GENIE_TEST_MODEL_URL'] as const,saved=names.map(n=>process.env[n]);
 try{
  const address=server.address();assert(address&&typeof address!=='string');
  Object.assign(process.env,{NODE_ENV:'test',GROQ_API_KEY:'fixture-phase5-only',GENIE_TEST_MODEL_URL:'http://127.0.0.1:'+address.port});
  const attempts:Attempt[]=[],s=scope(new Admission(1,0),['primary'],attempts);
  assert.equal((await planWithLlm({message:'Hello'},s)).plan.action,'answer');
  await assert.rejects(renderWithLlm('Hello',{transaction:'none'},'en',false,undefined,s),e=>e instanceof InferenceError&&e.reason==='rate_limited'&&e.retryAfterMs!>50000);
  assert.equal(hits,1);assert.equal(attempts.length,1);assert.equal(attempts[0].usage?.totalTokens,16);
  assert(!JSON.stringify(attempts).includes('fixture-phase5-only'));
 }finally{
  for(const [i,n] of names.entries()){if(saved[i]===undefined)delete process.env[n];else process.env[n]=saved[i]}
  server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));
 }
});

test('comparison deltas are bounded and not generated for unrelated discovery lists',()=>{
 assert.equal(comparisonDeltas(undefined),undefined);
 type Dish=NonNullable<Parameters<typeof comparisonDeltas>[0]>[number];
 const dishes=Array.from({length:30},(_,i)=>({name:'dish '+i,total_price:100+i*10,eta_minutes:20+i,rating:3+i/10}) as Dish);
 const deltas=comparisonDeltas(dishes)!;
 assert.equal(deltas.length,15);assert.deepEqual(deltas[0],{between:['dish 0','dish 1'],price:10,eta:1,rating:0.1});
});

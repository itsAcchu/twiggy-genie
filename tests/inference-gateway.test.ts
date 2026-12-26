import test from 'node:test';
import assert from 'node:assert/strict';
import {Admission,InferenceScope,providerFailure,retryAfter,type Attempt} from '../apps/backend/src/inference-gateway';
const good={usage:{inputTokens:7,outputTokens:3},value:'verified'};
const getScope=(attempts:Attempt[],opts:ConstructorParameters<typeof InferenceScope>[0]={})=>new InferenceScope({models:['primary','fallback'],deadlineMs:1800,attemptMs:500,maxAttempts:5,admission:new Admission(2,0),onAttempt:a=>attempts.push(a),...opts});

test('classifies wrapped provider failures without raw payload; parses Retry-After',()=>{
 assert.equal(providerFailure({name:'AI_RetryError',lastError:{cause:{statusCode:429}}}),'rate_limited');
 assert.equal(providerFailure({cause:{statusCode:401}}),'authentication');
 assert.equal(providerFailure({statusCode:404}),'model_unavailable');
 assert.equal(providerFailure({name:'AI_NoObjectGeneratedError'}),'schema_invalid');
 assert.equal(providerFailure({name:'AbortError'}),'cancelled');
 assert.equal(retryAfter({cause:{responseHeaders:{'Retry-After':'0.25'}}}),250);
 assert.equal(retryAfter({responseHeaders:{'retry-after':'Thu, 01 Jan 1970 00:00:01 GMT'}},0),1000);
});

test('429 uses hinted pacing before fallback, and narrator prefers successful model',async()=>{
 const attempts:Attempt[]=[],scope=getScope(attempts);let first=0,second=0;
 const result=await scope.run('planner',async({model})=>{
  if(model==='primary'){first=Date.now();throw {statusCode:429,responseHeaders:{'retry-after':'0.06'}}}
  second=Date.now();return good;
 });
 assert.equal(result.value,'verified');assert(second-first>=55);
 await scope.run('narrator',async({model})=>{assert.equal(model,'fallback');return good});
 assert.deepEqual(attempts.map(a=>[a.stage,a.model,a.status]),[['planner','primary','error'],['planner','fallback','ok'],['narrator','fallback','ok']]);
 assert.equal(attempts[0].reason,'rate_limited');assert.equal(attempts[0].usage,null);
 assert.equal(attempts[1].usage?.totalTokens,10);
});

test('auth and invalid request never replay',async()=>{
 for(const code of [401,403,400,422]){
  const attempts:Attempt[]=[],scope=getScope(attempts);
  await assert.rejects(scope.run('planner',async()=>{throw {statusCode:code,body:'SECRET'}}),{message:code===401||code===403?'authentication':'provider_request_invalid'});
  assert.equal(attempts.length,1);assert(!JSON.stringify(attempts).includes('SECRET'));
 }
});

test('schema repair is bounded and counts usage of rejected structured result',async()=>{
 const attempts:Attempt[]=[],scope=getScope(attempts);let count=0;
 await scope.run('planner',async({repair})=>{assert.equal(repair,count>0);return good},()=>{if(count++===0)throw {name:'ZodError'}});
 assert.equal(attempts.length,2);assert.equal(attempts[0].reason,'schema_invalid');assert.equal(attempts[0].usage?.inputTokens,7);
});

test('shared attempt budget cannot be reset by narration or response repair',async()=>{
 const attempts:Attempt[]=[],scope=getScope(attempts,{maxAttempts:2});
 await scope.run('planner',async()=>good);await scope.run('narrator',async()=>good);
 await assert.rejects(scope.run('narrator',async()=>{assert.fail('unexpected call')}),{message:'attempt_budget_exhausted'});
 assert.equal(attempts.length,2);
});

test('Retry-After beyond turn deadline prevents another network attempt',async()=>{
 const attempts:Attempt[]=[],limiter=new Admission(1,0),scope=getScope(attempts,{deadlineMs:1000,admission:limiter});
 const started=Date.now();
 await assert.rejects(scope.run('planner',async()=>{throw {statusCode:429,responseHeaders:{'retry-after':'60'}}}),{message:'rate_limited'});
 const next=getScope(attempts,{deadlineMs:1000,admission:limiter});
 await assert.rejects(next.run('planner',async()=>{assert.fail('unexpected request during cooldown')}),{message:'rate_limited'});
 assert(Date.now()-started<900,'cooldown should not consume the deadline of either turn');
 assert.equal(attempts.length,1);
 assert.equal(attempts[0].retryAfterMs,60000);
});
test('a queued caller observes a new provider cooldown without making a request',async()=>{
 const limiter=new Admission(1,0);
 const release=await limiter.acquire(new AbortController().signal);
 try{
  const queued=limiter.acquire(new AbortController().signal,Date.now()+1000);
  limiter.defer(60000,'rate_limited');
  await assert.rejects(queued,{message:'rate_limited'});
 }finally{release()}
});

test('uncooperative timed-out adapter cannot trigger overlapping retries',async()=>{
 const attempts:Attempt[]=[],scope=getScope(attempts,{attemptMs:25});
 await assert.rejects(scope.run('planner',async()=>{await new Promise(r=>setTimeout(r,250));return good}),{message:'timeout'});
 assert.equal(attempts.length,1);
});

test('client disconnect cancels inference without replay',async()=>{
 const attempts:Attempt[]=[],controller=new AbortController(),scope=getScope(attempts,{signal:controller.signal});
 const pending=scope.run('planner',async({signal})=>{await new Promise<void>((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));return good});
 setTimeout(()=>controller.abort(),20);
 await assert.rejects(pending,{message:'cancelled'});assert.equal(attempts.length,1);
});

test('admission bounds concurrent provider calls and propagates timeout while waiting',async()=>{
 const limiter=new Admission(1,0),attempts:Attempt[]=[];
 const a=getScope(attempts,{admission:limiter}),b=getScope(attempts,{admission:limiter,deadlineMs:35});
 const slow=a.run('planner',async()=>{await new Promise(r=>setTimeout(r,90));return good});
 await assert.rejects(b.run('planner',async()=>{assert.fail('unexpected overlapping call')}),{message:'deadline_exceeded'});
 await slow;assert.equal(attempts.length,1);
});

test('single-model transient error has one bounded retry',async()=>{
 const attempts:Attempt[]=[],scope=getScope(attempts,{models:['primary']});let calls=0;
 await scope.run('planner',async()=>{if(++calls===1)throw {statusCode:503,responseHeaders:{'retry-after':'0'}};return good});
 assert.equal(calls,2);
});

test('real AI SDK adapter classifies HTTP 429 and observes fallback usage against local fixture',async()=>{
 const {createServer}=await import('node:http');
 const {createGroq}=await import('@ai-sdk/groq');
 const {generateObject,jsonSchema}=await import('ai');
 const seen:string[]=[];
 const server=createServer(async(req,res)=>{
  try{
   let raw='';for await(const chunk of req)raw+=chunk;
   const body=JSON.parse(raw);seen.push(body.model);
   if(body.model==='primary'){
    res.writeHead(429,{'content-type':'application/json','retry-after':'0'});
    res.end(JSON.stringify({error:{message:'fixture throttle',type:'rate_limit'}}));return;
   }
   res.writeHead(200,{'content-type':'application/json'});
   res.end(JSON.stringify({id:'fixture',object:'chat.completion',created:1,model:body.model,choices:[{index:0,message:{role:'assistant',content:'{"action":"answer"}'},finish_reason:'stop'}],usage:{prompt_tokens:11,completion_tokens:5,total_tokens:16}}));
  }catch{res.statusCode=400;res.end()}
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const address=server.address();assert(address&&typeof address!=='string');
  const model=createGroq({apiKey:'local-test-only',baseURL:'http://127.0.0.1:'+address.port});
  const attempts:Attempt[]=[],scope=getScope(attempts,{deadlineMs:3000,attemptMs:1500});
  const r=await scope.run('planner',({model:id,signal})=>generateObject({model:model(id),schema:jsonSchema<{action:'answer'}>({type:'object',properties:{action:{type:'string',enum:['answer']}},required:['action'],additionalProperties:false}),prompt:'Return the action answer.',abortSignal:signal,maxRetries:0}));
  assert.equal(r.object.action,'answer');assert.deepEqual(seen,['primary','fallback']);
  assert.equal(attempts[0].reason,'rate_limited');assert.equal(attempts[1].usage?.totalTokens,16);
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()))}
});

test('abort-aware attempt timeout may fall back within the remaining deadline',async()=>{
 const attempts:Attempt[]=[],scope=getScope(attempts,{attemptMs:25});
 // A referenced timer keeps the test event loop alive while AbortSignal times out.
 const keepAlive=setTimeout(()=>{},500);
 try{
  await scope.run('planner',async({model,signal})=>{
   if(model==='primary')await new Promise<void>((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
   return good;
  });
  assert.deepEqual(attempts.map(a=>a.reason??a.status),['timeout','ok']);
 }finally{clearTimeout(keepAlive)}
});

test('independent secondary skips an auth failure without retrying primary credentials',async()=>{
 const attempts:Attempt[]=[],scope=getScope(attempts,{models:['primary','other-primary','secondary:backup']});
 const r=await scope.run('planner',async({model})=>{if(model==='primary')throw {statusCode:401};assert.equal(model,'secondary:backup');return good});
 assert.equal(r.value,'verified');assert.deepEqual(attempts.map(a=>[a.provider,a.status]),[['groq','error'],['secondary','ok']]);
});
test('provider circuit opens after repeated outages, allows one half-open probe and recovers',async()=>{
 const {CircuitBreaker}=await import('../apps/backend/src/inference-gateway');let now=0;
 const b=new CircuitBreaker(2,100,()=>now);
 assert(b.enter());b.finish('provider_unavailable');assert(b.enter());b.finish('rate_limited',200);
 assert(!b.enter());now=201;assert(b.enter());assert(!b.enter());b.finish('ok');assert(b.enter());
});
test('open primary circuit skips network calls on next turn',async()=>{
 const {CircuitBreaker}=await import('../apps/backend/src/inference-gateway');
 const primary=new CircuitBreaker(1,10000);assert(primary.enter());primary.finish('provider_unavailable');
 const attempts:Attempt[]=[],scope=getScope(attempts,{models:['primary','secondary:backup'],breakers:{groq:primary,secondary:new CircuitBreaker()}});
 await scope.run('planner',async({model})=>{assert.equal(model,'secondary:backup');return good});
 assert.equal(attempts.length,1);
});
test('secondary provider honors cancellation and independent configured cost accounting',async()=>{
 const {estimatedCost}=await import('../apps/backend/src/inference-gateway');
 const old=[process.env.GENIE_SECONDARY_INPUT_USD_PER_MILLION,process.env.GENIE_SECONDARY_OUTPUT_USD_PER_MILLION];
 try{
  process.env.GENIE_SECONDARY_INPUT_USD_PER_MILLION='2';process.env.GENIE_SECONDARY_OUTPUT_USD_PER_MILLION='4';
  assert.equal(estimatedCost('secondary',{inputTokens:1000000,outputTokens:500000,totalTokens:1500000}),4);
  delete process.env.GENIE_SECONDARY_OUTPUT_USD_PER_MILLION;assert.equal(estimatedCost('secondary',{inputTokens:1,outputTokens:1,totalTokens:2}),null);
 }finally{for(const [i,k] of ['GENIE_SECONDARY_INPUT_USD_PER_MILLION','GENIE_SECONDARY_OUTPUT_USD_PER_MILLION'].entries()){if(old[i]===undefined)delete process.env[k];else process.env[k]=old[i]}}
});

test('configured independent endpoint receives real SDK requests after primary 429; no credentials in telemetry',async()=>{
 const {createServer}=await import('node:http');
 const {planWithLlm,renderWithLlm}=await import('../apps/backend/src/llm-orchestrator');
 const {configuredModels}=await import('../apps/backend/src/inference-gateway');
 const names=['NODE_ENV','GROQ_API_KEY','GROQ_MODEL','GROQ_FALLBACK_MODELS','GENIE_TEST_MODEL_URL','GENIE_SECONDARY_API_KEY','GENIE_SECONDARY_BASE_URL','GENIE_SECONDARY_MODEL'] as const;
 const saved=names.map(n=>process.env[n]);const hits:string[]=[];
 const primary=createServer((req,res)=>{hits.push('primary');req.resume();res.writeHead(429,{'content-type':'application/json','retry-after':'60'});res.end(JSON.stringify({error:{message:'fixture throttle'}}))});
 const secondary=createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=JSON.parse(raw);hits.push('secondary:'+body.model);
  assert.equal(req.headers.authorization,'Bearer fixture-secondary-secret');
  const content=body.messages.some((m:any)=>typeof m.content==='string'&&m.content.includes('Output a structured plan only'))?'{"action":"answer"}':'Hello! How can I help with food?';
  res.writeHead(200,{'content-type':'application/json'});
  res.end(JSON.stringify({id:'fixture',object:'chat.completion',created:1,model:body.model,choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:11,completion_tokens:5,total_tokens:16}}));
 });
 await Promise.all([primary,secondary].map(server=>new Promise<void>(r=>server.listen(0,'127.0.0.1',r))));
 const url=(s:typeof primary)=>{const address=s.address();assert(address&&typeof address!=='string');return 'http://127.0.0.1:'+address.port};
 try{
  Object.assign(process.env,{NODE_ENV:'test',GROQ_API_KEY:'fixture-primary-secret',GROQ_MODEL:'primary',GROQ_FALLBACK_MODELS:'same-provider',GENIE_TEST_MODEL_URL:url(primary),GENIE_SECONDARY_API_KEY:'fixture-secondary-secret',GENIE_SECONDARY_BASE_URL:url(secondary),GENIE_SECONDARY_MODEL:'backup'});
  const attempts:Attempt[]=[];const scope=new InferenceScope({models:configuredModels(),deadlineMs:5000,attemptMs:2000,onAttempt:a=>attempts.push(a)});
  const p=await planWithLlm({message:'Hello'},scope);assert.equal(p.plan.action,'answer');
  const n=await renderWithLlm('Hello',{transaction:'none'},'en',false,undefined,scope);assert(n.text);
  assert.deepEqual(hits,['primary','secondary:backup','secondary:backup']);
  assert(!JSON.stringify(attempts).includes('fixture-secondary-secret'));assert(!JSON.stringify(attempts).includes('fixture-primary-secret'));
 }finally{
  for(const [i,n] of names.entries()){if(saved[i]===undefined)delete process.env[n];else process.env[n]=saved[i]}
  await Promise.all([primary,secondary].map(s=>{s.closeAllConnections();return new Promise<void>(r=>s.close(()=>r()))}));
 }
});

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
 const attempts:Attempt[]=[],scope=getScope(attempts,{deadlineMs:100});
 await assert.rejects(scope.run('planner',async()=>{throw {statusCode:429,responseHeaders:{'retry-after':'10'}}}),{message:'deadline_exceeded'});
 assert.equal(attempts.length,1);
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
 const {generateObject}=await import('ai');
 const {z}=await import('zod');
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
  const r=await scope.run('planner',({model:id,signal})=>generateObject({model:model(id),schema:z.object({action:z.literal('answer')}),prompt:'Return the action answer.',abortSignal:signal,maxRetries:0}));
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

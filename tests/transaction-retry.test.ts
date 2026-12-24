import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Prisma} from '@prisma/client';
import {retrySerialization,databaseErrorCode} from '../apps/backend/src/db';
import {DomainError} from '../apps/backend/src/policy';
const error=(code:string)=>new Prisma.PrismaClientKnownRequestError('private query details',{code,clientVersion:'6.19.0'});
test('serialization retries use bounded exponential jitter and recover after contention',async()=>{
 let attempts=0;const waits:number[]=[];
 const result=await retrySerialization(async()=>{if(++attempts<7)throw error('P2034');return 'committed'},async(ms)=>{waits.push(ms)},()=>0.5);
 assert.equal(result,'committed');assert.equal(attempts,7);assert.deepEqual(waits,[15,30,60,120,240,375]);
});
test('serialization retry exhaustion is a safe 503, with no unbounded retries',async()=>{
 let attempts=0;const waits:number[]=[];
 await assert.rejects(()=>retrySerialization(async()=>{attempts++;throw error('P2034')},async(ms)=>{waits.push(ms)},()=>0.5),
  (e:unknown)=>e instanceof DomainError&&e.code==='TRANSACTION_BUSY'&&e.status===503&&!e.message.includes('private'));
 assert.equal(attempts,8);assert.equal(waits.length,7);assert(waits.every(ms=>ms<=500));
});
test('ambiguous failures and business refusals never replay transaction callbacks',async()=>{
 for(const e of [error('P2028'),error('P2024'),error('P2002'),new DomainError('INVALID_CONFIRMATION','Invalid confirmation',409),new Error('connection lost')]){
  let attempts=0;
  await assert.rejects(()=>retrySerialization(async()=>{attempts++;throw e},async()=>{assert.fail('unexpected retry')}),err=>err===e);
  assert.equal(attempts,1);
 }
 assert.equal(databaseErrorCode(error('P2034')),'P2034');
 assert.equal(databaseErrorCode({code:'P2034'}),undefined);
});

const base=process.env.TEST_BASE_URL;
test('parallel simulated checkouts commit exactly one order per confirmation',{skip:!base||process.env.NODE_ENV!=='test'},async()=>{
 async function post(path:string,body:unknown,token?:string){
  const response=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  return {status:response.status,data:await response.json()};
 }
 const accounts=await Promise.all(Array.from({length:8},()=>post('/api/eval/token',{diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:500})));
 await Promise.all(accounts.map(async account=>{
  assert.equal(account.status,201);const token=account.data.token;
  const cart=await post('/api/cart/items',{dish_id:'D0157',quantity:1},token);assert.equal(cart.status,201,JSON.stringify(cart.data));
  const preview=await post('/api/orders/preview',{},token);assert.equal(preview.status,201,JSON.stringify(preview.data));assert(preview.data.confirmation_id);
  const results=await Promise.all([1,2].map(()=>post('/api/orders',{confirmation_id:preview.data.confirmation_id},token)));
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409],JSON.stringify(results.map(r=>({status:r.status,code:r.data.code}))));
  const response=await fetch(base+'/api/orders',{headers:{Authorization:'Bearer '+token}});
  assert(response.ok);const orders=await response.json();assert.equal(orders.length,1);
 }));
});

import {TransactionGate} from '../apps/backend/src/db';
import {needsProgress} from '../apps/backend/src/tracking';
test('transaction admission limits concurrency, is FIFO, and releases after a failed attempt',async()=>{
 const gate=new TransactionGate(2);
 let active=0,peak=0;
 const started:number[]=[];
 const jobs=Array.from({length:12},(_,i)=>gate.run(async()=>{
  started.push(i);peak=Math.max(peak,++active);
  try{await new Promise(r=>setImmediate(r));if(i===3)throw new Error('aborted');return i}finally{active--}
 }));
 const results=await Promise.allSettled(jobs);
 assert.equal(peak,2);assert.deepEqual(started,Array.from({length:12},(_,i)=>i));
 assert.equal(results.filter(r=>r.status==='rejected').length,1);assert.equal(active,0);
});
test('transaction admission rejects excessive wait or queue depth without executing work',async()=>{
 const gate=new TransactionGate(1,1,20);
 let unlock!:()=>void;const first=gate.run(()=>new Promise<void>(r=>{unlock=r}));
 await Promise.resolve();
 const queued=gate.run(async()=>assert.fail('expired queued work ran'));
 await assert.rejects(()=>gate.run(async()=>assert.fail('overload work ran')),(e:unknown)=>e instanceof DomainError&&e.code==='TRANSACTION_BUSY');
 await assert.rejects(queued,(e:unknown)=>e instanceof DomainError&&e.code==='TRANSACTION_BUSY');
 unlock();await first;assert.equal(await gate.run(async()=>42),42);
});
test('order polling triggers write transactions only when a lifecycle transition is due',()=>{
 const t=new Date(1000000);
 for(const [status,seconds] of [['PLACED',15],['ACCEPTED',35],['PREPARING',65],['OUT_FOR_DELIVERY',100]] as const){
  assert(!needsProgress(status,t,t.getTime()+seconds*1000-1));assert(needsProgress(status,t,t.getTime()+seconds*1000));
 }
 assert(!needsProgress('DELIVERED',t,t.getTime()+1000000));assert(!needsProgress('CANCELLED',t,t.getTime()+1000000));
});

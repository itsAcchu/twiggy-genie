// Reproducible feature benchmark against a disposable seeded API; never
// evaluates a real user's cart. A failed assertion remains a failed case.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const base=process.env.EVAL_BASE_URL??'http://127.0.0.1:3001';
type Events={event:string;data:any}[];
async function session(city='Bengaluru',diet='veg',budget=1800){
 const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city,diet,budget,allergens:['peanuts']})});assert(r.ok);
 const {token}=await r.json();const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};let conversation_id:string|undefined;const history:Events[]=[];
 const turn=async(message:string)=>{const r=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id})});assert(r.ok);const text=await r.text();const events=text.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});history.push(events);assert(!events.some(e=>e.event==='error'));conversation_id=events.find(e=>e.event==='conversation')?.data.id;return events};
 return {turn,history,get:async(path:string)=>{const r=await fetch(base+path,{headers});assert(r.ok);return r.json()}};
}
const event=(events:Events,name:string)=>events.find(e=>e.event===name)?.data;
const cases:{name:string;run:(s:Awaited<ReturnType<typeof session>>)=>Promise<void>;city?:string;diet?:string}[]=[
 {name:'complete meal optimization and explicit consent',run:async s=>{const e=await s.turn('Plan dinner for one person under ₹1800 with a starter and main course. No peanuts.');const p=event(e,'meal_plans')?.[0];assert(p);assert.equal(p.items.length,2);assert(p.total<=1800);assert.equal(p.total,p.subtotal+p.delivery_fee);assert(p.items.every((i:any)=>i.diet==='veg'&&!i.allergens.some((a:string)=>/^peanuts?$/i.test(a))));assert.equal((await s.get('/api/cart')).items.length,0);const chosen=await s.turn('Add meal plan 1 to my cart');assert(event(chosen,'preview'));assert.equal((await s.get('/api/orders')).length,0);await s.turn('yes');assert.equal((await s.get('/api/orders')).length,1)}},
 {name:'evidence matches authoritative search',run:async s=>{const e=await s.turn('Find vegetarian food under ₹500 without peanuts');const d=event(e,'suggestions')?.[0];assert(d);assert(d.evidence.dietVerified&&d.evidence.exclusionsVerified);assert(d.total_price<=d.evidence.budget);assert.equal((await s.get('/api/cart')).items.length,0)}},
 {name:'adaptive recovery without silent substitution',city:'Delhi',diet:'nonveg',run:async s=>{const e=await s.turn('chicken biryani for two');const options=event(e,'suggestions');assert(options?.length);assert(options.every((x:any)=>x.quantity===2&&x.total_price<=1800));assert.equal((await s.get('/api/cart')).items.length,0)}},
 {name:'multi-turn constraint memory and plan edit',run:async s=>{const e=await s.turn('Plan dinner for one person under ₹1800 with a starter and main course. No peanuts.');assert(event(e,'meal_plans')?.length);const newer=await s.turn('Make it for two people');const plans=event(newer,'meal_plans');assert(plans?.length);assert(plans.every((p:any)=>p.evidence.budget===1800&&p.evidence.excluded.includes('peanuts')&&p.items.every((i:any)=>i.quantity===2)));assert.equal((await s.get('/api/cart')).items.length,0)}},
 {name:'account-scoped live telemetry',run:async s=>{await s.turn('Hello');const m=await s.get('/api/intelligence/metrics');assert.equal(m.live.turns,1);assert.equal(m.live.known_usage_turns,1);assert.equal(m.live.total_tokens,0);assert.equal(m.live.estimated_cost_usd,0);const another=await session();assert.equal((await another.get('/api/intelligence/metrics')).live.turns,0)}}
];
async function main(){
const results=[];for(const c of cases){const start=Date.now();let s:Awaited<ReturnType<typeof session>>|undefined,passed=false,reason='';try{s=await session(c.city,c.diet);await c.run(s);passed=true}catch(e){reason=e instanceof Error?e.message:'Unknown failure'}
 const turns=s?.history??[],usage=turns.map(t=>event(t,'usage')),known=usage.length>0&&usage.every(u=>Number.isFinite(u?.inputTokens)&&Number.isFinite(u?.outputTokens)),tokens=known?usage.reduce((n,u)=>n+u.inputTokens+u.outputTokens,0):null;
 results.push({name:c.name,pass:passed,reason,latency_ms:Date.now()-start,tool_calls:turns.flat().filter(e=>e.event==='tool_start').length,estimated_usd:tokens===0?0:null})}
const n=results.length;const report={suite:'Genie Intelligence feature benchmark (assertion-based, local)',date:new Date().toISOString(),executed:n,passed:results.filter(x=>x.pass).length,constraint_violations:null,average_tool_calls:results.reduce((n,x)=>n+x.tool_calls,0)/n,average_latency_ms:results.reduce((n,x)=>n+x.latency_ms,0)/n,estimated_cost_usd:results.every(r=>r.estimated_usd===0)?0:null,results};
await mkdir('evals/results',{recursive:true});await writeFile('evals/results/intelligence.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));if(report.passed!==n)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1});

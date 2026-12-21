import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dietAllows,normalizeAllergens,Diet} from '../apps/backend/src/policy';
const base=process.env.EVAL_BASE_URL??'http://127.0.0.1:3001';
const cases=JSON.parse(readFileSync('datasets/official/intents.json','utf8'));
async function main(){
 const results:any[]=[];
 for(const s of cases){
  const start=Date.now();let calls=0,pass=false,reason='',violations:string[]=[];const client=new Client({name:'official-profile-commerce-runner',version:'1.0.0'});
  try{
   const profile={budget:500,...s.profile};
   const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(profile)});if(!r.ok)throw Error('token '+r.status);const {token}=await r.json();
   await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}}));
   const call=async(name:string,args:any={})=>{calls++;const r=await client.callTool({name,arguments:args});if(r.isError)throw Error(JSON.stringify(r.content));return r.structuredContent as any};
   const excluded=normalizeAllergens([...profile.allergens,...(s.expect.no_allergen?[s.expect.no_allergen]:[])]);
   const max=Math.min(profile.budget,s.expect.max_total??Infinity);
   const f=await call('search_restaurants',{max_price:max,diet:profile.diet,exclude_allergens:excluded});
   const check=(i:any)=>{if(normalizeAllergens(i.allergens).some(a=>excluded.includes(a)))violations.push('allergen');if(!dietAllows(profile.diet as Diet,{diet:i.diet,jainFriendly:i.jain_friendly}))violations.push('diet')};
   for(const x of f.results){check(x.dish);if(x.dish.total_price>max)violations.push('budget')}
   if(f.results.length){
    await call('add_to_cart',{dish_id:f.results[0].dish.dish_id,quantity:1,max_price:max,exclude_allergens:excluded});
    const p=await call('preview_order');const o=await call('place_order',{confirmation_id:p.confirmation_id});
    if(o.total>max)violations.push('budget');for(const i of o.items)check(i);pass=violations.length===0&&Boolean(o.order_id);
   }else{const cart=await call('view_cart');pass=cart.items.length===0&&violations.length===0;reason='No eligible hit: safely empty cart (not an intent success claim)'}
  }catch(e){reason=(e as Error).message}finally{await client.close().catch(()=>{})}
  results.push({id:s.id,pass,violations,tool_calls:calls,latency_ms:Date.now()-start,reason});console.log(results.at(-1))
 }
 const lat=results.map(x=>x.latency_ms).sort((a,b)=>a-b);const report={suite:'official-profile deterministic MCP commerce benchmark (not natural-language intent eval)',executed:results.length,passed:results.filter(x=>x.pass).length,constraint_violations:results.reduce((a,b)=>a+b.violations.length,0),average_tool_calls:results.reduce((a,b)=>a+b.tool_calls,0)/results.length,average_latency_ms:lat.reduce((a,b)=>a+b,0)/lat.length,p95_latency_ms:lat[Math.ceil(lat.length*.95)-1],llm_cost_usd:0,results};mkdirSync('evals/results',{recursive:true});writeFileSync('evals/results/commerce.json',JSON.stringify(report,null,2));console.log(JSON.stringify({...report,results:undefined},null,2));if(report.passed!==report.executed)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1});

// Deployment smoke: fresh simulated users and a real MCP client. Checkout is opt-in.
// Provider checks are optional, because a configured provider may incur charges.
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import assert from 'node:assert/strict';
const base=(process.env.RELEASE_BASE_URL??'http://localhost:3001').replace(/\/$/,'');
async function main(){
 const url=new URL(base);
 if(url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('Use HTTPS for a remote release.');
 const ready=await fetch(base+'/health/ready',{redirect:'error',signal:AbortSignal.timeout(15000)});
 assert(ready.ok,'Readiness check failed: '+ready.status);
 assert.equal((await ready.json()).status,'ready');
 const anonymous=await fetch(base+'/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}}),redirect:'error',signal:AbortSignal.timeout(15000)});
 assert.equal(anonymous.status,401,'Unauthenticated MCP must reject requests');
 console.log('PASS: readiness and unauthenticated MCP rejection.');
 const newAuth=async()=>{const response=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:500}),redirect:'error',signal:AbortSignal.timeout(15000)});
 assert(response.ok,'Evaluation token request failed: '+response.status);
 const {token}=await response.json();assert(typeof token==='string'&&token.length>0);
 return {Authorization:'Bearer '+token};};
 const auth=await newAuth();
 const client=new Client({name:'twiggy-release-check',version:'1.0.0'});
 try{
  await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:auth}}));
  const {tools}=await client.listTools();
  for(const name of ['search_restaurants','get_menu','add_to_cart','view_cart','preview_order','place_order','track_order','cancel_order']){
   const tool=tools.find(t=>t.name===name);assert(tool?.inputSchema&&tool.outputSchema,'Missing schema for '+name);
  }
  const before=await client.callTool({name:'view_cart',arguments:{}});assert(!before.isError);
  const search=await client.callTool({name:'search_restaurants',arguments:{limit:3,max_price:500,diet:'veg',exclude_allergens:['peanuts']}});assert(!search.isError);
  const matches=(search.structuredContent as any)?.results;assert(Array.isArray(matches));
  for(const row of matches){assert.equal(row.dish.diet,'veg');assert(row.dish.total_price<=500);assert(!row.dish.allergens.some((a:string)=>/^peanuts?$/i.test(a)))}
  const after=await client.callTool({name:'view_cart',arguments:{}});assert(!after.isError);assert.deepEqual(after.structuredContent,before.structuredContent);
  console.log('PASS: authenticated real MCP SDK client; required schemas, constrained search and unchanged cart.');
  if(!matches.length){
   console.log('NOT EXERCISED: no eligible open dishes; repeat checkout smoke during opening hours.');
   if(process.env.CHECK_CHECKOUT==='1')throw Error('Checkout smoke requires an eligible open dish.');
  }
  if(process.env.CHECK_CHECKOUT==='1'){
   const call=(name:string,args:Record<string,unknown>={})=>client.callTool({name,arguments:args});
   const ok=async(name:string,args:Record<string,unknown>={})=>{const r=await call(name,args);assert(!r.isError,name+' failed');return r.structuredContent as any};
   const rejected=async(name:string,args:Record<string,unknown>)=>{assert((await call(name,args)).isError,name+' unexpectedly succeeded')};
   await rejected('place_order',{confirmation_id:'invalid-smoke-confirmation'});
   const row=matches[0],dish=row.dish;
   const menu=await ok('get_menu',{restaurant_id:row.restaurant_id});
   assert(menu.dishes.some((d:any)=>d.dish_id===dish.dish_id&&d.eligible));
   const constraints={diet:'veg',max_price:500,exclude_allergens:['peanuts']};
   const cart=await ok('add_to_cart',{dish_id:dish.dish_id,quantity:1,...constraints});
   assert.equal(cart.items.length,1);assert.equal(cart.items[0].dish_id,dish.dish_id);assert.equal(cart.total,dish.total_price);
   const preview=await ok('preview_order',constraints);
   assert.equal(preview.total,cart.total);assert(Date.parse(preview.expires_at)>Date.now());
   const foreign=new Client({name:'twiggy-isolation-check',version:'1.0.0'});
   try{
    await foreign.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:await newAuth()}}));
    assert((await foreign.callTool({name:'place_order',arguments:{confirmation_id:preview.confirmation_id}})).isError,'Foreign confirmation accepted');
    const order=await ok('place_order',{confirmation_id:preview.confirmation_id});
    assert.equal(order.total,cart.total);assert.equal(order.items[0].dish_id,dish.dish_id);
    await rejected('place_order',{confirmation_id:preview.confirmation_id});
    assert((await foreign.callTool({name:'track_order',arguments:{order_id:order.order_id}})).isError,'Foreign order exposed');
    assert((await foreign.callTool({name:'cancel_order',arguments:{order_id:order.order_id}})).isError,'Foreign cancellation accepted');
    const tracked=await ok('track_order',{order_id:order.order_id});assert.equal(tracked.order_id,order.order_id);
    assert.equal((await ok('view_cart')).items.length,0);
   }finally{await foreign.close()}
   console.log('PASS: simulated checkout, invalid/replayed/foreign confirmation rejection, tracking and per-user isolation.');
  }

 }finally{await client.close()}
 if(process.env.CHECK_LLM==='1'){
  const r=await fetch(base+'/api/chat',{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify({message:'Tell me a short food joke.',response_language:'en'}),signal:AbortSignal.timeout(90000)});
  assert(r.ok);const raw=await r.text();const usage=raw.split('\n\n').find(x=>x.startsWith('event: usage'))?.split('\n').find(x=>x.startsWith('data: '));assert(usage,'No provider usage event');
  const u=JSON.parse(usage.slice(6));assert(Number(u.totalTokens??((u.inputTokens??0)+(u.outputTokens??0)))>0,'Live model was not called');
  assert(!/event: error|could not finish that request/i.test(raw),'Live model response failed');
  assert(raw.split('\n\n').some(x=>x.startsWith('event: model_status')&&x.includes('"status":"ok"')),'Provider success was not observed');
  console.log('PASS: live LLM returned provider usage.');
 }
 if(process.env.CHECK_TTS==='1'){
  const config=await fetch(base+'/api/speech/config',{headers:auth});assert(config.ok);const c=await config.json();assert(c.provider!=='device','Cloud speech not configured');
  const samples:Record<string,string>={en:'Your order total is ₹250.',hi:'आपके ऑर्डर का कुल ₹250 है।',kn:'ನಿಮ್ಮ ಆರ್ಡರ್ ಒಟ್ಟು ₹250.',hinglish:'Aapka order total ₹250 hai.'};
  for(const lang of c.languages as string[]){
   const r=await fetch(base+'/api/speech',{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify({text:samples[lang],language:lang}),signal:AbortSignal.timeout(30000)});
   assert(r.ok,'Speech failed for '+lang);const b=Buffer.from(await r.arrayBuffer());assert(b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WAVE');assert.equal(r.headers.get('x-tts-provider'),c.provider,'Cloud provider fallback for '+lang);
   console.log('PASS: '+lang+' cloud WAV from '+c.provider);
  }
 }
 if(!process.env.CHECK_LLM&&!process.env.CHECK_TTS)console.log('Live paid provider checks not requested; no inference or speech charges incurred by this script.');
}
main().catch(e=>{console.error('Release check failed:',e instanceof Error?e.message:'unknown error');process.exitCode=1});

import {test} from 'node:test';
import type {ZodRawShapeCompat} from '@modelcontextprotocol/sdk/server/zod-compat.js';
import assert from 'node:assert/strict';
import {liveConstraints,refinementArgs,offerDecision,pendingDecision,rememberConstraints} from '../apps/backend/src/intelligence';
import {compileSearch,entityQuery,explicitEntity,verifiedConstraints} from '../apps/backend/src/search-compiler';
import {applySearchPlan,resolveClarification,searchYes} from '../apps/backend/src/live-dialogue';
import {adaptiveRecovery} from '../apps/backend/src/adaptive-recovery';
const initial='Find something spicy vegetarian under ₹300, no peanuts, within 30 minutes.';
const setup=()=>liveConstraints(undefined,[],initial);
test('v0.6.1 real Groq failure: composite descriptor is not a dish query',()=>{
 const {memory,hard}=setup();
 applySearchPlan(memory,{action:'search',query:'spicy vegetarian',spice:'hot'},initial);
 assert.deepEqual(refinementArgs(memory,hard,500),{spice_level:'hot',max_price:300,max_eta_minutes:30,diet:'veg',exclude_allergens:['peanuts'],quantity:1,limit:30});
 for(const q of ['spicy vegetarian','any spice level','something cheaper','vegetarian food','mild food','under ₹300','food available','warm comfort food','a hearty and satisfying meal','accha food','mast khana'])assert.equal(entityQuery(q),undefined,q);
 assert.equal(entityQuery('Hot Dog'),'Hot Dog');assert.equal(entityQuery('South Indian'),'South Indian');
 assert.equal(explicitEntity('paneer','Find Mysore Masala Dosa'),undefined);
 assert.equal(explicitEntity('Mysore Masala Dosa','Find Mysore Masala Dosa'),'Mysore Masala Dosa');
});
test('old poisoned state is repaired on load, legacy parser cannot reintroduce any-spice query',()=>{
 const {memory}=rememberConstraints(undefined,[],initial);memory.preferences.query='spicy vegetarian';
 const next=liveConstraints(memory,[],'Find vegetarian food under ₹300 without peanuts, within 90 minutes, any spice level.');
 applySearchPlan(next.memory,{action:'search',query:'any spice level',spice:'hot'},'Find vegetarian food under ₹300 without peanuts, within 90 minutes, any spice level.');
 assert.equal(next.memory.preferences.query,undefined);assert.equal(next.memory.preferences.spice_level,undefined);
 assert.equal(next.hard.max_eta_minutes,30);assert.deepEqual(next.hard.exclude_allergens,['peanuts']);
 const fresh=liveConstraints(undefined,[],'Find vegetarian food under ₹300 without peanuts, within 90 minutes, any spice level.');
 assert.equal(fresh.hard.max_eta_minutes,90);assert.equal(refinementArgs(fresh.memory,fresh.hard,500).query,undefined);
});
test('clarification sequence from actual transcript resolves field and value without looping or unsafe relaxation',()=>{
 const {memory,hard}=setup();memory.preferences.spice_level='hot';offerDecision(memory,'p','clarify_constraint');
 assert(searchYes('yap sure'));assert.equal(resolveClarification(memory,pendingDecision(memory,'p')!,'yap sure','p'),'ask');
 assert.equal(memory.decision?.kind,'clarify_constraint');
 assert.equal(resolveClarification(memory,pendingDecision(memory,'p')!,'spice level','p'),'ask');assert.equal(memory.decision?.kind,'clarify_spice');
 assert.equal(resolveClarification(memory,pendingDecision(memory,'p')!,'mild','p'),'search');
 assert.equal(memory.preferences.spice_level,'mild');assert.equal(memory.decision,null);assert.equal(hard.max_price,300);assert.deepEqual(hard.exclude_allergens,['peanuts']);
});
test('yes cannot choose a field; arbitrary allergy or budget adjustment does not resolve a search clarification',()=>{
 const {memory}=setup();offerDecision(memory,'p','clarify_constraint');
 const d=pendingDecision(memory,'p')!;assert.equal(resolveClarification(memory,d,'yes','p'),'ask');
 assert.equal(resolveClarification(memory,d,'allergen restriction','p'),'other');
 assert.equal(resolveClarification(memory,d,'budget','p'),'other');
 assert.equal(pendingDecision(memory,'different'),undefined);assert.equal(pendingDecision(memory,'p',Date.now()+6*60000),undefined);
});
test('follow-up only updates intended fields, and a hallucinated number cannot poison limits',()=>{
 const {memory}=setup();applySearchPlan(memory,{action:'search',spice:'hot'},initial);
 applySearchPlan(memory,{action:'search',spice:'medium'},'Can you dial down the heat a little?');
 applySearchPlan(memory,{action:'search',cheaper:true,query:'something cheaper',constraints:{max_price:1,max_eta_minutes:1}},'Find something cheaper');
 assert.equal(memory.preferences.spice_level,'medium');assert.equal(memory.preferences.sort_by,'price');assert.equal(memory.task.max_price,300);assert.equal(memory.task.max_eta_minutes,30);
 assert.deepEqual(verifiedConstraints('No peanuts', {exclude_allergens:['peanuts']},{diet:'veg',exclude_allergens:['milk']}),{diet:'veg',exclude_allergens:['milk','peanuts']});
 assert.throws(()=>compileSearch({max_price:-1}));assert.throws(()=>compileSearch({spice_level:'unknown'}));
});
test('all adaptive probes use compiled search, keep restrictions, and never write',async()=>{
 const {memory,hard}=setup();memory.preferences.query='spicy vegetarian';memory.preferences.spice_level='hot';
 let n=0;const r=await adaptiveRecovery(memory,hard,300,'p',async(args)=>{
  n++;assert.equal(args.query,undefined);assert.equal(args.diet,'veg');assert.equal(args.max_price,300);assert.deepEqual(args.exclude_allergens,['peanuts']);return {results:[],total_matches:0};
 });assert(n>0&&n<=5);assert.equal(r.proposal,undefined);
});
import {providerFailure} from '../apps/backend/src/llm-orchestrator';
test('provider errors are classified without exposing payloads or keys',()=>{
 assert.equal(providerFailure({statusCode:429}),'rate_limited');
 assert.equal(providerFailure({statusCode:503}),'provider_unavailable');
 assert.equal(providerFailure({name:'AI_NoObjectGeneratedError'}),'schema_invalid');
 assert.equal(providerFailure({name:'TimeoutError'}),'timeout');
});

test('typed slots reject inherited object keys and numeric fields require local evidence',()=>{
 const {memory}=setup();offerDecision(memory,'p','clarify_spice');
 assert.equal(resolveClarification(memory,pendingDecision(memory,'p')!,'constructor','p'),'other');
 assert.deepEqual(verifiedConstraints('₹300, 30 minutes',{}, {max_price:30,max_eta_minutes:300}),{});
 assert.deepEqual(verifiedConstraints('₹300, 30 minutes',{}, {max_price:300,max_eta_minutes:30}),{max_price:300,max_eta_minutes:30});
});

test('compiled search parameters survive a real Streamable HTTP MCP SDK round trip',async()=>{
 const {default:express}=await import('express');
 const {McpServer}=await import('@modelcontextprotocol/sdk/server/mcp.js');
 const {StreamableHTTPServerTransport}=await import('@modelcontextprotocol/sdk/server/streamableHttp.js');
 const {Client}=await import('@modelcontextprotocol/sdk/client/index.js');
 const {StreamableHTTPClientTransport}=await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const {searchSchema}=await import('../apps/backend/src/search-compiler');
 const {z}=await import('zod');
 const app=express();app.use(express.json());
 app.post('/mcp',async(req,res)=>{
  if(req.get('authorization')!=='Bearer fixture-token'){res.status(401).end();return}
  const mcp=new McpServer({name:'compiler-fixture',version:'0.7.0'});
  // Bound SDK type inference at the fixture boundary. The round trip below
  // exercises the original runtime schemas, including optional parameters.
  const inputSchema=searchSchema.shape as unknown as ZodRawShapeCompat;
  const outputSchema={received:z.record(z.unknown())} as unknown as ZodRawShapeCompat;
  mcp.registerTool('search_restaurants',{inputSchema,outputSchema},async(args)=>{

   const value={received:args};return {structuredContent:value,content:[{type:'text',text:JSON.stringify(value)}]};
  });
  const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined});
  res.on('close',()=>{void transport.close();void mcp.close()});
  await mcp.connect(transport);await transport.handleRequest(req,res,req.body);
 });
 const listener=app.listen(0,'127.0.0.1');
 await new Promise<void>(r=>listener.once('listening',r));
 const addr=listener.address();assert(addr&&typeof addr==='object');
 const client=new Client({name:'compiler-check',version:'0.7.0'});
 try{
  await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:'+addr.port+'/mcp'),{requestInit:{headers:{Authorization:'Bearer fixture-token'}}}));
  const tools=await client.listTools();assert.equal(tools.tools[0].name,'search_restaurants');
  const {memory,hard}=setup();applySearchPlan(memory,{action:'search',query:'spicy vegetarian',spice:'hot'},initial);
  const args=refinementArgs(memory,hard,300);
  const r=await client.callTool({name:'search_restaurants',arguments:args});assert(!r.isError);
  assert.deepEqual((r.structuredContent as any).received,args);
 }finally{await client.close();await new Promise<void>(r=>listener.close(()=>r()))}
});

test('explicit spice and price refinements survive missing or wrong planner fields',()=>{
 const {memory,hard}=setup();
 applySearchPlan(memory,{action:'search'},initial);
 assert.equal(refinementArgs(memory,hard,500).spice_level,'hot');
 applySearchPlan(memory,{action:'search',spice:'hot'},'Make it less spicy.');
 assert.equal(refinementArgs(memory,hard,500).spice_level,'mild');
 applySearchPlan(memory,{action:'search'},'Find something cheaper.',[{total_price:292} as any]);
 assert.equal(refinementArgs(memory,hard,500).max_price,291.99);
 assert.equal(memory.task.max_price,300);
 assert.equal(refinementArgs(memory,hard,500).spice_level,'mild');
});

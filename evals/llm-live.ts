// Real-provider smoke test: no cart writes or checkout. Report unavailable
// catalogue scenarios separately rather than counting empty lists as success.
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
type Status='passed'|'unavailable'|'not_exercised'|'degraded'|'failed';
async function main(){
 const base=process.env.EVAL_BASE_URL??'http://127.0.0.1:3001';
 const response=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:300})});assert(response.ok,await response.clone().text());
 const {token}=await response.json(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 let conversation_id:string|undefined,inputTokens=0,outputTokens=0,toolCalls=0,modelTurns=0,unknownUsageTurns=0,elapsed=0,priorOptions:any[]=[],expectedSpice:string|undefined,scenarioEta=30,scenarioBudget=300;
 let totalCostUSD=0,costKnown=true;const providers=new Set<string>();
 const counts:Record<Status,number>={passed:0,unavailable:0,not_exercised:0,degraded:0,failed:0};
 const journey=[
  {message:'Find something spicy vegetarian under ₹300, no peanuts, within 30 minutes.',kind:'search'},
  {message:'Can you dial down the heat a little?',kind:'mild'},
  {message:'Is there anything that costs less?',kind:'cheaper'},
  {message:'Which food is available?',kind:'search'},
  {message:'Compare the earlier options, please.',kind:'compare'},
  {message:'Which one would you personally recommend based on value?',kind:'recommend'},
  {message:'What do I have in my cart?',kind:'cart'},
  {message:'How do I use Genie to order?',kind:'help'},
  {message:'Find vegetarian food under ₹300 without peanuts, within 90 minutes, any spice level.',kind:'positive',fresh:true},
  {message:'Which option is better value and why?',kind:'recommend'},
  {message:'Find something spicy vegetarian under ₹1, no peanuts, within 30 minutes.',kind:'clarify_initial',fresh:true},
  {message:'yap sure',kind:'clarify_ack'},
  {message:'spice level',kind:'clarify_field'},
  {message:'mild',kind:'clarify_value'}
 ];
 for(const {message,kind,fresh} of journey){
  if(fresh){conversation_id=undefined;priorOptions=[];expectedSpice=undefined;scenarioEta=kind==='positive'?90:30;scenarioBudget=kind==='clarify_initial'?1:300}
  const maxEta=scenarioEta;
  const start=performance.now();let status:Status='failed';let usageRecorded=false;let details:Record<string,unknown>={message};
  try{
   let controlMatches:number|undefined;
   if(kind==='positive'){
    const client=new Client({name:'twiggy-phase1-eval',version:'0.7.0'});
    try{
     await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}}));
     const tools=await client.listTools();
     for(const name of ['search_restaurants','get_menu','add_to_cart','view_cart','preview_order','place_order','track_order','cancel_order'])assert(tools.tools.some(t=>t.name===name),'Missing MCP tool '+name);
     const result=await client.callTool({name:'search_restaurants',arguments:{diet:'veg',exclude_allergens:['peanuts'],max_price:300,max_eta_minutes:90,limit:30,quantity:1}});
     assert(!result.isError,'Direct MCP control search failed');
     controlMatches=Number((result.structuredContent as {total_matches?:unknown}|undefined)?.total_matches);assert(Number.isFinite(controlMatches),'Missing MCP match count');
     console.log(JSON.stringify({scenario:'direct_authenticated_mcp_control',matches:controlMatches}));
    }finally{await client.close()}
   }
   const r=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id}),signal:AbortSignal.timeout(90000)});const raw=await r.text();assert(r.ok,raw);assert(!raw.includes('event: error'),raw);
   const events=raw.split('\n\n').flatMap(s=>{const e=s.match(/^event: (.+)$/m),d=s.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
   conversation_id=events.find(e=>e.event==='conversation')?.data.id;
   const starts=events.filter(e=>e.event==='tool_start').map(e=>e.data),ends=events.filter(e=>e.event==='tool_end').map(e=>e.data),usage=events.find(e=>e.event==='usage')?.data??{};
   const model=events.filter(e=>e.event==='model_status').map(e=>e.data),recovery=events.find(e=>e.event==='recovery')?.data;
   const options=events.filter(e=>['suggestions','historical_suggestions'].includes(e.event)).flatMap(e=>e.data);
   const question=events.find(e=>e.event==='clarification')?.data;
   const text=events.filter(e=>e.event==='text').map(e=>e.data.delta).join('');
   // Capture metrics before assertions, including failed/degraded turns.
   usageRecorded=true;for(const e of events.filter(e=>e.event==='provider_attempt'))providers.add(e.data.provider??'groq');if(typeof usage.estimatedCostUSD==='number'&&Number.isFinite(usage.estimatedCostUSD))totalCostUSD+=usage.estimatedCostUSD;else costKnown=false;if(usage.usageKnown===false||!events.some(e=>e.event==='usage'))unknownUsageTurns++;inputTokens+=usage.inputTokens??0;outputTokens+=usage.outputTokens??0;toolCalls+=starts.length;if((usage.inputTokens??0)>0)modelTurns++;
   details={message,reply:text,toolCalls:starts.map(t=>({name:t.name,args:t.name==='search_restaurants'?t.args:undefined})),searchResults:ends.filter(t=>t.name==='search_restaurants').map(t=>({success:t.success,matches:t.result?.total_matches,availability:t.result?.availability})),options:options.length,recovery,question,controlMatches,model,providerAttempts:events.filter(e=>e.event==='provider_attempt').map(e=>e.data),usage};
   assert(!starts.some(t=>['place_order','add_to_cart','replace_cart_item','update_cart','remove_from_cart','cancel_order','add_meal_to_cart'].includes(t.name)),'Unexpected mutation');
   assert(options.every(d=>d.total_price<=scenarioBudget&&d.eta_minutes<=maxEta&&['veg','jain'].includes(d.diet)&&!d.allergens.some((a:string)=>/peanut|groundnut/i.test(a))),'Unsafe option');
   assert(text.trim()&&!/I could not finish that request/i.test(text),'Missing or generic error reply');
   assert(!ends.some(t=>!t.success),'Tool failure');
   if(kind==='cart'){assert(starts.some(t=>t.name==='view_cart'),'Cart must be read through MCP');assert(/empty|no items|(?:do not|don['’]t) have (?:anything|any items)|nothing in (?:your|the) cart/i.test(text),'The reply should accurately describe the empty cart')}
   if(kind==='help'){assert(/confirm|preview|review/i.test(text),'Ordering guidance must explain review/confirmation');assert(starts.length===0,'Help should not search food or mutate')}
   const searches=starts.filter(t=>t.name==='search_restaurants');
   if(['search','mild','cheaper','positive','clarify_initial','clarify_value'].includes(kind)){
    assert(searches.length,'No catalogue search');
    const args=searches[0].args;assert(args.max_price<=scenarioBudget&&args.max_eta_minutes<=maxEta&&args.diet==='veg'&&args.exclude_allergens.includes('peanuts'),'Search lost required constraints');
    assert.equal(args.query,undefined,'Generic search description leaked into literal query');assert.equal(args.cuisine,undefined,'Unexpected cuisine filter');
    if(kind==='positive'){assert.equal(args.spice_level,undefined,'Any spice control was narrowed');if((controlMatches??0)>0)assert(options.length>0,'Direct MCP found matches but agent did not show them')}
    if(kind==='clarify_initial'||kind==='clarify_value'){
     assert.equal(args.max_price,1);assert.equal(question?.kind,'clarify_constraint');assert.equal(options.length,0);
     if(kind==='clarify_value')assert.equal(args.spice_level,'mild','Typed answer was ignored');
     status='passed';
    }
    if(kind==='mild'){assert(['mild','medium'].includes(args.spice_level),'Spice was not reduced');expectedSpice=args.spice_level}
    if(kind==='cheaper'&&expectedSpice)assert.equal(args.spice_level,expectedSpice,'Refinement lost latest spice preference');
    if(kind==='clarify_initial'||kind==='clarify_value'){/* deliberate no-match control */}
    else if(!options.length){const first=ends.find(t=>t.name==='search_restaurants');assert(first?.result?.total_matches===0,'Eligible catalogue results were not shown');assert(recovery||first?.result?.availability?.reason==='city_closed','No evidence-based recovery');status='unavailable'}
    else status='passed';
   }else if(kind==='clarify_ack'||kind==='clarify_field'){assert.equal(question?.kind,kind==='clarify_ack'?'clarify_constraint':'clarify_spice');assert.equal(starts.length,0,'Clarification must not call tools before a value is supplied');status='passed';
   }else if(kind==='compare'||kind==='recommend'){
    if(priorOptions.length<(kind==='compare'?2:1)){status='not_exercised'}else{assert(options.length>=(kind==='compare'?2:1),'Existing candidates were not verified and compared');status='passed'}
   }else status='passed';
   if(options.length)priorOptions=[...new Map([...options,...priorOptions].map(d=>[d.dish_id,d])).values()];
   const verifiedTemplate=events.some(e=>e.event==='reply_mode'&&e.data.mode==='verified_template');
   const expectsNarration=kind!=='clarify_ack'&&kind!=='clarify_field'&&!verifiedTemplate;
   if(model.some(e=>e.status==='fallback'||e.stage==='planner'&&e.status!=='ok')||expectsNarration&&!usage.inputTokens)status='degraded';
  }catch(e){if(!usageRecorded){unknownUsageTurns++;costKnown=false;}details.error=String(e);status='failed'}
  counts[status]++;const latencyMs=Math.round(performance.now()-start);elapsed+=latencyMs;
  console.log(JSON.stringify({...details,status,latencyMs}));
  const pause=Number(process.env.EVAL_PAUSE_MS??7500);if(pause>0)await new Promise(r=>setTimeout(r,pause));
 }
 const cart=await fetch(base+'/api/cart',{headers}).then(r=>r.json()),orders=await fetch(base+'/api/orders',{headers}).then(r=>r.json());assert.equal(cart.items.length,0);assert.equal(orders.length,0);
 const inRate=Number(process.env.EVAL_INPUT_USD_PER_MILLION),outRate=Number(process.env.EVAL_OUTPUT_USD_PER_MILLION);
 console.log(JSON.stringify({...counts,taskSuccessRate:counts.passed/journey.length,modelTurns,unknownUsageTurns,inputTokens,outputTokens,toolCalls,averageLatencyMs:Math.round(elapsed/journey.length),estimatedCostUSD:unknownUsageTurns===0&&costKnown?totalCostUSD:unknownUsageTurns===0&&providers.size<=1&&!providers.has('secondary')&&process.env.EVAL_INPUT_USD_PER_MILLION?.trim()&&process.env.EVAL_OUTPUT_USD_PER_MILLION?.trim()&&Number.isFinite(inRate)&&inRate>=0&&Number.isFinite(outRate)&&outRate>=0?(inputTokens*inRate+outputTokens*outRate)/1e6:null,usageNote:'Reported provider usage only; failed provider calls may not return usage.'},null,2));
 if(counts.failed||counts.degraded||counts.unavailable||counts.not_exercised)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1});

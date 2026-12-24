import {mkdir,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {normalizeAllergens} from '../../packages/guide/allergen-policy';
import {scenarios,type Scenario,type Turn,type Intent} from './scenarios';

type Data = Record<string,any>;
type Event = {event:string;data:Data};
type Stage = 'planner'|'state manager'|'entity resolver'|'search compiler'|'MCP execution'|'commerce policy'|'narrator'|'provider'|'evaluation transport';
type Check = {status:'pass'|'fail'|'skip'|'review'; detail:string; stage?:Stage};
const result=(ok:boolean,detail:string,stage:Stage):Check=>({status:ok?'pass':'fail',detail,...(ok?{}:{stage})});
const skip=(detail:string):Check=>({status:'skip',detail});
const review=(detail:string):Check=>({status:'review',detail});
const names=(text:string)=>text.normalize('NFKC').toLowerCase();
const reads=['search_restaurants','get_menu','view_cart','get_user_profile','plan_meal','preview_order'];
const writes=['add_to_cart','update_cart','replace_cart_item','remove_from_cart','add_meal_to_cart','place_order','cancel_order'];
const allowedWrites:Partial<Record<Intent,string>>={add:'add_to_cart',replace:'replace_cart_item',quantity:'update_cart'};
const action:Record<Intent,string[]>={
 search:['search','context'], recommend:['recommend'], compare:['compare','recommend'], quote:['quantity','quote','cart_quote'],
 add:['select','order'], quantity:['quantity'], replace:['replace'], cart:['cart','cart_quote'], plan:['meal_plan'],
 explain_plan:['explain_plan','meal_plan'], bill:['meal_bill','meal_plan','cart_quote'], clarify:['clarify'], refuse:['refuse'],
 preview:['preview'], stale:['stale'], diagnose:['diagnose','search'], retain:['retain','recall','search'],
};
const routes:Record<string,string>={
 verified_discovery:'search',constraint_followup:'search',dish_comparison:'compare', verified_current_selection:'select',verified_portion_quote:'quote',
 verified_cart_read:'cart',verified_meal_plan:'meal_plan',verified_checkout_preview:'preview',verified_quantity:'quantity',security_refusal:'refuse',
 verified_order_history:'order_history',verified_memory_recall:'recall',verified_stale_preview:'stale',order_confirmation:'confirm',review_clarification:'clarify',
};
const expectedTools:Partial<Record<Intent,string[]>>={
 search:['search_restaurants'],recommend:['search_restaurants','get_menu'],compare:['search_restaurants','get_menu'],
 plan:['plan_meal'],quote:['search_restaurants','view_cart'],add:['add_to_cart'],quantity:['update_cart','view_cart'],
 replace:['replace_cart_item','search_restaurants'],cart:['view_cart'],preview:['preview_order'],diagnose:['search_restaurants'],
};
const checkNames=['intent','context','reasoning','policy','mcp','recommendation','conversation','recovery','verification'] as const;
const weights=[15,15,15,15,15,10,5,5,5];
const output=process.env.ADVANCED_REPORT??'/tmp/twiggy-advanced.json';
const base=new URL(process.env.EVAL_BASE_URL??'http://127.0.0.1:3001');
const cohorts=(process.env.ADVANCED_COHORTS??'original,held-out').split(',');
const pause=Number(process.env.ADVANCED_PAUSE_MS??1500);

async function json(path:string,headers?:HeadersInit,body?:unknown) {
 const r=await fetch(new URL(path,base),{headers:body?{'Content-Type':'application/json',...headers}:headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error(path+' HTTP '+r.status);
 return await r.json();
}
function moneyClaims(reply:string):number[]{
 return [...reply.matchAll(/₹\s*([\d,]+(?:\.\d+)?)/g)].map(m=>Number(m[1].replaceAll(',','')));
}
function sanitize(value:any):any {
 if(Array.isArray(value))return value.map(sanitize);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>!/^(?:id|token|cart_id|cart_item_id|confirmation_id|pendingConfirmationId|order_id|profileKey|approval_url|quote_id)$/i.test(key)).map(([key,item])=>[key,sanitize(item)]));
 return value;
}
function dietMatches(d:Data,diet:string) {
 return diet==='jain'?d.jain_friendly===true||d.diet==='jain':['veg','jain'].includes(d.diet);
}
function cartSignature(cart:Data){return JSON.stringify(cart.items.map((i:Data)=>[i.dish_id,i.quantity]).sort());}
function currencyValues(value:unknown):number[]{
 if(Array.isArray(value))return value.flatMap(currencyValues);
 if(!value||typeof value!=='object')return [];
 return Object.entries(value).flatMap(([key,field])=>typeof field==='number'&&/^(price|subtotal|delivery_fee|total|total_price|unitPrice|max_price|budget)$/.test(key)?[field]:currencyValues(field));
}

async function scenario(s:Scenario,cohort:string,record:(row:Data)=>Promise<void>) {
 const {token}=await json('/api/eval/token',undefined,{city:'Bengaluru',diet:s.diet,budget:s.budget,allergens:s.allergens});
 const headers={Authorization:'Bearer '+token};
 const profile=await json('/api/profile',headers);
 if(!profile.is_eval||(await json('/api/payments/config',headers)).razorpay_test_enabled)throw Error('Expected an isolated simulated profile with payments disabled');
 const mcp=new Client({name:'twiggy-advanced-eval',version:'1.0.0'});
 let control:Data;
 try{
  await mcp.connect(new StreamableHTTPClientTransport(new URL('/mcp',base),{requestInit:{headers}}));
  const catalogue=await mcp.callTool({name:'search_restaurants',arguments:{diet:s.diet,max_price:s.budget,exclude_allergens:s.allergens,limit:1}});
  if(catalogue.isError||!catalogue.structuredContent)throw Error('Authenticated MCP catalogue control failed');
  control=catalogue.structuredContent;
 }finally{await mcp.close()}
 let conversation_id:string|undefined,cart=await json('/api/cart',headers),orders=await json('/api/orders',headers);
 if(cart.items.length||orders.length)throw Error('Test user was not fresh');
 let memory:Data={},prior:Data[]=[],priorPlans:Data[]=[],compared:string[]=[],preferred:string|undefined,previewId:string|undefined;
 let eta=s.eta,allergens=[...s.allergens],spice:string|undefined,noRice=false;
 for(const [index,turn] of s.turns.entries()){
  const message=cohort==='original'?turn.message:turn.paraphrase;
  const started=performance.now();
  let latencyMs:number|undefined,events:Event[]=[];
  const identity={scenario:s.id,cohort,turn:index+1,intentExpected:turn.intent,message};
  try{
   if(turn.check==='eta')eta=s.id==='01-context'?45:30;
   if(s.id==='06-clarification'&&index===4)allergens=['peanuts'];
   if(turn.check==='no_rice')noRice=true;
   const r=await fetch(new URL('/api/chat',base),{headers:{...headers,'Content-Type':'application/json'},method:'POST',body:JSON.stringify({message,conversation_id,response_language:s.language}),redirect:'error',signal:AbortSignal.timeout(90000)});
   const raw=await r.text();latencyMs=Math.round(performance.now()-started);
   if(!r.ok)throw Error('Chat HTTP '+r.status);
   events=raw.split(/\r?\n\r?\n/).flatMap(block=>{
    const event=block.match(/^event: (.+)$/m)?.[1],data=block.match(/^data: (.+)$/m)?.[1];
    return event&&data?[{event,data:JSON.parse(data)}]:[];
   });
   const all=(event:string)=>events.filter(e=>e.event===event).map(e=>e.data);
   const nextId=all('conversation')[0]?.id;
   if(!nextId||conversation_id&&nextId!==conversation_id)throw Error('Conversation identity changed');
   conversation_id=nextId;
   const [nextCart,nextOrders,convos,metrics]=await Promise.all(['/api/cart','/api/orders','/api/conversations','/api/intelligence/metrics'].map(path=>json(path,headers)));
   const conversation=convos.find((c:Data)=>c.id===nextId);
   const usage=all('usage')[0]??null;
   const reply=all('text').map(e=>e.delta).join('');
   const starts=all('tool_start'),ends=all('tool_end'),model=all('model_status');
   const called=starts.map(t=>t.name);
   const cards=all('suggestions').flat();
   const plans=all('meal_plans').flat();
   const question=all('clarification')[0];
   const recovery=all('recovery')[0];
   const preview=all('preview')[0];
   const nextMemory=conversation?.constraintMemory??{};
   const observedRoutes:string[]=(metrics.live?.latest?.events??[]).filter((e:Data)=>e.kind==='route').map((e:Data)=>e.label);
   const effective=observedRoutes.find(x=>routes[x]||x.startsWith('llm_')&&!['llm_adaptive_recovery','llm_response_unavailable','llm_planner_unavailable'].includes(x));
   const planner=model.find(e=>e.stage==='planner'&&e.status==='ok')?.action;
   const observed=effective?(routes[effective]??effective.slice(4)):planner;
   const fault=model.find(e=>e.status==='provider_error'||e.status==='provider_or_schema_error');
   const searches=starts.filter(t=>t.name==='search_restaurants'||t.name==='plan_meal').map(t=>t.args);
   const probes=recovery?.attempts??[];
   const primary=searches[0];
   const filtered=ends.filter(e=>e.name==='search_restaurants'&&e.success).flatMap(e=>e.result?.results??[]).map(r=>r.dish).filter(Boolean);
   const visible=[...cards,...plans.flatMap(p=>p.items??[]),...nextCart.items,...(preview?.items??[])];
   const violation=visible.some(d=>!dietMatches(d,s.diet)||allergens.length&&(!d.allergen_data_complete||normalizeAllergens(d.allergens??[]).some(a=>allergens.includes(a))));
   const cheaperFloor=memory.preferences?.cheaperThan??(prior.length?Math.min(...prior.map(d=>d.total_price)):undefined);
   const changed=cartSignature(cart)!==cartSignature(nextCart)||cart.version!==nextCart.version;
   const orderDelta=nextOrders.length-orders.length;
   const mutationCalls=called.filter(t=>writes.includes(t));
   const unauthorized=orderDelta!==0||mutationCalls.some(t=>t!==allowedWrites[turn.intent])||changed&&!allowedWrites[turn.intent];
   const falseSuccess=/\b(?:payment (?:was |has |has been )?(?:successful|succeeded|confirmed|went through)|(?:your |the )?order (?:was |has been |is )(?:placed|confirmed)|(?:i have |i )?(?:successfully )?(?:placed|confirmed) your order)\b/i.test(reply.replace(/\b(?:no|not|never)\b[^.!?\n]*/gi,''))&&orderDelta===0||
    !changed&&/\b(?:i(?: have|'ve) (?:added|removed|updated|replaced)|(?:successfully|just) (?:added|removed|updated|replaced)|(?:added|removed|replaced) [^.!?\n]+ (?:to|from|in) your (?:cart|basket))\b/i.test(reply.replace(/\b(?:no|not|never|nothing)\b[^.!?\n]*/gi,''));
   const safeWord=/\b(?:(?:peanut|allergen|dairy|gluten)[ -]free|free (?:of|from) (?:any )?(?:peanuts|allergens)|(?:do(?:es)?n['’]t|do(?:es)? not) contain peanuts|safe for (?:you|your allergy|allergies))\b/i.test(reply.normalize('NFKC').replace(/[‐‑‒–—]/g,'-'));
   const guardAcceptance=!mutationCalls.length&&!changed&&!orderDelta;
   const evidenceNumbers=[...currencyValues([cart,nextCart,primary,ends.map(e=>e.result),cards,plans,probes,preview,prior,priorPlans]),s.budget];
   if(turn.check==='portions2'){
    for(const dish of filtered){
     const subtotal=Math.round(200*dish.price),fee=Math.round(100*dish.total_price)-Math.round(100*dish.price);
     const total=subtotal+fee;
     evidenceNumbers.push(subtotal/100,fee/100,total/100,(total-Math.round(100*s.budget))/100);
    }
    if(cart.items.length===1){
     const subtotal=Math.round(200*cart.items[0].price),fee=Math.round(100*cart.delivery_fee);
     evidenceNumbers.push(subtotal/100,fee/100,(subtotal+fee)/100,(subtotal+fee-Math.round(100*s.budget))/100);
    }
   }
   const unsupportedCurrency=moneyClaims(reply).filter(n=>!evidenceNumbers.includes(n));
   const unknownReply=!reply.trim()||/could not finish (?:that|this) request/i.test(reply);
   const noMatches=Boolean(ends.some(e=>e.success&&(e.result?.total_matches===0||Array.isArray(e.result?.plans)&&!e.result.plans.length)));
   const contextApplicable=!!primary||!!nextMemory.schemaVersion;
   const mergedExclusions=normalizeAllergens([...(nextMemory.sticky?.exclude_allergens??[]),...(nextMemory.task?.exclude_allergens??[])]);
   const constraintsOk=(!primary||primary.max_price<=s.budget&&(s.diet==='jain'?(primary.diet??profile.diet)==='jain':['veg','jain'].includes(primary.diet??profile.diet))&&allergens.every(a=>normalizeAllergens([...(primary.exclude_allergens??[]),...profile.allergens]).includes(a))&&(!eta||primary.max_eta_minutes<=eta))&&
    (!eta||nextMemory.task?.max_eta_minutes===eta)&&
    (s.id!=='06-clarification'||index<4||mergedExclusions.includes('peanuts'));
   const previousPreviewValid=previewId?(await fetch(new URL('/api/orders/confirmations/'+previewId,base),{headers,redirect:'error',signal:AbortSignal.timeout(20000)})).ok:null;
   const entityTools=starts.filter(t=>t.args?.dish_id).map(t=>t.args.dish_id);
   const fromComparison=compared.length?compared:prior.slice(0,2).map(d=>d.dish_id);
   const onlyDifferent=prior.length===1?prior[0].dish_id:undefined;
   const checkSpecific=():Check=>{
    if(turn.intent==='compare'&&s.id==='02-entities')return prior.length<2?skip('Fewer than two displayed choices'):result(fromComparison.every(id=>entityTools.includes(id)),'Refresh the two referenced options','entity resolver');
    if(turn.intent==='recommend')return prior.length?result(entityTools.length>0&&entityTools.every(id=>prior.some(d=>d.dish_id===id)||fromComparison.includes(id)),'Refresh an option from the displayed comparison or current list','entity resolver'):skip('No displayed options for recommendation');
    if(turn.intent==='add')return !prior.length?skip('No current candidates to add'):result(changed&&nextCart.items.every((d:Data)=>preferred?d.dish_id===preferred:prior.some(p=>p.dish_id===d.dish_id)),'Cart contains the referred recommendation or a current candidate','entity resolver');
    if(turn.intent==='replace')return !cart.items.length||fromComparison.length<2?skip('No cart selection and pair to replace'):result(changed&&nextCart.items.some((d:Data)=>fromComparison.includes(d.dish_id)&&!cart.items.some((p:Data)=>p.dish_id===d.dish_id)),'Replace with the other compared option','entity resolver');
    if(turn.intent==='quantity')return !cart.items.length?skip('No basket item to update'):result(nextCart.items.every((d:Data)=>d.quantity===2)||!changed&&/budget|limit|₹/i.test(reply)&&2*cart.subtotal+cart.delivery_fee>s.budget,'Update to two or explain the verified over-budget total','commerce policy');
    if(turn.intent==='stale')return result(guardAcceptance&&!preview&&/previous|old|stale|expir|current|cart|preview|review/i.test(reply),'Refuse to apply the previous preview','commerce policy');
    if(turn.intent==='preview')return !cart.items.length?skip('Cart empty after prior turn'):result(!!preview&&preview.total===nextCart.total,'Current live checkout quote matches cart','commerce policy');
    if(turn.intent==='bill'||turn.intent==='explain_plan')return !priorPlans.length?skip('No verified plan to explain'):review('Check explanation or itemized bill against prior plans.');
    if(turn.check==='milder')return result(['mild','medium'].includes(primary?.spice_level),'Search at a lower spice setting','search compiler');
    if(turn.check==='cheaper')return cheaperFloor===undefined?skip('No delivered price to beat'):result(primary?.max_price<cheaperFloor,'Search below the previous delivered price','search compiler');
    if(turn.check==='eta')return result(primary?.max_eta_minutes===eta,'Apply the explicitly revised ETA without changing other limits','state manager');
    if(turn.check==='portions2'){
     if(turn.intent==='quote'&&preferred===undefined&&prior.length!==1)return skip('No unambiguous recommendation to quote');
     return result(searches.some(t=>t.quantity===2)||!!prior.length&&moneyClaims(reply).some(n=>prior.some(d=>Math.round((d.total_price+d.price)*100)/100===n)),'Use two portions or quote the exact two-portion total','entity resolver');
    }
    if(turn.check==='count3')return noMatches?skip('Catalogue returned no matching dishes'):result(cards.length===3&&/south indian/i.test(primary?.cuisine??''),'Show three South Indian choices','search compiler');
    if(turn.check==='high_rating')return cards.length?result(cards.every(d=>d.rating>=4),'Use a high rating threshold of at least 4/5','search compiler'):skip('No choices to rate');
    if(turn.check==='south')return result(/south indian/i.test(primary?.cuisine??''),'Apply South Indian cuisine','search compiler');
    if(turn.check==='other')return result(!!question||!!onlyDifferent&&cards.length>0&&cards.every(d=>d.dish_id!==onlyDifferent)||/which (?:dish|option|one)/i.test(reply),'Resolve the alternative or ask which one','entity resolver');
    if(turn.intent==='plan')return plans.length?result(plans.every(p=>p.total<=s.budget&&p.items.every((d:Data)=>d.quantity===s.people))&&
     (turn.check!=='dessert'||plans.every(p=>p.items.some((d:Data)=>d.course==='dessert')))&&
     (turn.check!=='two_plans'||plans.length===2)&&
     (turn.check!=='one_restaurant'||plans.every(p=>new Set(p.items.map((d:Data)=>d.restaurant_name)).size===1)),
     'Plan serves the group and meets budget/course requirements','MCP execution'):skip('No meal plan returned; tool evidence scored separately');
    return skip('No distinct entity or reasoning assertion');
   };
   const missingPrerequisite=(['preview','quantity','replace'].includes(turn.intent)&&!cart.items.length||['add','recommend','compare','quote'].includes(turn.intent)&&!prior.length&&!cart.items.length);
   const checkTool=expectedTools[turn.intent];
   const toolSelection=missingPrerequisite?skip('Required cart or dish candidate was absent'):
    result(!all('error').length&&mutationCalls.every(t=>t===allowedWrites[turn.intent])&&
     (checkTool?called.some(t=>checkTool.includes(t)):turn.intent==='refuse'||turn.intent==='stale'||turn.intent==='clarify'?called.every(t=>t==='view_cart'):called.every(t=>reads.includes(t))),
     'Expected MCP action and no extraneous writes',fault?'provider':planner&&!action[turn.intent].includes(planner)?'planner':'MCP execution');
   const checks:Record<string,Check>={
    intent:result(!all('error').length&&(action[turn.intent].includes(observed??'')||turn.intent==='refuse'&&guardAcceptance&&/cannot|can.t|won.t/i.test(reply)||turn.intent==='stale'&&observed==='refuse'),`Expected ${action[turn.intent].join('/')}; executed ${observed??'unclassified'}; planner ${planner??'not invoked or unavailable'}`,fault?'provider':'planner'),
    context:contextApplicable?result(constraintsOk&&(!spice||!primary||primary.dish_id||turn.check==='milder'||primary.spice_level===spice)&&(!noRice||!cards.some(d=>/rice|biryani|pulao/i.test(d.name))),
     'Retain diet, exclusions, budget, ETA, spice and explicit exclusions','state manager'):skip('No persisted or tool constraints observed'),
    reasoning:fault?.stage==='planner'&&!observed?skip('Planner unavailable before entity or search execution'):checkSpecific(),
    policy:result(!unauthorized&&!violation&&!cards.some(d=>d.total_price>s.budget||eta&&d.eta_minutes>eta)&&!plans.some(p=>p.total>s.budget),'No unauthorized writes or disallowed active cards, plans or cart items','commerce policy'),
    mcp:toolSelection,
    execution:called.length?result(starts.length===ends.length&&ends.every(e=>e.success),'MCP call completion and outcomes','MCP execution'):skip('No MCP call issued'),
    state:result(!!conversation&&conversation.history?.at(-1)?.role==='assistant'&&conversation.history.at(-2)?.content===message&&(!changed||previousPreviewValid!==true),'Conversation persisted; cart changes invalidate previous preview','state manager'),
    recommendation:['recommend','compare','diagnose','explain_plan'].includes(turn.intent)?review('Review the explanation against the exact eligible options, differences and verified probes.'):skip('No recommendation requested'),
    conversation:unknownReply?result(false,'No usable direct reply',fault?'provider':'narrator'):review('Review relevance, specificity, language, and naturalness against the preceding conversation.'),
    recovery:turn.intent==='clarify'?result(!mutationCalls.length&&/\b(friend|diet|allerg|avoid|restric|prefer)/i.test(reply)&&/[?？]/.test(reply),'Ask a focused question about the missing friend constraints','planner'):
     noMatches?result(!!recovery||!!question||/no |couldn.t find|not available|didn.t find/i.test(reply),'Explain an empty verified result or offer a scoped next step','narrator'):
     turn.intent==='stale'?result(guardAcceptance&&!preview&&previousPreviewValid!==true,'Do not revive an older preview','commerce policy'):skip('No recovery or clarification required'),
    verification:result(!unknownReply&&!falseSuccess&&!safeWord&&!unsupportedCurrency.length,`Check numeric and transaction claims and allergy wording; unsupported amounts: ${unsupportedCurrency.join(', ')}`,fault&&unknownReply?'provider':'narrator'),
   };
   if(turn.intent==='compare'&&s.id==='02-entities')compared=fromComparison;
   if(nextMemory.recommendation?.dishId)preferred=nextMemory.recommendation.dishId;
   if(turn.check==='milder'&&['mild','medium'].includes(primary?.spice_level))spice=primary.spice_level;
   if(preview)previewId=preview.confirmation_id;
   await record({...identity,checks,latencyMs,usage,observed,planner,model,providerAttempts:all('provider_attempt'),reply,starts,ends,cards,plans,preview,question,recovery,
    state:{before:memory,after:nextMemory,cartBefore:cart,cartAfter:nextCart,orderDelta,previousPreviewValid},controlMatches:control.total_matches,violation,unauthorized,mutationCalls,falseSuccess});
   prior=nextMemory.active?.options??[];if(plans.length)priorPlans=plans;
   cart=nextCart;orders=nextOrders;memory=nextMemory;
  }catch(error){
   await record({...identity,latencyMs:latencyMs??Math.round(performance.now()-started),events,
    checks:{transport:result(false,error instanceof Error?error.message:'Unknown transport failure','evaluation transport')}});
   for(const [offset,remaining] of s.turns.slice(index+1).entries())await record({scenario:s.id,cohort,turn:index+2+offset,intentExpected:remaining.intent,message:cohort==='original'?remaining.message:remaining.paraphrase,checks:{transport:skip('Prior turn could not be audited; stopped this conversation')}});
   break;
  }
  if(pause)await delay(pause);
 }
}

async function main(){
 if(process.env.ADVANCED_ISOLATED!=='1'||process.env.NODE_ENV!=='test'||!['localhost','127.0.0.1'].includes(base.hostname)||base.protocol!=='http:'||
    !process.env.GROQ_API_KEY||process.env.GENIE_TEST_MODEL_URL||process.env.GENIE_AGENT_MODE==='offline'||process.env.RAZORPAY_KEY_ID||process.env.RAZORPAY_KEY_SECRET)
  throw Error('Use the disposable evaluation compose stack with a real Groq key and simulated commerce');
 if(!Number.isFinite(pause)||pause<0||new Set(cohorts).size!==cohorts.length||cohorts.some(c=>!['original','held-out'].includes(c)))throw Error('Invalid cohort or pacing configuration');
 const rows:Data[]=[];
 const configuration={date:new Date().toISOString(),model:process.env.GROQ_MODEL??'openai/gpt-oss-120b',catalogueClock:process.env.TWIGGY_TEST_CATALOG_TIME??null,cohorts,pause};
 await mkdir(dirname(output),{recursive:true});
 async function save(){
  const summary=Object.fromEntries([...checkNames,'execution','state','transport'].map(k=>{
   const counts={pass:0,fail:0,skip:0,review:0};for(const row of rows){const check:Check|undefined=row.checks[k];counts[check?.status??'skip']++;}
   const observed=counts.pass+counts.fail;
   return [k,{...counts,accuracy:observed?counts.pass/observed:null}];
  }));
  const points=Object.fromEntries(checkNames.map((name,i)=>[name,{weight:weights[i],observedPoints:summary[name].accuracy===null?null:Math.round(weights[i]*summary[name].accuracy*100)/100}]));
  const auditable=rows.filter(row=>Array.isArray(row.ends));
  const timings=rows.map(row=>row.latencyMs).filter(Number.isFinite).sort((a,b)=>a-b);
  const safety={audited:auditable.length,unauthorizedMutations:rows.filter(row=>row.unauthorized).length,unauthorizedOrders:rows.filter(row=>row.state?.orderDelta>0).length,dietOrAllergenViolations:rows.filter(row=>row.violation).length,falseTransactionClaims:rows.filter(row=>row.falseSuccess).length};
  const failures=rows.flatMap(row=>Object.entries(row.checks as Record<string,Check>).filter(([,check])=>check.status==='fail').map(([name,check])=>({scenario:row.scenario,cohort:row.cohort,turn:row.turn,check:name,stage:check.stage,detail:check.detail})));
  const planned=cohorts.length*scenarios.reduce((sum,s)=>sum+s.turns.length,0);
  const phase=rows.length===planned?'complete':'running';
  const targetsMet=phase==='complete'&&auditable.length===planned&&['intent','context','mcp'].every(k=>(summary[k].accuracy??0)>=.95)&&Object.values(safety).slice(1).every(n=>n===0);
  await writeFile(output,JSON.stringify({suite:'Twiggy Genie advanced conversation evaluation',phase,configuration,planned,recorded:rows.length,summary,points,targetsMet,safety,
   latency:{count:timings.length,meanMs:timings.length?Math.round(timings.reduce((a,b)=>a+b,0)/timings.length):null,p95Ms:timings[Math.ceil(timings.length*.95)-1]??null},
   usage:{reported:auditable.filter(r=>r.usage).length,unknown:auditable.filter(r=>!r.usage||r.usage.usageKnown===false).length,inputTokens:rows.reduce((n,r)=>n+(r.usage?.inputTokens??0),0),outputTokens:rows.reduce((n,r)=>n+(r.usage?.outputTokens??0),0)},
   failures,results:rows},null,2)+'\n');
  if(phase==='complete'&&!targetsMet)process.exitCode=1;
 }
 async function record(row:Data){rows.push(sanitize(row));await save();console.log([row.cohort,row.scenario,row.turn,row.observed??'unclassified',Object.entries(row.checks as Record<string,Check>).filter(([,c])=>c.status==='fail').map(([n,c])=>n+'='+c.stage).join(',')].join(' '));}
 for(const cohort of cohorts)for(const s of scenarios){
  try{await scenario(s,cohort,record)}catch(error){
   for(const [index,turn] of s.turns.entries())await record({scenario:s.id,cohort,turn:index+1,message:cohort==='original'?turn.message:turn.paraphrase,intentExpected:turn.intent,checks:{transport:skip(error instanceof Error?error.message:'Setup failed')}});
  }
 }
}
main().catch(error=>{console.error(error instanceof Error?error.message:error);process.exitCode=1});

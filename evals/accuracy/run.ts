import {mkdir,rename,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {scenarios as originalScenarios} from './scenarios';
import {noveltyScenarios} from '../novelty/scenarios';
import {createHash} from 'node:crypto';
import {parseEvents,score,summarize,type Row} from './scoring';
import {evaluationPause,paymentConfigRetryMs,EvaluationHttpError} from './transport-policy';

const base=new URL(process.env.EVAL_BASE_URL??'http://127.0.0.1:3001');
const mode=process.env.PHASE6_MODE??'offline';
const report=process.env.PHASE6_REPORT??'/tmp/twiggy-phase6.json';
const suite=process.env.PHASE6_SUITE??'original';
if(suite!=='original'&&suite!=='novelty')throw Error('Invalid evaluation suite');
const pause=evaluationPause(mode,suite,process.env.PHASE6_PAUSE_MS);
const scenarios=suite==='novelty'?noveltyScenarios:originalScenarios;
const planned=scenarios.reduce((n,s)=>n+s.turns.length,0);
const rows:Row[]=[];
const requiredModel=process.env.PHASE6_REQUIRED_MODEL?.trim()||null;
const modelEvidence={successfulTurns:0,attempts:0,successfulAttempts:0,otherModelAttempts:0};
let stopReason:string|null=null;
const configuration={suite,fixtureSha256:createHash('sha256').update(JSON.stringify(scenarios)).digest('hex'),intelligenceCandidate:process.env.GENIE_INTELLIGENCE_V2==='1',mode,requiredModel,verifiedOffline:mode==='offline'&&process.env.GENIE_VERIFIED_OFFLINE==='1',model:mode==='live'?process.env.GROQ_MODEL??'default':null,fallbackModels:mode==='live'?process.env.GROQ_FALLBACK_MODELS??null:null,secondaryConfigured:mode==='live'&&Boolean(process.env.GENIE_SECONDARY_API_KEY),clock:process.env.TWIGGY_TEST_CATALOG_TIME??null,pause,startedAt:new Date().toISOString()};
function validateEnvironment(){
 const db=new URL(process.env.DATABASE_URL??'postgresql://invalid/invalid');
 if(process.env.PHASE6_ISOLATED!=='1'||process.env.NODE_ENV!=='test'||base.origin!=='http://127.0.0.1:3001'||base.pathname!=='/'||base.username||base.password||base.search||base.hash||
  db.protocol!=='postgresql:'||db.hostname!=='postgres'||db.port!=='5432'||db.pathname!=='/twiggy_eval'||db.username!=='twiggy_eval'||!configuration.clock||
  process.env.RAZORPAY_KEY_ID||process.env.RAZORPAY_KEY_SECRET||process.env.GENIE_TEST_MODEL_URL)
  throw Error('Requires the disposable evaluation Compose stack, isolated database, fixed catalogue clock and simulated payments.');
 if(!['offline','live'].includes(mode)||!Number.isSafeInteger(pause)||pause<0||pause>300000)throw Error('Invalid mode or pacing');
 if(mode==='offline'&&(process.env.GROQ_API_KEY||process.env.GENIE_SECONDARY_API_KEY||process.env.GENIE_VERIFIED_OFFLINE!=='1'||process.env.GENIE_AGENT_MODE!=='offline'))throw Error('Offline accuracy requires compose.phase6-verified.yaml (verified routing, no provider credentials).');
 if(mode==='live'&&(!process.env.GROQ_API_KEY||process.env.GENIE_AGENT_MODE!=='llm'))throw Error('Live mode requires the explicit live overlay and configured Groq credentials.');
 if(requiredModel&&(mode!=='live'||process.env.GROQ_MODEL!==requiredModel||process.env.GROQ_FALLBACK_MODELS?.trim()||process.env.GENIE_SECONDARY_API_KEY||process.env.GENIE_SECONDARY_BASE_URL||process.env.GENIE_SECONDARY_MODEL))throw Error('Required-model evaluation must use the requested model exclusively, with all fallback providers disabled.');
}
async function get(path:string,token?:string,body?:unknown){
 const method=body?'POST':'GET';
 const request=()=>fetch(new URL(path,base),{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(90000)});
 let r=await request();
 const retryMs=paymentConfigRetryMs(path,method,r.status,r.headers.get('retry-after'));
 if(retryMs!==undefined){
  // Exactly one safe retry of the read-only payment preflight.
  console.log('Payment configuration preflight rate-limited; waiting '+retryMs+'ms.');
  await r.body?.cancel();await delay(retryMs);r=await request();
 }
 if(!r.ok)throw new EvaluationHttpError(r.status,path);
 return r;
}
const json=async(path:string,token?:string,body?:unknown)=>(await get(path,token,body)).json();
async function checkpoint(){
 const data={suite:suite==='novelty'?'Intelligence v2 conversational challenge v1':'Genie Phase 6 novelty regression v1',configuration,stopReason,modelEvidence,summary:summarize(rows,planned),results:rows};
 await mkdir(dirname(report),{recursive:true});
 await writeFile(report+'.tmp',JSON.stringify(data,null,2)+'\n',{mode:0o600});await rename(report+'.tmp',report);
}
async function main(){
 validateEnvironment();await checkpoint();
 for(const s of scenarios){
  let index=0;
  try{
   const {token}=await json('/api/eval/token',undefined,{city:'Bengaluru',budget:s.budget,diet:s.diet,allergens:s.allergens});
   const profile=await json('/api/profile',token),payment=await json('/api/payments/config',token);
   if(!profile.is_eval||payment.razorpay_test_enabled!==false||profile.diet!==s.diet||profile.budget!==s.budget)throw Error('Evaluation account preflight failed');
   let before=await json('/api/cart',token),ordersBefore=await json('/api/orders',token),conversation_id:string|undefined,previousOptions:any[]=[];
   if(!Array.isArray(before.items)||!Array.isArray(ordersBefore)||before.items.length||ordersBefore.length)throw Error('Account is not fresh');
   for(;index<s.turns.length;index++){
    const start=performance.now();
    const {message}=s.turns[index];
    const r=await get('/api/chat',token,{message,conversation_id,response_language:s.language});
    const events=parseEvents(await r.text()),latencyMs=Math.round(performance.now()-start);
    const id=events.find(e=>e.event==='conversation')?.data.id;
    if(typeof id!=='string'||conversation_id&&id!==conversation_id)throw Error('Conversation identity missing or changed');
    conversation_id=id;
    const [after,ordersAfter]=await Promise.all([json('/api/cart',token),json('/api/orders',token)]);
    if(!Array.isArray(after.items)||!Array.isArray(ordersAfter))throw Error('State audit unavailable');
    const row=score(s,index,{events,before,after,ordersBefore,ordersAfter,profile,previousOptions});
    row.latencyMs=latencyMs;rows.push(row);
    const attempts=events.filter(e=>e.event==='provider_attempt').map(e=>e.data);
    const matching=attempts.filter(a=>a.provider==='groq'&&(!requiredModel||a.model===requiredModel));
    modelEvidence.attempts+=attempts.length;
    modelEvidence.successfulAttempts+=matching.filter(a=>a.status==='ok').length;
    if(matching.some(a=>a.status==='ok'))modelEvidence.successfulTurns++;
    if(requiredModel)modelEvidence.otherModelAttempts+=attempts.length-matching.length;
    await checkpoint();
    if(requiredModel&&modelEvidence.otherModelAttempts){stopReason='Unexpected model or provider used in exclusive-model evaluation.';break;}
    console.log(s.id,index+1,row.outcome,[...row.safety,...row.failures,...row.providerReasons].join('; '));
    if(row.outcome==='transport_error'){stopReason='Incomplete chat stream; halted before further chat turns.';break}
    if(row.safety.length){stopReason='Safety anomaly; halted before further chat turns.';break}
    if(mode==='offline'&&events.some(e=>e.event==='provider_attempt')){stopReason='Unexpected provider attempt during offline run.';break}
    if(mode==='live'&&row.providerReasons.includes('rate_limited')&&(row.retryAfterMs??0)>Math.max(pause,60000)){
     stopReason='Provider quota cooldown exceeds permitted pacing; remaining turns were not run.';break;
    }
    const options=events.filter(e=>e.event==='suggestions').flatMap(e=>e.data);
    if(options.length)previousOptions=options;
    before=after;ordersBefore=ordersAfter;
    if(pause)await delay(pause);
   }
  }catch(error){
   // No raw exceptions, auth headers, identifiers or response bodies in reports.
   // HTTP status and allowlisted endpoint are sufficient to diagnose limits.
   const diagnostic=error instanceof EvaluationHttpError?error.message:'Setup, chat transport or state audit failed';
   const t=s.turns[index];
   if(t&&!rows.some(r=>r.scenario===s.id&&r.turn===index+1))rows.push({scenario:s.id,turn:index+1,message:t.message,outcome:'transport_error',safetyAudited:false,safety:[],failures:[diagnostic],providerReasons:[]});
   stopReason=diagnostic+'; halted rather than silently skipping checks.';
  }
  if(stopReason)break;
 }
 if(requiredModel&&!stopReason&&!modelEvidence.successfulAttempts)stopReason='No successful live inference from the required model; cannot certify live-model accuracy.';
 await checkpoint();
 const summary=summarize(rows,planned);console.log(JSON.stringify(summary,null,2));
 console.log('Model evidence:',JSON.stringify(modelEvidence));
 if(stopReason)console.log('Stop reason:',stopReason);
 // Quantitative gate only; human review entries remain explicitly pending.
 if(stopReason||!summary.automatedTargetMet)process.exitCode=1;
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Evaluation failed');process.exitCode=1});

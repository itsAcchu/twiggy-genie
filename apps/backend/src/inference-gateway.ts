import {QuotaBudget,type Reservation} from './provider-quota';
// One process-local admission controller, one inference budget per chat turn.
// No tool calls, prompts, raw errors or user identifiers are retained here.
export type Stage='planner'|'narrator';
export type Failure='rate_limited'|'authentication'|'provider_request_invalid'|'model_unavailable'|'provider_unavailable'|'schema_invalid'|'timeout'|'cancelled'|'transport_or_unknown'|'deadline_exceeded'|'attempt_budget_exhausted';
export type Usage={inputTokens:number;outputTokens:number;totalTokens:number};
export type Provider='groq'|'secondary';
export type Attempt={provider?:Provider;estimatedCostUSD?:number|null;stage:Stage;model:string;attempt:number;status:'ok'|'error';reason?:Failure;elapsedMs:number;retryAfterMs?:number;usage:Usage|null};
export type UsageLike={inputTokens?:number;outputTokens?:number;totalTokens?:number};
export const usageOf=(r:UsageLike):Usage=>({inputTokens:r.inputTokens??0,outputTokens:r.outputTokens??0,totalTokens:r.totalTokens??((r.inputTokens??0)+(r.outputTokens??0))});
function knownUsage(value:unknown):Usage|null{
 const u=value as UsageLike|undefined;
 return u&&Number.isSafeInteger(u.inputTokens)&&Number.isSafeInteger(u.outputTokens)&&u.inputTokens!>=0&&u.outputTokens!>=0?usageOf(u):null;
}
export class InferenceError extends Error{
 constructor(readonly reason:Failure,readonly retryAfterMs?:number){super(reason);this.name='InferenceError';}
}
function chain(error:unknown):Record<string,unknown>[]{
 const result:Record<string,unknown>[]=[],seen=new Set<unknown>();
 const visit=(e:unknown,depth:number)=>{
  if(!e||typeof e!=='object'||depth>5||seen.has(e)||result.length>=16)return;
  seen.add(e);const r=e as Record<string,unknown>;result.push(r);
  visit(r.cause,depth+1);visit(r.lastError,depth+1);
  if(Array.isArray(r.errors))for(const child of r.errors.slice(0,4))visit(child,depth+1);
 };
 visit(error,0);return result;
}
function explicitModelError(errors:Record<string,unknown>[]){
 const codes=new Set(['model_not_found','model_decommissioned','model_unavailable','model_not_supported']);
 return errors.some(e=>{
  if(codes.has(String(e.code)))return true;
  let body=e.responseBody;
  if(typeof body==='string'&&body.length<=16000){try{body=JSON.parse(body)}catch{return false}}
  if(!body||typeof body!=='object')return false;
  const code=(body as {error?:{code?:unknown};code?:unknown}).error?.code??(body as {code?:unknown}).code;
  return typeof code==='string'&&codes.has(code);
 });
}
export function providerFailure(error:unknown):Failure{
 if(error instanceof InferenceError)return error.reason;
 const errors=chain(error);
 const codes=errors.map(e=>e.statusCode??e.status).filter((x):x is number=>typeof x==='number');
 if(codes.includes(401)||codes.includes(403))return 'authentication';
 if(codes.includes(429))return 'rate_limited';
 if(codes.includes(404)||(codes.includes(400)||codes.includes(422))&&explicitModelError(errors))return 'model_unavailable';
 if(codes.includes(400)||codes.includes(422))return 'provider_request_invalid';
 if(codes.some(c=>c>=500&&c<=599))return 'provider_unavailable';
 if(codes.includes(408))return 'timeout';
 const names=errors.map(e=>String(e.name??'')).join(' ');
 if(/Timeout/i.test(names)||errors.some(e=>e.code==='ETIMEDOUT'))return 'timeout';
 if(/Abort/i.test(names))return 'cancelled';
 if(/ZodError|NoObjectGenerated|TypeValidation|JSONParse/i.test(names))return 'schema_invalid';
 if(errors.some(e=>['ECONNRESET','ECONNREFUSED','EAI_AGAIN','UND_ERR_SOCKET'].includes(String(e.code))))return 'provider_unavailable';
 return 'transport_or_unknown';
}
export function retryAfter(error:unknown,now=Date.now()):number|undefined{
 for(const e of chain(error)){
  const headers=(e.responseHeaders??e.headers) as Headers|Record<string,unknown>|undefined;
  const h=headers instanceof Headers?headers.get('retry-after'):headers&&Object.entries(headers).find(([k])=>k.toLowerCase()==='retry-after')?.[1];
  if(typeof h!=='string'||!h.trim())continue;
  const seconds=Number(h),ms=Number.isFinite(seconds)?seconds*1000:Date.parse(h)-now;
  if(Number.isFinite(ms)&&ms>=0)return Math.ceil(ms);
 }
 return undefined;
}
const bounded=(v:string|undefined,def:number,min:number,max:number)=>{
 const n=Number(v);return v!==undefined&&Number.isSafeInteger(n)&&n>=min&&n<=max?n:def;
};
export function secondaryConfig(){
 const key=process.env.GENIE_SECONDARY_API_KEY,baseURL=process.env.GENIE_SECONDARY_BASE_URL;
 if(!key?.trim()||!baseURL||!process.env.GENIE_SECONDARY_MODEL||!/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,119}$/.test(process.env.GENIE_SECONDARY_MODEL.trim()))return undefined;
 try{
  const url=new URL(baseURL);
  if(url.username||url.password||url.search||url.hash||!(url.protocol==='https:'||process.env.NODE_ENV==='test'&&url.protocol==='http:'&&url.hostname==='127.0.0.1'))return undefined;
  return {key,baseURL:url.href.replace(/\/$/,'')};
 }catch{return undefined}
}
export function configuredModels(){
 const primary=process.env.GROQ_MODEL??'openai/gpt-oss-120b';
 const fallback=process.env.GROQ_FALLBACK_MODELS??'openai/gpt-oss-20b,qwen/qwen3.8-27b';
 const groq=process.env.GROQ_API_KEY?.trim()?[...new Set([primary,...fallback.split(',')].map(s=>s.trim()).filter(model=>!model.startsWith('secondary:')&&validModel(model)))].slice(0,4):[];
 const secondary=secondaryConfig()?['secondary:'+process.env.GENIE_SECONDARY_MODEL!.trim()]:[];
 return [...groq,...secondary];
}
export const providerOf=(model:string):Provider=>model.startsWith('secondary:')?'secondary':'groq';
export const actualModel=(model:string)=>providerOf(model)==='secondary'?model.slice(10):model;
const validModel=(s:string)=>/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,119}$/.test(actualModel(s));
export function estimatedCost(provider:Provider,usage:Usage|null):number|null{
 const prefix=provider==='groq'?'GENIE_GROQ':'GENIE_SECONDARY';
 const input=process.env[prefix+'_INPUT_USD_PER_MILLION'],output=process.env[prefix+'_OUTPUT_USD_PER_MILLION'];
 if(!usage||!input?.trim()||!output?.trim())return null;
 const a=Number(input),b=Number(output);
 return Number.isFinite(a)&&a>=0&&Number.isFinite(b)&&b>=0?(a*usage.inputTokens+b*usage.outputTokens)/1e6:null;
}
// Consecutive provider-level failures open the breaker. Only one half-open
// probe is permitted. Authentication/request/schema errors are not outages.
export class CircuitBreaker{
 private failures=0;private until=0;private probing=false;
 constructor(private threshold=3,private cooldownMs=30000,private now=Date.now){}
 blocked(){return this.now()<this.until||this.probing}
 enter(){
  if(this.blocked())return false;
  if(this.until){this.probing=true}
  return true;
 }
 finish(result:Failure|'ok',hint?:number){
  if(result==='ok'){this.failures=0;this.until=0;this.probing=false;return}
  if(['provider_unavailable','rate_limited','timeout','transport_or_unknown'].includes(result)){
   if(++this.failures>=this.threshold||this.probing)this.until=this.now()+Math.max(this.cooldownMs,hint??0);
  }
  this.probing=false;
 }
}
function delay(ms:number,signal:AbortSignal):Promise<void>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(signal.reason);return}
  const aborted=()=>{clearTimeout(timer);reject(signal.reason)};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',aborted);resolve()},ms);
  signal.addEventListener('abort',aborted,{once:true});
 });
}
export class Admission {
 private active=0;
 private nextAllowed=0;
 private cooldown=0;
 private cooldownReason:'rate_limited'|'provider_unavailable'|'authentication'='provider_unavailable';
 private readonly quota=new QuotaBudget();
 private readonly reservations=new Map<symbol,number>();
 private readonly unavailableModels=new Map<string,number>();
 observeQuota(value:unknown){
  const response=(value as {response?:{headers?:unknown}}|null)?.response?.headers;
  const direct=chain(value).map(e=>e.responseHeaders??e.headers).find(h=>h&&typeof h==='object');
  const headers=response??direct;if(!headers||typeof headers!=='object')return;
  const inFlight:Reservation={requests:this.reservations.size,tokens:[...this.reservations.values()].reduce((sum,n)=>sum+n,0)};
  this.quota.observe(headers as Headers|Record<string,unknown>,inFlight);
 }
 unavailableModel(model:string){const until=this.unavailableModels.get(model)??0;if(until<=Date.now()){this.unavailableModels.delete(model);return 0}return until-Date.now()}
 deferModel(model:string){if(this.unavailableModels.size>=32)this.unavailableModels.delete(this.unavailableModels.keys().next().value!);this.unavailableModels.set(model,Date.now()+300000)}
 constructor(private readonly concurrency=4,private readonly spacingMs=50){}
 defer(ms:number,reason:'rate_limited'|'provider_unavailable'|'authentication'='provider_unavailable'){
  const until=Date.now()+ms;
  if(until>=this.cooldown){this.cooldown=until;this.cooldownReason=reason}
 }
 blockedFor(estimate=0){return Math.max(0,this.cooldown-Date.now(),this.quota.wait(estimate))}
 private reason(estimate=0){return this.quota.wait(estimate)>Math.max(0,this.cooldown-Date.now())?'rate_limited':this.cooldownReason}
 // A provider-wide cooldown that outlives the turn is not a queue timeout.
 // Check again inside the queue: another in-flight request can receive a 429.
 unavailableBefore(deadline:number,preferIndependent=false,estimate=0){
  const wait=this.blockedFor(estimate),reason=this.reason(estimate);
  return wait>0&&(reason==='authentication'||wait>=deadline-Date.now()||preferIndependent&&wait>250)?reason:undefined;
 }
 async acquire(signal:AbortSignal,deadline=Infinity,preferIndependent=false,estimate=0,model?:string):Promise<()=>void>{
  while(true){
   signal.throwIfAborted();
   if(model&&this.unavailableModel(model))throw new InferenceError('model_unavailable',this.unavailableModel(model));
   const reason=this.unavailableBefore(deadline,preferIndependent,estimate);
   if(reason)throw new InferenceError(reason,this.blockedFor(estimate));
   const now=Date.now(),wait=Math.max(this.blockedFor(estimate),this.nextAllowed-now);
   if(this.active<this.concurrency&&wait<=0){
    this.active++;this.nextAllowed=now+this.spacingMs;this.quota.reserve(estimate);
    const reservation=Symbol();this.reservations.set(reservation,Math.max(0,estimate));
    let released=false;return ()=>{if(!released){released=true;this.active--;this.reservations.delete(reservation)}};
   }
   await delay(Math.max(1,Math.min(50,wait>0?wait:20)),signal);
  }
 }
}
const admission=new Admission(bounded(process.env.GENIE_LLM_CONCURRENCY,4,1,32),bounded(process.env.GENIE_LLM_SPACING_MS,50,0,5000));
const secondaryAdmission=new Admission(bounded(process.env.GENIE_LLM_CONCURRENCY,4,1,32),bounded(process.env.GENIE_LLM_SPACING_MS,50,0,5000));
const breakers:Record<Provider,CircuitBreaker>={groq:new CircuitBreaker(),secondary:new CircuitBreaker()};
type ScopeOptions={breakers?:Record<Provider,CircuitBreaker>;models?:string[];deadlineMs?:number;attemptMs?:number;maxAttempts?:number;signal?:AbortSignal;admission?:Admission;secondaryAdmission?:Admission;onAttempt?:(a:Attempt)=>void};
type RequestContext={model:string;signal:AbortSignal;repair:boolean};
export class InferenceScope {
 private readonly deadline:number;
 private readonly models:string[];
 private readonly attemptMs:number;
 private readonly maxAttempts:number;
 private readonly limiter?:Admission;
 private readonly secondaryLimiter:Admission;
 private readonly breakers:Record<Provider,CircuitBreaker>;
 private count=0;
 private successfulModel?:string;
 private readonly signal?:AbortSignal;
 private readonly onAttempt?:ScopeOptions['onAttempt'];
 constructor(options:ScopeOptions={}){
  this.deadline=Date.now()+(options.deadlineMs??bounded(process.env.GENIE_LLM_DEADLINE_MS,18000,1000,60000));
  this.attemptMs=options.attemptMs??bounded(process.env.GENIE_LLM_ATTEMPT_MS,7000,100,30000);
  this.maxAttempts=options.maxAttempts??bounded(process.env.GENIE_LLM_MAX_ATTEMPTS,5,1,12);
  this.models=options.models??configuredModels();
  this.limiter=options.admission;this.secondaryLimiter=options.secondaryAdmission??(options.admission?new Admission(4,0):secondaryAdmission);this.breakers=options.breakers??(options.admission?{groq:new CircuitBreaker(),secondary:new CircuitBreaker()}:breakers);this.signal=options.signal;this.onAttempt=options.onAttempt;
 }
 private guard(){
  if(this.signal?.aborted)throw new InferenceError('cancelled');
  if(Date.now()>=this.deadline)throw new InferenceError('deadline_exceeded');
  if(this.count>=this.maxAttempts)throw new InferenceError('attempt_budget_exhausted');
 }
 private report(a:Attempt){try{const provider=providerOf(a.model);this.onAttempt?.({...a,provider,estimatedCostUSD:estimatedCost(provider,a.usage)})}catch{/* telemetry never changes inference semantics */}}
 async run<T extends {usage:UsageLike}>(stage:Stage,request:(c:RequestContext)=>Promise<T>,validate?:(r:T)=>void,estimatedTokens=0):Promise<T>{
  const models=[...new Set([...(this.successfulModel?[this.successfulModel]:[]),...this.models])];
  if(!models.length||models.some(m=>!validModel(m)))throw new InferenceError('provider_request_invalid');
  let last:Failure='model_unavailable',lastWait:number|undefined,repair=false,transientRetry=false;
  const estimate=Number.isSafeInteger(estimatedTokens)&&estimatedTokens>=0?estimatedTokens:0;
  for(let index=0;index<models.length;index++){
   const model=models[index],provider=providerOf(model),limiter=provider==='groq'?(this.limiter??admission):this.secondaryLimiter,breaker=this.breakers[provider];
   const independent=models.slice(index+1).some(m=>providerOf(m)!==provider);
   for(;;){
    this.guard();
    const modelCooldown=limiter.unavailableModel(model);
    if(modelCooldown){last='model_unavailable';lastWait=modelCooldown;break}
    const cooling=limiter.unavailableBefore(this.deadline,independent,estimate);
    if(cooling){last=cooling;lastWait=limiter.blockedFor(estimate);break}
    if(breaker.blocked()){last='provider_unavailable';lastWait=undefined;break}
    const remaining=this.deadline-Date.now();
    const deadlineSignal=AbortSignal.timeout(Math.max(1,remaining));
    const queueSignal=this.signal?AbortSignal.any([deadlineSignal,this.signal]):deadlineSignal;
    let release:()=>void;
    try{release=await limiter.acquire(queueSignal,this.deadline,independent,estimate,model)}catch(error){
     if(this.signal?.aborted)throw new InferenceError('cancelled');
     if(error instanceof InferenceError){last=error.reason;lastWait=error.retryAfterMs;break}
     throw new InferenceError('deadline_exceeded');
    }
    try{this.guard()}catch(e){release();throw e}
    if(!breaker.enter()){release();last='provider_unavailable';lastWait=undefined;break}
    const started=Date.now(),attempt=++this.count;
    const timeout=AbortSignal.timeout(Math.max(1,Math.min(this.attemptMs,this.deadline-started)));
    const signal=AbortSignal.any([queueSignal,timeout]);
    let rawUsage:Usage|null=null,settled=false,abortListener:()=>void=()=>{};
    // Retain the admission slot until the underlying adapter settles, even
    // when it ignores cancellation. The caller still receives a bounded error.
    const pending=Promise.resolve().then(()=>{signal.throwIfAborted();return request({model,signal,repair})}).finally(()=>{settled=true;release()});
    const interrupted=new Promise<never>((_,reject)=>{
     abortListener=()=>reject(new InferenceError(this.signal?.aborted?'cancelled':deadlineSignal.aborted?'deadline_exceeded':'timeout'));
     if(signal.aborted)abortListener();else signal.addEventListener('abort',abortListener,{once:true});
    });
    try{
     const value=await Promise.race([pending,interrupted]);
     rawUsage=knownUsage(value.usage);if(provider==='groq')limiter.observeQuota(value);validate?.(value);
     breaker.finish('ok');this.successfulModel=model;
     this.report({stage,model,attempt,status:'ok',elapsedMs:Date.now()-started,usage:rawUsage});
     return value;
    }catch(error){
     last=this.signal?.aborted?'cancelled':deadlineSignal.aborted?'deadline_exceeded':timeout.aborted?'timeout':providerFailure(error);
     const hint=last==='rate_limited'||last==='provider_unavailable'?retryAfter(error):undefined;
     lastWait=hint;
     if(provider==='groq')limiter.observeQuota(error);
     if(last==='authentication'){limiter.defer(60000,'authentication');lastWait=60000}
     if(last==='model_unavailable'){limiter.deferModel(model);lastWait=limiter.unavailableModel(model)}
     if(last==='rate_limited'||last==='provider_unavailable')limiter.defer(hint??(150+Math.floor(Math.random()*151)),last);
     breaker.finish(last,hint);
     this.report({stage,model,attempt,status:'error',reason:last,elapsedMs:Date.now()-started,...(hint!==undefined?{retryAfterMs:hint}:{}),usage:rawUsage??knownUsage((error as {usage?:unknown}|null)?.usage)});
     // Give an abort-aware adapter a brief, deadline-bounded chance to
     // settle before deciding whether a timeout can use another model.
     if(last==='timeout'&&!settled&&!queueSignal.aborted){
      await Promise.race([pending.then(()=>{},()=>{}),delay(75,queueSignal).catch(()=>{})]);
     }
     // Do not issue another inference while an uncooperative timed-out
     // adapter still occupies its slot. Never retry auth/config/unknown.
     if(!settled||last==='cancelled'||last==='deadline_exceeded')throw new InferenceError(last,lastWait);
     if(independent&&['rate_limited','provider_unavailable','authentication','transport_or_unknown','timeout'].includes(last)){
      while(index+1<models.length&&providerOf(models[index+1])===provider)index++;
      break;
     }
     if(last==='schema_invalid'&&!repair){repair=true;continue}
     if(index===models.length-1&&!transientRetry&&['rate_limited','provider_unavailable'].includes(last)){transientRetry=true;continue}
     if(!['rate_limited','provider_unavailable','timeout','model_unavailable','schema_invalid'].includes(last))throw new InferenceError(last,lastWait);
     break;
    }finally{signal.removeEventListener('abort',abortListener)}
   }
  }
  throw new InferenceError(last,lastWait);
 }
}

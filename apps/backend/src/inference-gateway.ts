// One process-local admission controller, one inference budget per chat turn.
// No tool calls, prompts, raw errors or user identifiers are retained here.
export type Stage='planner'|'narrator';
export type Failure='rate_limited'|'authentication'|'provider_request_invalid'|'model_unavailable'|'provider_unavailable'|'schema_invalid'|'timeout'|'cancelled'|'transport_or_unknown'|'deadline_exceeded'|'attempt_budget_exhausted';
export type Usage={inputTokens:number;outputTokens:number;totalTokens:number};
export type Attempt={stage:Stage;model:string;attempt:number;status:'ok'|'error';reason?:Failure;elapsedMs:number;retryAfterMs?:number;usage:Usage|null};
export type UsageLike={inputTokens?:number;outputTokens?:number;totalTokens?:number};
export const usageOf=(r:UsageLike):Usage=>({inputTokens:r.inputTokens??0,outputTokens:r.outputTokens??0,totalTokens:r.totalTokens??((r.inputTokens??0)+(r.outputTokens??0))});
function knownUsage(value:unknown):Usage|null{
 const u=value as UsageLike|undefined;
 return u&&Number.isSafeInteger(u.inputTokens)&&Number.isSafeInteger(u.outputTokens)&&u.inputTokens!>=0&&u.outputTokens!>=0?usageOf(u):null;
}
export class InferenceError extends Error{
 constructor(readonly reason:Failure){super(reason);this.name='InferenceError';}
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
export function providerFailure(error:unknown):Failure{
 if(error instanceof InferenceError)return error.reason;
 const errors=chain(error);
 const codes=errors.map(e=>e.statusCode??e.status).filter((x):x is number=>typeof x==='number');
 if(codes.includes(401)||codes.includes(403))return 'authentication';
 if(codes.includes(429))return 'rate_limited';
 if(codes.includes(404))return 'model_unavailable';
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
export function configuredModels(){
 const primary=process.env.GROQ_MODEL??'openai/gpt-oss-120b';
 const fallback=process.env.GROQ_FALLBACK_MODELS??'openai/gpt-oss-20b,qwen/qwen3.8-27b';
 return [...new Set([primary,...fallback.split(',')].map(s=>s.trim()).filter(Boolean))].slice(0,4);
}
const validModel=(s:string)=>/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,119}$/.test(s);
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
 constructor(private readonly concurrency=4,private readonly spacingMs=50){}
 defer(ms:number){this.cooldown=Math.max(this.cooldown,Date.now()+ms)}
 async acquire(signal:AbortSignal):Promise<()=>void>{
  while(true){
   signal.throwIfAborted();
   const now=Date.now(),wait=Math.max(this.cooldown,this.nextAllowed)-now;
   if(this.active<this.concurrency&&wait<=0){
    this.active++;this.nextAllowed=now+this.spacingMs;
    let released=false;return ()=>{if(!released){released=true;this.active--}};
   }
   await delay(Math.max(1,Math.min(50,wait>0?wait:20)),signal);
  }
 }
}
const admission=new Admission(bounded(process.env.GENIE_LLM_CONCURRENCY,4,1,32),bounded(process.env.GENIE_LLM_SPACING_MS,50,0,5000));
type ScopeOptions={models?:string[];deadlineMs?:number;attemptMs?:number;maxAttempts?:number;signal?:AbortSignal;admission?:Admission;onAttempt?:(a:Attempt)=>void};
type RequestContext={model:string;signal:AbortSignal;repair:boolean};
export class InferenceScope {
 private readonly deadline:number;
 private readonly models:string[];
 private readonly attemptMs:number;
 private readonly maxAttempts:number;
 private readonly limiter:Admission;
 private count=0;
 private successfulModel?:string;
 private readonly signal?:AbortSignal;
 private readonly onAttempt?:ScopeOptions['onAttempt'];
 constructor(options:ScopeOptions={}){
  this.deadline=Date.now()+(options.deadlineMs??bounded(process.env.GENIE_LLM_DEADLINE_MS,18000,1000,60000));
  this.attemptMs=options.attemptMs??bounded(process.env.GENIE_LLM_ATTEMPT_MS,7000,100,30000);
  this.maxAttempts=options.maxAttempts??bounded(process.env.GENIE_LLM_MAX_ATTEMPTS,5,1,12);
  this.models=options.models??configuredModels();
  this.limiter=options.admission??admission;this.signal=options.signal;this.onAttempt=options.onAttempt;
 }
 private guard(){
  if(this.signal?.aborted)throw new InferenceError('cancelled');
  if(Date.now()>=this.deadline)throw new InferenceError('deadline_exceeded');
  if(this.count>=this.maxAttempts)throw new InferenceError('attempt_budget_exhausted');
 }
 private report(a:Attempt){try{this.onAttempt?.(a)}catch{/* telemetry never changes inference semantics */}}
 async run<T extends {usage:UsageLike}>(stage:Stage,request:(c:RequestContext)=>Promise<T>,validate?:(r:T)=>void):Promise<T>{
  const models=[...new Set([...(this.successfulModel?[this.successfulModel]:[]),...this.models])];
  if(!models.length||models.some(m=>!validModel(m)))throw new InferenceError('provider_request_invalid');
  let last:Failure='model_unavailable',repair=false,transientRetry=false;
  for(let index=0;index<models.length;index++){
   const model=models[index];
   for(;;){
    this.guard();
    const remaining=this.deadline-Date.now();
    const deadlineSignal=AbortSignal.timeout(Math.max(1,remaining));
    const queueSignal=this.signal?AbortSignal.any([deadlineSignal,this.signal]):deadlineSignal;
    let release:()=>void;
    try{release=await this.limiter.acquire(queueSignal)}catch{throw new InferenceError(this.signal?.aborted?'cancelled':'deadline_exceeded')}
    try{this.guard()}catch(e){release();throw e}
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
     rawUsage=knownUsage(value.usage);validate?.(value);
     this.successfulModel=model;
     this.report({stage,model,attempt,status:'ok',elapsedMs:Date.now()-started,usage:rawUsage});
     return value;
    }catch(error){
     last=this.signal?.aborted?'cancelled':deadlineSignal.aborted?'deadline_exceeded':timeout.aborted?'timeout':providerFailure(error);
     const hint=last==='rate_limited'||last==='provider_unavailable'?retryAfter(error):undefined;
     if(last==='rate_limited'||last==='provider_unavailable')this.limiter.defer(hint??(150+Math.floor(Math.random()*151)));
     this.report({stage,model,attempt,status:'error',reason:last,elapsedMs:Date.now()-started,...(hint!==undefined?{retryAfterMs:hint}:{}),usage:rawUsage??knownUsage((error as {usage?:unknown}|null)?.usage)});
     // Give an abort-aware adapter a brief, deadline-bounded chance to
     // settle before deciding whether a timeout can use another model.
     if(last==='timeout'&&!settled&&!queueSignal.aborted){
      await Promise.race([pending.then(()=>{},()=>{}),delay(75,queueSignal).catch(()=>{})]);
     }
     // Do not issue another inference while an uncooperative timed-out
     // adapter still occupies its slot. Never retry auth/config/unknown.
     if(!settled||last==='cancelled'||last==='deadline_exceeded')throw new InferenceError(last);
     if(last==='schema_invalid'&&!repair){repair=true;continue}
     if(index===models.length-1&&!transientRetry&&['rate_limited','provider_unavailable'].includes(last)){transientRetry=true;continue}
     if(!['rate_limited','provider_unavailable','timeout','model_unavailable','schema_invalid'].includes(last))throw new InferenceError(last);
     break;
    }finally{signal.removeEventListener('abort',abortListener)}
   }
  }
  throw new InferenceError(last);
 }
}

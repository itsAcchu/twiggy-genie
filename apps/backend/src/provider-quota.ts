// Groq documents requests as RPD and tokens as TPM. Never interpret the
// request headers as a per-minute allowance or rotate keys to escape a limit.
// Only numeric quota metadata is retained; no raw headers or prompt content.
type HeadersLike=Headers|Record<string,unknown>|undefined;
type Window={remaining:number;limit:number;until:number};
export const quotaHeader=(headers:HeadersLike,name:string):string|undefined=>{
 if(!headers)return;
 const value=headers instanceof Headers?headers.get(name):Object.entries(headers).find(([k])=>k.toLowerCase()===name)?.[1];
 return typeof value==='string'?value:undefined;
};
export function resetDuration(value:string|undefined):number|undefined{
 if(!value||value.length>80)return;
 const units:Record<string,number>={d:86400000,h:3600000,m:60000,s:1000,ms:1};
 const normalized=value.trim().toLowerCase();
 const parts=[...normalized.matchAll(/(\d+(?:\.\d+)?)(ms|d|h|m|s)/g)];
 if(!parts.length||parts.map(p=>p[0]).join('')!==normalized||new Set(parts.map(p=>p[2])).size!==parts.length)return;
 const ms=Math.ceil(parts.reduce((n,p)=>n+Number(p[1])*units[p[2]],0));
 return Number.isSafeInteger(ms)&&ms>0&&ms<=7*86400000?ms:undefined;
}
const count=(s:string|undefined)=>s&&/^\d{1,12}$/.test(s)?Number(s):undefined;
function readWindow(headers:HeadersLike,kind:'requests'|'tokens',now:number):Window|undefined{
 const remaining=count(quotaHeader(headers,'x-ratelimit-remaining-'+kind));
 const limit=count(quotaHeader(headers,'x-ratelimit-limit-'+kind));
 const duration=resetDuration(quotaHeader(headers,'x-ratelimit-reset-'+kind));
 if(remaining===undefined||limit===undefined||limit<1||remaining>limit||duration===undefined)return;
 return {remaining,limit,until:now+duration};
}
export type Reservation={requests:number;tokens:number};
const empty={requests:0,tokens:0};
// A conservative process-local reservation, not authoritative provider
// accounting. Concurrent/out-of-order responses cannot restore local credit.
export class QuotaBudget{
 private windows:Partial<Record<'requests'|'tokens',Window>>={};
 constructor(private readonly clock=Date.now){}
 observe(headers:HeadersLike,inFlight:Reservation=empty){
  const now=this.clock();
  for(const kind of ['requests','tokens'] as const){
   const fresh=readWindow(headers,kind,now);if(!fresh)continue;
   const confirmedExhaustion=fresh.remaining===0;
   fresh.remaining=Math.max(0,fresh.remaining-inFlight[kind]);
   const old=this.windows[kind];
   if(old&&old.until>now){
    fresh.remaining=Math.min(old.remaining,fresh.remaining);
    fresh.limit=Math.min(old.limit,fresh.limit);
    // A provider-confirmed exhaustion can extend the wait; ordinary
    // successful responses do not perpetually move the reset boundary.
    fresh.until=confirmedExhaustion?Math.max(old.until,fresh.until):Math.min(old.until,fresh.until);
   }
   this.windows[kind]=fresh;
  }
 }
 private cost(kind:'requests'|'tokens',window:Window,estimate:number){
  return kind==='requests'?1:Math.min(window.limit,Math.max(1,estimate));
 }
 wait(estimate=0){
  const now=this.clock();let wait=0;
  for(const kind of ['requests','tokens'] as const){
   const w=this.windows[kind];if(w&&w.until>now&&w.remaining<this.cost(kind,w,estimate))wait=Math.max(wait,w.until-now);
  }
  return wait;
 }
 reserve(estimate=0){
  const now=this.clock();
  for(const kind of ['requests','tokens'] as const){
   const w=this.windows[kind];if(w&&w.until>now)w.remaining=Math.max(0,w.remaining-this.cost(kind,w,estimate));
  }
 }
}
// Rough admission estimate (UTF-8 bytes / 3, plus completion and framing).
// It is deliberately conservative, not a tokenizer or a usage/cost metric.
export function estimatedRequestTokens(system:string,prompt:string,maxOutput:number,schemaBytes=0){
 return Math.ceil((Buffer.byteLength(system)+Buffer.byteLength(prompt)+schemaBytes)/3)+maxOutput+64;
}

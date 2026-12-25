import {db} from './db';
import {activeTurn} from './turn-observations';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {guardKinds,type Bucket,type GuardKind,type Metrics,type MetricsWindow,type Report,type TurnObservation} from '../../../packages/guide/intelligence-dashboard';
const HOUR=3600000,DAY=24*HOUR,IST=5.5*HOUR;
const dayStart=(ms:number)=>Math.floor((ms+IST)/DAY)*DAY-IST;
export function windowStart(window:MetricsWindow,now:Date){
 const today=dayStart(now.getTime());return window==='recent'?undefined:new Date(today-(window==='today'?0:window==='7d'?6:29)*DAY);
}
const finite=(n:unknown):number|null=>typeof n==='number'&&Number.isFinite(n)&&n>=0?n:null;
export function summarizeReport(r:any):Report|null{
 const executed=finite(r?.executed),passed=finite(r?.passed);if(executed===null||passed===null||!Number.isInteger(executed)||!Number.isInteger(passed)||passed>executed)return null;
 return {suite:String(r.suite??'Local benchmark').slice(0,160),date:typeof r.date==='string'&&Number.isFinite(Date.parse(r.date))?r.date:null,executed,passed,violations:finite(r.constraint_violations),average_tool_calls:finite(r.average_tool_calls),average_latency_ms:finite(r.average_latency_ms),cost_usd:finite(r.estimated_cost_usd??r.llm_cost_usd),failures:Array.isArray(r.results)?r.results.filter((x:any)=>x?.pass===false).slice(0,100).map((x:any)=>({case:String(x.id??x.name??'Unknown').slice(0,100),reason:typeof x.reason==='string'?x.reason.slice(0,500):'No reason recorded',safe_recovery:x.safe_unavailable_recovery===true})):[]};
}
async function report(name:'official-agent'|'commerce'|'intelligence'){
 try{return summarizeReport(JSON.parse(await readFile(resolve('evals/results',name+'.json'),'utf8')))}catch{return null}
}
type Row={createdAt:Date;route:string;completed:boolean;toolCalls:number;toolFailures:number;durationMs:number;inputTokens:number|null;outputTokens:number|null;observations:unknown};
const round=(n:number)=>Math.round(n*100)/100;
function stats(rows:Row[]){
 const known=rows.filter(r=>r.inputTokens!==null&&r.outputTokens!==null),tokens=known.reduce((n,r)=>n+r.inputTokens!+r.outputTokens!,0),durations=rows.map(r=>r.durationMs).sort((a,b)=>a-b);
 const costs=rows.map(r=>{const o=observation(r);return r.completed&&r.inputTokens!==null&&r.outputTokens!==null?(o?.estimatedCostUSD!==undefined?finite(o.estimatedCostUSD):r.inputTokens+r.outputTokens===0?0:null):null});
 return {turns:rows.length,completed:rows.filter(r=>r.completed).length,tool_calls:rows.reduce((n,r)=>n+r.toolCalls,0),tool_failures:rows.reduce((n,r)=>n+r.toolFailures,0),mean_latency_ms:rows.length?round(durations.reduce((n,r)=>n+r,0)/rows.length):0,p95_latency_ms:durations[Math.max(0,Math.ceil(rows.length*.95)-1)]??0,known_usage_turns:known.length,total_tokens:tokens,estimated_cost_usd:costs.length&&costs.every(c=>c!==null)?costs.reduce<number>((n,c)=>n+(c??0),0):null};
}
function observation(r:Row):TurnObservation|null{
 const o=r.observations as TurnObservation|null;
 return o&&Array.isArray(o.events)&&o.rejections&&typeof o.rejections==='object'?o:null;
}
export function aggregateTurns(rows:Row[],window:MetricsWindow,now:Date,truncated=false):Metrics['live']{
 const routes:Record<string,number>={},refusals:Partial<Record<GuardKind,number>>={},rejections:Partial<Record<GuardKind,number>>={};
 let observed=0,uncategorized=0,refused=0;
 const groups=new Map<number,Row[]>();
 for(const r of rows){
  routes[r.route]=(routes[r.route]??0)+1;
  const o=observation(r);if(o)observed++;
  if(r.route==='security_refusal'){refused++;if(o?.refusal&&guardKinds.includes(o.refusal))refusals[o.refusal]=(refusals[o.refusal]??0)+1;else uncategorized++}
  for(const kind of guardKinds){const n=o?.rejections[kind];if(typeof n==='number'&&Number.isSafeInteger(n)&&n>0)rejections[kind]=(rejections[kind]??0)+n}
  const t=r.createdAt.getTime(),key=window==='today'?Math.floor((t+IST)/HOUR)*HOUR-IST:dayStart(t);const bucket=groups.get(key)??[];bucket.push(r);groups.set(key,bucket)
 }
 const start=windowStart(window,now)?.getTime(),step=window==='today'?HOUR:DAY;
 // For a chosen calendar range, show explicit empty buckets. Recent uses
 // observed days only so a long-inactive account doesn't create huge arrays.
 if(start!==undefined)for(let t=start;t<=now.getTime();t+=step)if(!groups.has(t))groups.set(t,[]);
 const series:Bucket[]=[...groups].sort(([a],[b])=>a-b).map(([t,rs])=>{const s=stats(rs);return {start:new Date(t).toISOString(),turns:s.turns,mean_latency_ms:s.turns?s.mean_latency_ms:null,p95_latency_ms:s.turns?s.p95_latency_ms:null,tool_calls:s.tool_calls,tool_failures:s.tool_failures,tokens:s.known_usage_turns?s.total_tokens:null,known_usage_turns:s.known_usage_turns}});
 const latest=rows[0];
 return {...stats(rows),window_limit:500,truncated,routes,series,guardrails:{observed_turns:observed,refusal_turns:refused,uncategorized_refusals:uncategorized,refusals,rejections},latest:latest?{at:latest.createdAt.toISOString(),route:latest.route,completed:latest.completed,events:observation(latest)?.events??[]}:null};
}
export async function intelligenceMetrics(userId:string,window:MetricsWindow='recent'):Promise<Metrics>{
 const now=new Date(),start=windowStart(window,now);
 const rows=await db.genieTurn.findMany({where:{userId,...(start?{createdAt:{gte:start,lte:now}}:{})},orderBy:[{createdAt:'desc'},{id:'desc'}],take:501,select:{createdAt:true,route:true,completed:true,toolCalls:true,toolFailures:true,durationMs:true,inputTokens:true,outputTokens:true,observations:true}});
 const [agent,commerce,intelligence]=await Promise.all([report('official-agent'),report('commerce'),report('intelligence')]);
 return {generated_at:now.toISOString(),window,active:activeTurn(userId),live:aggregateTurns(rows.slice(0,500),window,now,rows.length>500),benchmarks:{agent,commerce,intelligence}};
}

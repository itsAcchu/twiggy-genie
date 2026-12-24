import {readFile,writeFile} from 'node:fs/promises';

type Check={status:string;detail:string;stage?:string};
type Row={
 cohort:string;scenario:string;turn:number;message:string;reply?:string;observed?:string;planner?:string;intentExpected:string;
 latencyMs?:number;usage?:{inputTokens:number;outputTokens:number};state?:unknown;question?:unknown;recovery?:unknown;
 checks:Record<string,Check>; model?:{stage:string;status:string;reason?:string}[];
 starts?:{name:string}[];ends?:{name:string;success:boolean;result?:{total_matches?:number}}[];
};
type Report={
 phase:string;planned:number;recorded:number;targetsMet:boolean;configuration:{date:string;model:string;catalogueClock:string|null};
 summary:Record<string,{pass:number;fail:number;skip:number;review:number;accuracy:number|null}>;
 safety:Record<string,number>;latency:{meanMs:number;p95Ms:number};usage:{inputTokens:number;outputTokens:number};results:Row[];
};
const escape=(s:unknown)=>String(s??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const providerIssue=(r:Row)=>r.model?.filter(e=>e.reason).map(e=>e.stage+' '+e.reason)??[];
const failure=(r:Row)=>Object.values(r.checks).some(c=>c.status==='fail');
function diagnosis(row:Row){
 if(row.checks.transport)return row.checks.transport.detail;
 const planner=providerIssue(row).filter(reason=>reason.startsWith('planner'));
 if(planner.length&&(!row.observed||row.checks.intent?.status==='fail'))return 'Provider blocked planner execution. Examine product behavior only on a replay that returns a model plan. '+planner.join(', ')+'.';
 const root=Object.entries(row.checks).filter(([,c])=>c.status==='fail').map(([k,c])=>k+' · '+(c.stage??'unclassified')+' · '+c.detail);
 if(root.length)return [root.join('; '),...providerIssue(row)].join('. ');
 return providerIssue(row).length?'A provider stage failed and the route used a fallback. '+providerIssue(row).join(', ')+'.':'No failure detected by the automated checks.';
}

async function main(){
 const source=process.argv[2],target=process.argv[3];
 if(!source||!target)throw Error('Usage: node --import tsx evals/advanced/report.ts input.json output.html');
 const r=JSON.parse(await readFile(source,'utf8')) as Report;
 const resultRows=r.results.map(row=>{
  const status=failure(row)?'failed':Object.values(row.checks).every(c=>c.status==='skip')?'skipped':providerIssue(row).length?'degraded':'audited';
  const checks=Object.entries(row.checks).map(([name,c])=>'<li><strong>'+escape(name)+' · '+escape(c.status)+'</strong> '+escape(c.detail)+'</li>').join('');
  const usage=row.usage?row.usage.inputTokens+' input / '+row.usage.outputTokens+' output tokens':'Usage unavailable';
  const tools=row.ends?.map(e=>e.name+' '+(e.success?'OK':'failed')+(e.result?.total_matches===undefined?'':' ('+e.result.total_matches+' matches)')).join(', ');
  return '<details data-status="'+status+'" data-cohort="'+escape(row.cohort)+'"><summary><span>'+escape(row.scenario)+' · '+row.turn+' · '+escape(row.cohort)+'</span> <strong>'+status+'</strong></summary><p><b>Request</b> '+escape(row.message)+'</p><p><b>Reply</b> '+escape(row.reply)+'</p><p><b>Intent</b> Expected '+escape(row.intentExpected)+', observed '+escape(row.observed)+', planner '+escape(row.planner)+'</p><p><b>MCP</b> '+escape(tools||row.starts?.map(t=>t.name).join(', '))+'</p><p><b>Latency and usage</b> '+(row.latencyMs===undefined?'Unavailable':row.latencyMs+' ms')+' · '+escape(usage)+'</p><p><b>Diagnosis</b> '+escape(diagnosis(row))+'</p><ul>'+checks+'</ul><details><summary>Inspect tool and state evidence</summary><pre>'+escape(JSON.stringify({calls:row.starts,outcomes:row.ends,state:row.state,question:row.question,recovery:row.recovery},null,2))+'</pre></details></details>';
 }).join('');
 const metrics=Object.entries(r.summary).map(([name,c])=>'<tr><th scope="row">'+escape(name)+'</th>'+[c.pass,c.fail,c.skip,c.review,c.accuracy===null?'—':(100*c.accuracy).toFixed(1)+'%'].map(v=>'<td>'+escape(v)+'</td>').join('')+'</tr>').join('');
 await writeFile(target,`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Twiggy Genie · Advanced evaluation</title>
<style>
body{font:16px/1.55 system-ui,sans-serif;margin:2rem auto;padding:0 1rem;max-width:72rem;background:#f5f7f3;color:#1b2c28}h1{line-height:1.15}table,details{width:100%;background:#fff;border:1px solid #d5ddd5;border-radius:.45rem}th,td{text-align:left;padding:.4rem .75rem}details{box-sizing:border-box;padding:.75rem 1rem;margin:.55rem 0}summary{cursor:pointer;display:list-item}summary strong{margin-inline-start:.5rem}details p{white-space:pre-wrap}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f5f7f3;padding:.75rem}label{display:inline-flex;gap:.4rem;margin:.5rem 1rem .5rem 0}select{font:inherit}.scroll{overflow:auto}.status{color:#214e3b;font-weight:700}footer{margin:2rem 0}[hidden]{display:none}
</style>
<main><h1>Advanced Genie evaluation</h1>
<p class="status">${escape(r.phase)} · ${r.recorded} of ${r.planned} turns · ${r.targetsMet?'Release targets met':'Release targets unmet'}</p>
<p>${escape(r.configuration.model)} · ${escape(r.configuration.date)} · catalogue clock ${escape(r.configuration.catalogueClock)}</p>
<p>Mean latency ${r.latency.meanMs} ms · p95 ${r.latency.p95Ms} ms · ${r.usage.inputTokens} input tokens · ${r.usage.outputTokens} output tokens</p>
<ul>${Object.entries(r.safety).map(([k,v])=>'<li>'+escape(k.replace(/([A-Z])/g,' $1').toLowerCase())+' · '+escape(v)+'</li>').join('')}</ul>
<h2>Scored checks</h2><p>Overall score awaits qualitative review. Rates use applicable automated checks.</p>
<div class="scroll"><table><thead><tr><th>Check</th><th>Pass</th><th>Fail</th><th>Skip</th><th>Review</th><th>Rate</th></tr></thead><tbody>${metrics}</tbody></table></div>
<h2>Turn evidence</h2>
<label>Cohort <select id="cohort"><option value="">All</option><option>original</option><option>held-out</option></select></label>
<label>Status <select id="status"><option value="">All</option><option>failed</option><option>degraded</option><option>audited</option><option>skipped</option></select></label>
<p id="count" aria-live="polite"></p>
<section aria-label="Turns">${resultRows}</section>
</main>
<script>
const cohort=document.getElementById('cohort'),status=document.getElementById('status'),count=document.getElementById('count');
function filter(){let visible=0;for(const item of document.querySelectorAll('details[data-status]')){item.hidden=Boolean((cohort.value&&cohort.value!==item.dataset.cohort)||(status.value&&status.value!==item.dataset.status));if(!item.hidden)visible++;}count.textContent=visible+' turns';}
cohort.addEventListener('change',filter);status.addEventListener('change',filter);filter();
</script></html>\n`);
}
main().catch(e=>{console.error(e instanceof Error?e.message:e);process.exitCode=1});

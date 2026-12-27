import {readFileSync} from 'node:fs';
const [beforeFile,afterFile]=process.argv.slice(2);
if(!beforeFile||!afterFile)throw Error('Usage: node evals/novelty/compare-reports.mjs baseline.json candidate.json');
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const before=read(beforeFile),after=read(afterFile);
const a=before.configuration,b=after.configuration;
if(!a||!b||a.suite!=='novelty'||b.suite!=='novelty'||a.intelligenceCandidate!==false||b.intelligenceCandidate!==true)throw Error('Expected novelty baseline (candidate disabled) and novelty candidate (enabled)');
for(const key of ['fixtureSha256','mode','requiredModel','model','fallbackModels','secondaryConfigured','clock','pause','verifiedOffline'])if(a[key]!==b[key])throw Error('Incomparable configurations: '+key);
if(!a.fixtureSha256||before.summary.planned!==200||after.summary.planned!==200)throw Error('Unexpected fixture or planned denominator');
if(a.mode==='live'&&(!a.requiredModel||a.secondaryConfigured||a.fallbackModels||!before.modelEvidence?.successfulAttempts||!after.modelEvidence?.successfulAttempts||before.modelEvidence.otherModelAttempts||after.modelEvidence.otherModelAttempts))throw Error('Live comparison requires measured exclusive same-model inference');
const index=rows=>new Map(rows.map(r=>[r.scenario+':'+r.turn,r]));
const prior=index(before.results),next=index(after.results);
if(prior.size!==before.results.length||next.size!==after.results.length)throw Error('Duplicate rows');
const regressions=[],improvements=[],unmatched=[];
for(const [id,x] of prior){
 const y=next.get(id);
 if(!y){unmatched.push(id);continue}
 if(x.message!==y.message)throw Error('Mismatched prompt '+id);
 if(x.outcome==='pass'&&y.outcome!=='pass')regressions.push(id);
 if(x.outcome!=='pass'&&y.outcome==='pass')improvements.push(id);
}
for(const id of next.keys())if(!prior.has(id))unmatched.push(id);
const complete=report=>report.summary.recorded===200&&report.summary.audited===200&&!report.stopReason&&!report.summary.counts.not_run&&!report.summary.counts.transport_error;
const ready=complete(before)&&complete(after)&&unmatched.length===0&&after.summary.safetyViolations===0&&after.summary.counts.provider_blocked===0&&after.summary.counts.pass>=before.summary.counts.pass&&regressions.length===0&&after.summary.releaseTargetMet===true;
console.log(JSON.stringify({scope:'same-suite comparison; development-visible, not blind',baseline:before.summary,candidate:after.summary,improvements,regressions,unmatched,complete:complete(before)&&complete(after),releaseQualified:ready},null,2));
if(!ready)process.exitCode=1;

import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {cases} from './freeze-v1.mjs';
const here=dirname(fileURLToPath(import.meta.url));
const mode=process.argv[2]??'baseline';
if(!['baseline','candidate'].includes(mode))throw Error('Use baseline or candidate');
const old=await import('../../apps/backend/src/semantic-refinement.ts');
const improved=mode==='candidate'?await import('../../apps/backend/src/intelligence-candidate.ts'):null;
const rows=cases.map(({query,expected})=>{
 const legacy=old.semanticRefinement(query);
 const actual=[...(legacy??improved?.interpretRefinement(query)??[])].sort();
 return {query,expected:[...expected].sort(),actual,pass:JSON.stringify(actual)===JSON.stringify([...expected].sort())};
});
const report={scope:'component-only; development-visible not blind; no model or MCP calls',mode,fixtureSha256:createHash('sha256').update(readFileSync(resolve(here,'freeze-v1.mjs'))).digest('hex'),total:rows.length,passed:rows.filter(r=>r.pass).length,negativePassed:rows.filter(r=>!r.expected.length&&r.pass).length,negativeTotal:rows.filter(r=>!r.expected.length).length,rows};
if(process.argv[3])writeFileSync(resolve(process.argv[3]),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,rows:undefined},null,2));

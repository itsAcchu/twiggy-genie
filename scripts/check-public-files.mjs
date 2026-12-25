// Publication guard: never prints secret contents or touches private files.
import {execFileSync,spawnSync} from 'node:child_process';
export function isPrivatePath(path){
 const p=path.replaceAll('\\','/').toLowerCase(), name=p.split('/').at(-1);
 if(name==='.env.example')return false;
 if(name==='.env'||name.startsWith('.env.')||name==='credentials.json')return true;
 if(/^packages\/database\/prisma\/migrations\/[^/]+\/migration\.sql$/.test(p))return false;
 return /\.(?:sql|sql\.gz|sql\.zip|dump|backup|sqlite|sqlite3|db|pem|key)$/.test(name)||/(?:backup|dump).*\.zip$/.test(name);
}
if(process.argv[1]&&import.meta.url===new URL(process.argv[1],'file:').href){
 try{
  const tracked=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
  const history=process.argv.includes('--history');
  const prior=history?execFileSync('git',['log','--all','--format=','--name-only','-z'],{encoding:'utf8',maxBuffer:64*1024*1024}).split('\0').map(p=>p.replace(/^\n+/,'')):[];
  const blocked=[...new Set([...tracked,...prior].filter(Boolean).filter(isPrivatePath))];

  if(blocked.length){console.error('Do not publish these tracked private file paths:\n'+blocked.join('\n'));process.exitCode=1}
  else {
   // High-confidence credential patterns; names only, not matching lines.
   const patterns=['gsk_[[:alnum:]]{30,}','gh[pousr]_[[:alnum:]]{36,}','AKIA[0-9A-Z]{16}','sk_live_[[:alnum:]]{24,}','-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----'].join('|');
   const grep=(scope)=>{const result=spawnSync('git',['grep','-I','-l','-E','-e',patterns,...scope],{encoding:'utf8',maxBuffer:64*1024*1024});if(result.status===0)return true;if(result.status===1)return false;throw Error('git grep failed')};
   const revisions=history?execFileSync('git',['rev-list','--all'],{encoding:'utf8'}).trim().split(/\s+/).filter(Boolean):[];
   // One tree per invocation avoids command-line and output limits. Never
   // print matching paths or contents because filenames can also be sensitive.
   if(grep(['--cached'])||revisions.some(rev=>grep([rev]))){console.error('Possible private credential in indexed files or selected history. Review privately and rotate any exposed credential.');process.exitCode=1}
   else console.log('PASS: tracked filenames and high-confidence indexed credential patterns'+(history?' plus reachable history':'')+'. Not a comprehensive secret scan.');
  }
 }catch{console.error('Run check:publish from the Git repository before publishing.');process.exitCode=1}
}

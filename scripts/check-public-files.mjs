// Filename-only guard: never prints secret contents or touches private files.
import {execFileSync} from 'node:child_process';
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
  const blocked=tracked.filter(isPrivatePath);
  if(blocked.length){console.error('Do not publish these tracked private file paths:\n'+blocked.join('\n'));process.exitCode=1}
  else console.log('PASS: no tracked private filenames (this is not a content or git-history secret scan).');
 }catch{console.error('Run check:publish from the Git repository before publishing.');process.exitCode=1}
}

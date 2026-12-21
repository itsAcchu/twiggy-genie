import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
test('private backups and credential names cannot pass the tracked-file publication guard',()=>{
 const dir=mkdtempSync(join(tmpdir(),'twiggy-publish-'));
 try{
  const git=(...args:string[])=>execFileSync('git',args,{cwd:dir,encoding:'utf8'});
  git('init','-q');copyFileSync('.gitignore',join(dir,'.gitignore'));
  const migration='packages/database/prisma/migrations/test/migration.sql';
  mkdirSync(join(dir,'packages/database/prisma/migrations/test'),{recursive:true});
  for(const f of [migration,'.env.example','.env','twiggy-pre-bonus-backup.sql','test.dump'])writeFileSync(join(dir,f),'fixture only');
  for(const f of ['.env','twiggy-pre-bonus-backup.sql','test.dump'])assert.equal(git('check-ignore',f).trim(),f);
  git('add','.gitignore','.env.example',migration);
  const guard=resolve('scripts/check-public-files.mjs');const run=()=>spawnSync(process.execPath,[guard],{cwd:dir,encoding:'utf8'});
  assert.equal(run().status,0);
  git('add','-f','.env','twiggy-pre-bonus-backup.sql','test.dump');
  const blocked=run();assert.equal(blocked.status,1);assert.match(blocked.stderr,/twiggy-pre-bonus-backup\.sql/);assert.match(blocked.stderr,/\.env/);assert(!blocked.stderr.includes('fixture only'));
 }finally{rmSync(dir,{recursive:true,force:true})}
});

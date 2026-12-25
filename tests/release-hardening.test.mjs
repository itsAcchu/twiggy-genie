import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeSearchQuery} from '../apps/backend/src/rest-search-query.ts';
import {Admission, InferenceScope, configuredModels, providerFailure} from '../apps/backend/src/inference-gateway.ts';

test('HTTP search decodes typed arguments without permissive coercion',()=>{
 assert.deepEqual(decodeSearchQuery({min_price:'100.50',max_price:'300',quantity:'2',max_eta_minutes:'30',limit:'5',min_rating:'4.2',menu_only:'false',dish_name_only:'true',distinct_restaurants:'false',exclude_allergens:'peanut, dairy',exclude_dish_ids:['D0001','D0002,D0003'],diet:'veg'}),{min_price:100.5,max_price:300,quantity:2,max_eta_minutes:30,limit:5,min_rating:4.2,menu_only:false,dish_name_only:true,distinct_restaurants:false,exclude_allergens:['peanut','dairy'],exclude_dish_ids:['D0001','D0002','D0003'],diet:'veg'});
 assert.deepEqual(decodeSearchQuery({min_price:'',max_price:'0x100',quantity:['2','3'],menu_only:'maybe'}),{min_price:'',max_price:'0x100',quantity:['2','3'],menu_only:'maybe'});
});

test('explicit model availability errors fall through to another configured model',async()=>{
 const attempts=[];
 const scope=new InferenceScope({models:['old-model','fallback'],deadlineMs:2000,attemptMs:500,admission:new Admission(1,0),onAttempt:a=>attempts.push(a)});
 const value=await scope.run('planner',async({model})=>{
  if(model==='old-model')throw {statusCode:400,responseBody:JSON.stringify({error:{code:'model_decommissioned',message:'private provider details'}})};
  return {usage:{inputTokens:1,outputTokens:1},value:'ok'};
 });
 assert.equal(value.value,'ok');
 assert.deepEqual(attempts.map(a=>[a.model,a.reason??a.status]),[['old-model','model_unavailable'],['fallback','ok']]);
 assert(!JSON.stringify(attempts).includes('private provider details'));
});

test('generic invalid requests and authentication errors remain non-retriable',async()=>{
 assert.equal(providerFailure({statusCode:400,responseBody:'arbitrary invalid request'}),'provider_request_invalid');
 assert.equal(providerFailure({statusCode:401,responseBody:'{"error":{"code":"model_not_found"}}'}),'authentication');
 let attempts=0;
 const scope=new InferenceScope({models:['primary','fallback'],deadlineMs:2000,admission:new Admission(1,0)});
 await assert.rejects(scope.run('planner',async()=>{attempts++;throw {statusCode:400,responseBody:'{}'}}),{message:'provider_request_invalid'});
 assert.equal(attempts,1);
});

test('invalid model entries cannot poison an otherwise valid configured model list',()=>{
 const keys=['GROQ_API_KEY','GROQ_MODEL','GROQ_FALLBACK_MODELS','GENIE_SECONDARY_API_KEY'];
 const old=keys.map(k=>process.env[k]);
 try{
  Object.assign(process.env,{GROQ_API_KEY:'test-only',GROQ_MODEL:'primary',GROQ_FALLBACK_MODELS:'bad model,fallback,secondary:unconfigured,primary'});
  delete process.env.GENIE_SECONDARY_API_KEY;
  assert.deepEqual(configuredModels(),['primary','fallback']);
  process.env.GROQ_API_KEY='   ';
  assert.deepEqual(configuredModels(),[]);
 }finally{keys.forEach((k,i)=>{if(old[i]===undefined)delete process.env[k];else process.env[k]=old[i]})}
});

// Exercise the production entrypoint without a database or provider calls.
// Fake binaries record their arguments and can inject a failed migration/seed.
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, delimiter} from 'node:path';
import {spawnSync} from 'node:child_process';

function runProductionStartup({seed='0',migrationExit='0',seedExit='0'}={}){
 const root=mkdtempSync(join(tmpdir(),'twiggy-startup-'));
 try{
  mkdirSync(join(root,'scripts'));
  mkdirSync(join(root,'node_modules','.bin'),{recursive:true});
  mkdirSync(join(root,'bin'));
  copyFileSync(new URL('../scripts/start-production.sh',import.meta.url),join(root,'scripts','start-production.sh'));
  writeFileSync(join(root,'node_modules','.bin','prisma'),[
   '#!/bin/sh',
   'printf "prisma %s\\n" "$*" >> "$TRACE_FILE"',
   'exit "$MIGRATION_EXIT"'
  ].join('\n')+'\n',{mode:0o755});
  writeFileSync(join(root,'bin','node'),[
   '#!/bin/sh',
   'printf "node %s\\n" "$*" >> "$TRACE_FILE"',
   'if [ "$1" = --import ]; then exit "$SEED_EXIT"; fi',
   'exit 0'
  ].join('\n')+'\n',{mode:0o755});
  writeFileSync(join(root,'bin','pnpm'),'#!/bin/sh\nprintf "pnpm invoked\\n" >> "$TRACE_FILE"\nexit 99\n',{mode:0o755});
  const trace=join(root,'trace.txt');
  const run=spawnSync('sh',[join(root,'scripts','start-production.sh')],{
   cwd:tmpdir(),encoding:'utf8',
   env:{...process.env,PATH:join(root,'bin')+delimiter+process.env.PATH,TRACE_FILE:trace,
    NODE_ENV:'production',SEED_ON_START:seed,MIGRATION_EXIT:migrationExit,SEED_EXIT:seedExit}
  });
  assert.ifError(run.error);
  return {status:run.status,commands:readFileSync(trace,'utf8').trim().split('\n')};
 }finally{rmSync(root,{recursive:true,force:true})}
}

const migrateCommand='prisma migrate deploy --schema packages/database/prisma/schema.prisma';
const seedCommand='node --import tsx packages/database/seed.ts';
const apiCommand='node dist/apps/backend/src/main.js';

test('production startup migrates and optionally seeds without runtime pnpm installs',()=>{
 assert.deepEqual(runProductionStartup({seed:'1'}),{status:0,commands:[migrateCommand,seedCommand,apiCommand]});
 assert.deepEqual(runProductionStartup(),{status:0,commands:[migrateCommand,apiCommand]});
});

test('production startup stops immediately on migration or seed failure',()=>{
 assert.deepEqual(runProductionStartup({seed:'1',migrationExit:'23'}),{status:23,commands:[migrateCommand]});
 assert.deepEqual(runProductionStartup({seed:'1',seedExit:'42'}),{status:42,commands:[migrateCommand,seedCommand]});
});

test('Docker runtime uses the explicit production entrypoint',()=>{
 const dockerfile=readFileSync(new URL('../Dockerfile',import.meta.url),'utf8');
 assert.match(dockerfile,/^CMD \["sh", "\/app\/scripts\/start-production\.sh"\]$/m);
});

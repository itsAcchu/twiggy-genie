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

// Explicit operator command. Makes real provider requests with synthetic data
// only; does not call commerce or modify a cart, user, order or catalogue.
import {actualModel,configuredModels,InferenceScope,providerOf,providerFailure,type Attempt} from '../apps/backend/src/inference-gateway';
import {planWithLlm,renderWithLlm,llmEnabled} from '../apps/backend/src/llm-orchestrator';
async function main(){
 if(!llmEnabled()){console.log(JSON.stringify({status:'not_configured'}));process.exitCode=1;return}
 const models=configuredModels();if(!models.length){process.exitCode=1;return}
 let failures=0;
 for(const model of models){
  const attempts:Attempt[]=[];
  const scope=new InferenceScope({models:[model],onAttempt:a=>attempts.push(a)});
  let planner='not_exercised',narrator='not_exercised';
  try{
   const p=await planWithLlm({message:'Hello',language:'en',cart:[],active:[],batches:[],history:[],profile:{diet:'veg',allergens:[],city:'Bengaluru',budget:300}},scope);
   planner=p.plan.action==='answer'||p.plan.action==='help'?'ok':'unexpected_action';
  }catch(e){planner=providerFailure(e)}
  if(!['authentication','provider_request_invalid','deadline_exceeded','attempt_budget_exhausted','rate_limited'].includes(planner))try{
   const r=await renderWithLlm('Hello',{transaction:'none',details:{conversation:true},summary:'Hello! I can help you find food.'},'en',false,undefined,scope);
   narrator=r.text?'ok':r.rejection??'rejected';
  }catch(e){narrator=providerFailure(e)}
  const ok=planner==='ok'&&narrator==='ok';if(!ok)failures++;
  // Model identifier is configuration, never print credentials or raw errors.
  console.log(JSON.stringify({provider:providerOf(model),model:/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,119}$/.test(actualModel(model))?actualModel(model):'invalid-model-id',planner,narrator,ok,attempts}));
 }
 console.log(JSON.stringify({configured:models.length,passed:models.length-failures,failed:failures}));
 if(failures)process.exitCode=1;
}
main().catch(()=>{console.log(JSON.stringify({status:'probe_failed'}));process.exitCode=1});

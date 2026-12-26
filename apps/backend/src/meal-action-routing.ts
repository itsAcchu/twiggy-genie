import {mealAcknowledgement,mealPreservation} from './action-language';
import {normalizeMealPhrases,explicitCourseCounts} from './meal-phrases';
// A single read-only meal action contract, before generic discovery/recall
// and provider inference. The model cannot supply new fields to these routes.
import {activeMealTurn,cartReadRequest,memoryRecallRequest,mealRefreshIntent,explicitMealRefresh} from './conversation-routing';
import {parsePlan,isPlanIntent,type PlanOutcome,runMealPlan} from './intelligence';
import {mealRequestSchema,validMealShape} from './meal-planner';
import {mealFollowup,followMeal} from './meal-dialogue';
import {budgetEdit,contextualBudgetEdit,deliveryEdit,localCopy} from './constraint-refinement';
import type {MealRequest,MealPlan} from '../../../packages/guide/assistant';
import type {GenieLanguage} from '../../../packages/guide/languages';

type Turn={role:'user'|'assistant';content:string;mealRequest?:unknown;mealOrigin?:unknown;plans?:MealPlan[];addressTurn?:true};
type Context={request:MealRequest;origin?:MealRequest;plans?:MealPlan[]};
type Followup=NonNullable<ReturnType<typeof mealFollowup>>;
export type MealAction=
 |{kind:'refresh'|'new';request:MealRequest;origin?:MealRequest}
 |{kind:'followup';followup:Followup;origin?:MealRequest;plans?:MealPlan[]}
 |{kind:'limits';request:MealRequest;origin?:MealRequest;budget?:number;eta?:number}
 |{kind:'missing';reason:'request'|'original'|'ambiguous'|'choice';context?:Context};
const valid=(value:unknown)=>{
 const parsed=mealRequestSchema.safeParse(value);
 return parsed.success&&validMealShape(parsed.data)&&(!parsed.data.spice_level||parsed.data.courses.includes('main'))?parsed.data:undefined;
};
export function mealContext(history:readonly Turn[]):Context|undefined{
 const last=activeMealTurn(history,true);
 const request=valid(last?.mealRequest);
 if(!last||!request)return;
 let origin=valid(last.mealOrigin);
 // Old history has no explicit origin. Walk the contiguous read-only meal
 // thread back to an actual complete initial request, never invent an origin
 // from a later revision or jump over an unrelated search/mutation.
 if(!origin){
  for(let i=history.lastIndexOf(last);i>=1;i-=2){
   const response=history[i],user=history[i-1];
   if(response.role!=='assistant'||user.role!=='user'||response.addressTurn||user.addressTurn)break;
   if(valid(response.mealRequest)){
    const saved=valid(response.mealOrigin);
    if(saved){origin=saved;break}
    if(isPlanIntent(user.content)&&parsePlan(user.content)){origin=valid(response.mealRequest);break}
   }else if(!(cartReadRequest(user.content)||memoryRecallRequest(user.content)||mealRefreshIntent(user.content)||mealAcknowledgement(user.content)))break;
  }
 }
 // A failed refresh may recover a request but must not recover old quote
 // IDs for pinned revisions, selections, or checkout consent.
 const visible=activeMealTurn(history);
 return {request,origin,plans:visible===last?last.plans:undefined};
}
export function resolveMealAction(message:string,history:readonly Turn[]):MealAction|null{
 const context=mealContext(history);
 const refresh=mealRefreshIntent(message);
 if(refresh){
  if(!context)return refresh.contextOnly?null:{kind:'missing',reason:'request'};
  if(refresh.scope==='original'&&!context.origin)return {kind:'missing',reason:'original',context};
  const request=refresh.scope==='original'?context.origin!:context.request;
  // Current meal heat preference is not silently relaxed by revisiting the
  // original course structure. Server-side hard constraints remain separate.
  const restored={...request,...(context.request.spice_level&&request.courses.includes('main')?{spice_level:context.request.spice_level}:{})};
  return {kind:'refresh',request:restored,origin:context.origin};
 }
 if(explicitMealRefresh(message)){
  // A complete restatement is an explicit new quote, not a vague retry.
  const restated=normalizeMealPhrases(message.replace(/^(?:please )?(?:recalculate|recompute|replan|re-plan|refresh) (?:my |the |our )?/i,'Plan a ')
   .replace(/\b(\d+|one|two|three|four|five|six) (vegetarian|veg|jain|eggetarian) (main(?:[ -]courses?)?s?|starters?|desserts?)/gi,'$2 $1 $3'));
  const full=/\bfor (?:\d+|one|two|three|four|five|six)\b/i.test(restated)&&explicitCourseCounts(restated)?parsePlan(restated):null;
  if(full)return {kind:'refresh',request:full,origin:context?.origin??full};
  return {kind:'missing',reason:'ambiguous',context};
 }
 const full=parsePlan(message);
 if(full)return {kind:'new',request:full,origin:full};
 if(!context)return null;
 if(mealAcknowledgement(message))return {kind:'missing',reason:'choice',context};
 const budget=budgetEdit(message)??contextualBudgetEdit(message);
 const eta=deliveryEdit(message);
 if(budget!==undefined||eta!==undefined)return {kind:'limits',request:context.request,origin:context.origin,budget,eta};
 const followup=mealFollowup(mealPreservation(message).action,context.request);
 if(followup)return {kind:'followup',followup,origin:context.origin,plans:context.plans};
 // A stale or impossible single-course removal is a clarification, not a
 // cart mutation or provider request. Keep the last verified meal shape.
 if(/^(?:please )?(?:remove|drop|skip) (?:the )?(?:starter|appeti[sz]er|main(?: course)?|dessert)[.!]*$/i.test(message.trim()))return {kind:'missing',reason:'ambiguous',context};
 return null;
}
type Call=(name:string,args:Record<string,unknown>)=>Promise<any>;
// Only plan_meal is permitted, even if a helper were changed later. Transport
// errors preserve the typed request for a fresh retry, never an old quote.
export async function executeMealAction(action:Exclude<MealAction,{kind:'missing'}>,call:Call,lang:GenieLanguage):Promise<PlanOutcome>{
 const request=action.kind==='followup'?action.followup.request:action.request;
 const readOnly:Call=async(name,args)=>{
  if(name!=='plan_meal')throw new Error('Meal route is read-only');
  return call(name,args);
 };
 let result:PlanOutcome;
 try{
  result=action.kind==='followup'?await followMeal(action.followup,action.plans,readOnly,lang):await runMealPlan(request,readOnly,lang);
 }catch{
  result={text:localCopy(lang,'I could not verify a new meal quote right now. Your meal requirements are saved. Say “recalculate my meal plan” to retry. No items were added or ordered.','अभी नई भोजन कीमत सत्यापित नहीं हुई। आपकी ज़रूरतें सुरक्षित हैं। फिर से भोजन योजना की गणना करने को कहें। कुछ जोड़ा या ऑर्डर नहीं किया गया।','ಈಗ ಹೊಸ ಊಟದ ಬೆಲೆಯನ್ನು ಪರಿಶೀಲಿಸಲಾಗಲಿಲ್ಲ. ನಿಮ್ಮ ಕೋರಿಕೆ ಉಳಿದಿದೆ. ಮತ್ತೆ ಊಟದ ಯೋಜನೆ ಲೆಕ್ಕಿಸಲು ಕೇಳಿ. ಏನೂ ಸೇರಿಸಿಲ್ಲ ಅಥವಾ ಆರ್ಡರ್ ಮಾಡಿಲ್ಲ.')};
 }
 return {...result,mealRequest:request,mealOrigin:action.origin,verifiedFallback:true};
}

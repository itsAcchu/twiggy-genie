import {mealAcknowledgement} from './action-language';
import {cartArithmeticRequest} from './cart-quantity';
// Verified dialogue is independent of provider availability. The opt-in is
// restricted to credential-free test mode. Live-intended production also
// retains verified routes if provider configuration is temporarily absent.
export function verifiedRoutingEnabled(live:boolean,env:NodeJS.ProcessEnv):boolean{
 return live||(env.NODE_ENV==='production'&&env.GENIE_AGENT_MODE!=='offline')||(env.NODE_ENV==='test'&&env.GENIE_VERIFIED_OFFLINE==='1'&&env.GENIE_AGENT_MODE==='offline'&&!env.GROQ_API_KEY&&!env.GENIE_SECONDARY_API_KEY&&!env.GENIE_TEST_MODEL_URL);
}
// Live-intended deployments can still execute only recognized read-only
// meal actions if provider credentials are absent. Legacy offline mode and
// all other dialogue routes retain their existing mode selection.
export function mealRoutingEnabled(verified:boolean,env:NodeJS.ProcessEnv){
 return verified||(env.NODE_ENV==='production'&&env.GENIE_AGENT_MODE!=='offline');
}
const cartQuestion=/^(?:tell me (?:the |my )?(?:complete |final |detailed )?bill (?:with|including) delivery|what (?:do i have|is|items are) in my (?:cart|basket)(?: after that change| right now| currently| at the moment)?|show (?:me )?my (?:cart|basket)|view (?:my )?(?:cart|basket)|(?:review|check|inspect) (?:my |the )?cart|review|my cart|what(?:'s| is) (?:the )?(?:final|cart|order) (?:price|total)(?: including delivery)?|how much (?:am i paying|will i pay|do i need to pay|is my (?:cart|basket))(?: including delivery)?|what(?:'s| is) (?:the total|my (?:final |total )?bill)(?: including delivery)?|what(?:'s| is) the estimated delivery time)[.!?]*$/i;
export function cartReadRequest(message:string){
 return cartQuestion.test(message.trim().replace(/^(?:ok(?:ay)?|sure|hey|hi)[,!.\s]+(?=(?:please )?(?:review|check|inspect|show|view|open|read)\b)/i,'').replace(/^please\s+/i,''));
}
export function checkoutPreviewRequest(message:string){
 return (!message.includes('?')&&/^(?:please )?(?:(?:make|prepare) (?:this|these|the|my) order|conform (?:the|my|this) order)(?: now)?[.!]*$/i.test(message.trim()))
  ||/^(?:preview(?: my| the)? (?:cart|order)|review(?: my| the)? order|checkout|check out|(?:show|display|preview)(?: me)? (?:the|my) checkout (?:summary|preview)(?: for review)?)[.!?]*$/i.test(message.trim());
}
// Read-only recall questions are not action requests. Keep these shared with
// the dispatcher and the history bridge so both agree on turn semantics.
export const currentBudgetQuestion=/^(?:what(?:'s| is) my (?:current|effective|updated) budget|what is my budget|how much can i spend)[.!?]*$/i;
export const originalBudgetQuestion=/^(?:what|which)\b(?=[^.!?]{0,100}\bbudget\b)(?=[^.!?]{0,100}\b(?:original|initial|start|beginning|first)\b)[^.!?]+[.!?]*$/i;
export const restrictionQuestion=/^(?:what|which)\b(?=[^.!?]{0,110}\b(?:restrictions?|constraints?|allerg(?:y|ies|ens?)|dietary (?:needs|preferences))\b)(?=[^.!?]{0,110}\b(?:remember|mentioned?|said|earlier|set|told|using)\b)[^.!?]+[.!?]*$/i;
export const memoryRecallRequest=(message:string)=>!/\b(?:add|remove|replace|cancel|buy|place|checkout|pay|confirm|order|recalculate|recompute|refresh|rerun|retry|replan)\b/i.test(message)&&[currentBudgetQuestion,originalBudgetQuestion,restrictionQuestion].some(q=>q.test(message.trim()));
// The refresh grammar consumes an action, a meal reference and optional
// constraint-preserving language. It never accepts a compound write or
// silently consumes new constraints/quantities. Generic retry requires context.
const mealObject='(?:(?:my|the|that|this|our) )?(?:(?:original|initial|previous|last|current|same|existing|earlier) )?(?:(?:dinner|lunch|breakfast|meal)(?: plan| bundle| combination| quote)?|plan|bundle|quote)';
const refreshVerb='(?:recalculate|recompute|calculate again|recheck|refresh|rerun|re-run|retry|regenerate|replan|re-plan|reprice|re-price|run again|try again|check again)';
const keepClause='(?:(?:[;,] | (?:and |but )?|[.] )(?:using|with|keeping|keep|retain) (?:(?:the |my |all )?(?:same |existing |current |other )?(?:courses|quantities|portions|dietary restrictions|diet|allergies|allergen exclusions|budget|delivery limit|requirements|restrictions|constraints)(?:,? (?:and )?(?:the |my |all )?(?:same |existing |current |other )?(?:courses|quantities|portions|dietary restrictions|diet|allergies|allergen exclusions|budget|delivery limit|requirements|restrictions|constraints))*|(?:everything|all other restrictions))(?: unchanged| the same)?)*';
export function explicitMealRefresh(message:string){
 const t=message.normalize('NFKC').toLowerCase().trim();
 return /^(?:please |(?:can|could|would) you (?:please )?)?(?:recalculate|recompute|recheck|refresh|rerun|re-run|retry|regenerate|replan|re-plan|reprice|re-price|calculate again|run again|try again|check again)\b/.test(t)&&/\b(?:meal|dinner|lunch|breakfast|bundle|plan)\b/.test(t);
}
export function mealRefreshIntent(message:string):{scope:'original'|'latest';contextOnly:boolean}|null{
 const t=message.normalize('NFKC').toLowerCase().trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ').replace(/^(?:please |(?:can|could|would) you (?:please )?)/,'').replace(/,? please$/,'');
 if(!t||t.length>220)return null;
 const direct=new RegExp('^(?:'+refreshVerb+' '+mealObject+'(?: again)?|(?:plan|calculate|run|try|check|show|find) '+mealObject+' again|(?:try|run|check|rerun|refresh) (?:it|that) again)'+keepClause+'$');
 if(direct.test(t))return {scope:/\b(?:original|initial)\b/.test(t.split(/(?: using | with | keeping |,|;|[.] )/)[0])?'original':'latest',contextOnly:! /\b(?:meal|dinner|lunch|breakfast|plan|bundle)\b/.test(t)};
 if(/^(?:try again|retry|recalculate|recompute|rerun|refresh|replan|run it again|try it again)$/.test(t))return {scope:'latest',contextOnly:true};
 return null;
}
// Transparent reads can bridge the latest structured meal quote. For a
// read-only retry, also bridge old failed/misrouted retry turns, but never use
// those turns to authorize selecting a previous quote.
export function activeMealTurn<T extends {role:'user'|'assistant';content:string;mealRequest?:unknown;addressTurn?:true}>(history:readonly T[],recoverRefresh=false):T|undefined{
 for(let i=history.length-1;i>=0;i-=2){
  const response=history[i],request=history[i-1];
  if(response.role!=='assistant'||response.addressTurn||request?.addressTurn)return;
  if(response.mealRequest)return response;
  if(request?.role!=='user'||!(cartReadRequest(request.content)||cartArithmeticRequest(request.content)||memoryRecallRequest(request.content)||recoverRefresh&&(mealRefreshIntent(request.content)||mealAcknowledgement(request.content))))return;
 }
}

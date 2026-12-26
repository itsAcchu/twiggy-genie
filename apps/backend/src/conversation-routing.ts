// Verified dialogue is independent of provider availability. The opt-in is
// restricted to credential-free test mode; production selection is unchanged.
export function verifiedRoutingEnabled(live:boolean,env:NodeJS.ProcessEnv):boolean{
 return live||(env.NODE_ENV==='test'&&env.GENIE_VERIFIED_OFFLINE==='1'&&env.GENIE_AGENT_MODE==='offline'&&!env.GROQ_API_KEY&&!env.GENIE_SECONDARY_API_KEY&&!env.GENIE_TEST_MODEL_URL);
}
const cartQuestion=/^(?:what (?:do i have|is|items are) in my (?:cart|basket)(?: after that change| right now| currently| at the moment)?|show (?:me )?my (?:cart|basket)|view (?:my )?(?:cart|basket)|(?:review|check|inspect) (?:my |the )?cart|review|my cart|what(?:'s| is) (?:the )?(?:final|cart|order) (?:price|total)(?: including delivery)?|what(?:'s| is) the estimated delivery time)[.!?]*$/i;
export function cartReadRequest(message:string){
 return cartQuestion.test(message.trim().replace(/^(?:ok(?:ay)?|sure|hey|hi)[,!.\s]+(?=(?:please )?(?:review|check|inspect|show|view|open|read)\b)/i,'').replace(/^please\s+/i,''));
}
export function checkoutPreviewRequest(message:string){
 return /^(?:preview(?: my| the)? (?:cart|order)|review(?: my| the)? order|checkout|check out|(?:show|display|preview)(?: me)? (?:the|my) checkout (?:summary|preview)(?: for review)?)[.!?]*$/i.test(message.trim());
}
// Only transparent cart reads may bridge a meal dialogue. An unrelated
// discovery, mutation, checkout or unrecognized request ends the reference.
export function activeMealTurn<T extends {role:'user'|'assistant';content:string;mealRequest?:unknown}>(history:readonly T[]):T|undefined{
 for(let i=history.length-1;i>=0;i-=2){
  const response=history[i],request=history[i-1];
  if(response.role!=='assistant')return;
  if(response.mealRequest)return response;
  if(request?.role!=='user'||!cartReadRequest(request.content))return;
 }
}

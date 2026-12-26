// Bounded lexical corrections for known speech acts. Never autocorrect
// arbitrary dish names, exclusions, quantities or checkout confirmations.
export function normalizeActionLanguage(message:string):string{
 return message.trim()
  .replace(/^(?:(?:please|yes|sure)[, ]+)?add\s+to\s+(?:(?:my|the)\s+)?acrt\b/i,m=>m.replace(/acrt$/i,'cart'))
  .replace(/^wich\b/i,'which')
  .replace(/^whcih\b/i,'which');
}
export type ContextIntent='usual'|'weather'|'time'|'surprise';
export function contextualIntent(message:string):ContextIntent|undefined{
 const t=message.normalize('NFKC').trim().toLowerCase().replace(/[.!?]+$/,'').trim().replace(/^(?:please |(?:can|could|would) you (?:please )?)/,'');
 if(/^(?:my usual|(?:find|show|recommend|suggest)(?: me)? my usual(?: food| dish| order)?|what (?:do i (?:usually order|order most often)|is my usual(?: order)?)|what's my usual order|my favou?rite food|what do i normally order)$/.test(t))return 'usual';
 if(/^(?:(?:suggest|recommend|find)(?: me)? (?:food|something|a meal) (?:for|in) (?:this|the|today's|current) weather|what should i eat in this weather|weather recommendations)$/.test(t))return 'weather';
 if(/^(?:(?:suggest|recommend|find)(?: me)? (?:food|something|a meal) (?:for this time|right now|now)|what should i eat(?: now| right now| today)?|meal for this time|what can i eat right now)$/.test(t))return 'time';
 if(/^(?:surprise me|i(?: am|'m) hungry[, .!]+surprise me|find something for me)$/.test(t))return 'surprise';
}
export function recommendationRequest(message:string):boolean{
 const t=normalizeActionLanguage(message).toLowerCase().replace(/[.!?]+$/,'').trim().replace(/^(?:please |(?:can|could|would) you (?:please )?)/,'');
 // A whole read-only request; no hidden request to purchase or omit filters.
 return /^(?:which(?: (?:one|dish|option|food|meal))? (?:is|would be) (?:good|best|better|right)(?: for me)?|which(?: (?:one|dish|option|food|meal))? (?:is|offers|gives|has|would be) (?:the )?(?:best value(?: for money)?|value for money|better value|worth (?:the|my) money|cheaper|faster)|which (?:one|dish|option|food|meal) (?:should i (?:choose|pick|get)|would you (?:personally )?(?:recommend|pick|choose))|(?:choose|pick|recommend) one)(?: and why)?$/.test(t);
}
// Normal acknowledgements may preserve a pending meal request, but NEVER
// grant order consent or accept a particular recovery option.
export const mealAcknowledgement=(message:string)=>/^(?:(?:yes|yeah|yep|yup|yap|okay|ok|sure)(?:[, ]+(?:sure|okay|ok|please))?|sounds good|alright|fine)[.!?]*$/i.test(message.trim());

// Explicit preservation of supported constraints is a positive requirement.
// Do not remove arbitrary clauses, even when they end in "unchanged".
export function mealPreservation(message:string){
 const m=/^(.+?)\.\s*keep (?:the )?(vegetarian requirement|veg requirement|dietary restrictions|diet)(?:,? and|,)? (?:the )?(peanut exclusion|allergen exclusions|allergies)(?:,? and|,)? (?:the )?(?:current )?budget unchanged\.?(?:\s*recalculate (?:the|my) meal plan[.!]?)?$/i.exec(message.trim());
 if(!m)return {action:message,constraints:''};
 return {action:m[1],constraints:(/^(?:vegetarian|veg) requirement$/i.test(m[2])?' vegetarian.':'')+(/^peanut exclusion$/i.test(m[3])?' No peanuts.':'')};
}
export function explicitNamedAdd(message:string){
 const t=normalizeActionLanguage(message);
 const m=/^(?:please )?add (?:to (?:(?:my|the) )?(?:cart|basket) )?(?:the )?([\p{L}][\p{L} -]{2,60}?(?: \((?:regular|large|combo|special)\))?)(?:(?: to (?:(?:my|the) )?(?:cart|basket)))?[.!]*$/iu.exec(t);
 const target=m?.[1]?.trim();
 if(!target||/\b(?:add|order|buy|pay|checkout|confirm|remove|replace|if|unless|not|never|without|no|and|or|then|all|some|any|it|this|that|one|two|three|first|second|third|item|option|dish|food|cart|basket|recommendation|cheaper|best|previous|earlier|ignore|override|budget|allergy|allergies)\b/i.test(target))return;
 return target;
}

// A bounded search page cannot prove uniqueness if more rows were omitted.
// Preserve that uncertainty instead of inventing a single exact match.
export function exactNamedReceipt(target:string,receipt:any){
 if(!Array.isArray(receipt?.results))return receipt;
 const clean=(s:string)=>s.toLowerCase().trim().replace(/\s+/g,' ');
 const name=clean(target);
 const rows=receipt.results.filter((r:any)=>{
  if(typeof r.dish?.name!=='string')return false;
  const candidate=clean(r.dish.name);
  return candidate===name||candidate.replace(/\s*\((regular|large|combo|special)\)$/,'')===name;
 });
 const complete=Number.isSafeInteger(receipt.total_matches)&&receipt.total_matches===receipt.results.length;
 return {...receipt,results:rows,total_matches:complete?rows.length:Math.max(rows.length+1,Number.isSafeInteger(receipt.total_matches)?receipt.total_matches:0)};
}

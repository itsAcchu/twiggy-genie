// Bounded lexical corrections for known speech acts. Never autocorrect
// arbitrary dish names, exclusions, quantities or checkout confirmations.
export function normalizeActionLanguage(message:string):string{
 return message.trim()
  .replace(/^(?:(?:please|yes|sure)[, ]+)?add\s+to\s+(?:(?:my|the)\s+)?acrt\b/i,m=>m.replace(/acrt$/i,'cart'))
  .replace(/^wich\b/i,'which')
  .replace(/^whcih\b/i,'which');
}
export type CasualCatalogueIntent=
 |{kind:'cuisine';cuisine:string}
 |{kind:'nearby'}
 |{kind:'meal';period:'breakfast'|'lunch'|'dinner';maxPrice?:number};
const casualText=(message:string)=>message.normalize('NFKC').replace(/[’‘]/g,"'").trim().toLowerCase().replace(/[.!?]+$/,'').trim().replace(/^(?:bro|bhai|yaar|hey|dude)[, ]+/,'').replace(/\s+please$/,'');
// Fully consumed read-only speech acts. Recognize a supported catalogue
// cuisine, nearby scope or meal period without treating descriptors as names.
export function casualCatalogueIntent(message:string):CasualCatalogueIntent|undefined{
 const t=casualText(message);
 const cuisine=/^(?:(?:i(?: am|'m|m) (?:craving|in the mood for)|i feel like eating) (?:some |proper |authentic )?)(south indian|north indian|chinese|street food|biryani|seafood|desserts)(?: food| cuisine| dishes)?$/.exec(t);
 if(cuisine)return {kind:'cuisine',cuisine:cuisine[1]};
 if(/^(?:(?:any(?:thing)?|something) (?:good|nice|tasty)|(?:any|some) (?:good |nice )?(?:food|restaurants?|eateries)) (?:near|around|close(?:r)? to) (?:me|my (?:place|home|location|address))$/.test(t))return {kind:'nearby'};
 const meal=/^(?:suggest|recommend|find|show)(?: me)? (?:something|a meal|food)(?: (?:nice|good|tasty|filling))? for (breakfast|lunch|dinner)(?: (?:within|under|up to) (?:₹\s*|rs\.?\s*)?(\d{1,6}(?:\.\d{1,2})?)(?: rupees?)?)?$/.exec(t);
 if(meal){const maxPrice=meal[2]===undefined?undefined:Number(meal[2]);if(maxPrice!==undefined&&(maxPrice<=0||maxPrice>100000))return;return {kind:'meal',period:meal[1] as 'breakfast'|'lunch'|'dinner',...(maxPrice===undefined?{}:{maxPrice})};}
}
export type ContextIntent='usual'|'weather'|'time'|'surprise'|'value'|'mild'|CasualCatalogueIntent['kind'];
export function contextualIntent(message:string):ContextIntent|undefined{
 const t=message.normalize('NFKC').replace(/[’‘]/g,"'").trim().toLowerCase().replace(/[.!?]+$/,'').trim().replace(/^(?:please |(?:can|could|would) you (?:please )?)/,'');
 const casual=casualText(message);
 if(/^(?:show|find|suggest|recommend)(?: me)? (?:something|anything) (?:you (?:haven't|have not) (?:suggested|shown)(?: me)? before|new that (?:you )?haven't (?:suggested|shown) before)$/.test(t))return 'surprise';
 if(/^surprise me with something (?:that feels |that is |that's )?(?:worth the money|good value|value for money)$/.test(t))return 'surprise';
 const catalogue=casualCatalogueIntent(message);if(catalogue)return catalogue.kind;
 if(/^(?:(?:kuch|koi) (?:acch[ha]+|achh?a|badhiy?a|mast|tasty) (?:khane|khaane) (?:ko |ke liye )?(?:batao?|suggest karo|dikhao)|find (?:acch[ha]+|achh?a|badhiy?a|mast|tasty) (?:khane|khaane) (?:ko|ke liye))$/.test(casual))return 'time';
 if(/^(?:i(?: am|'m|m) (?:really )?(?:bored|tired|fed up) of eating (?:the same (?:thing|food|dishes)|the usual food)|i(?: am|'m|m) bored of (?:the same food|my usual food))$/.test(casual))return 'surprise';
 if(/^(?:(?:my )?salary (?:hasn't|has not) (?:come|arrived|been credited) yet|(?:it's|it is) (?:the )?end of the month|i(?: am|'m|m) on a tight budget)[, .]+(?:suggest |show me |give me )?(?:something|food|a meal) (?:affordable|cheap|budget[- ]friendly|not too expensive)$/.test(casual))return 'value';
 if(/^(?:my usual|(?:find|show|recommend|suggest)(?: me)? my usual(?: food| dish| order)?|what (?:do i (?:usually order|order most often)|is my usual(?: order)?)|what's my usual order|my favou?rite food|what do i normally order)$/.test(t))return 'usual';
 if(/^(?:(?:suggest|recommend|find)(?: me)? (?:food|something|a meal) (?:for|in) (?:this|the|today's|current) weather|what should i eat in this weather|weather recommendations)$/.test(t))return 'weather';
 if(/^(?:(?:suggest|recommend|find)(?: me)? (?:food|something|a meal) (?:for this time|right now|now)|what should i eat(?: now| right now| today)?|meal for this time|what can i eat right now)$/.test(t))return 'time';
 // Full utterances only. Constraints and action clauses must never be
 // stripped to make an open-ended request match.
 if(/^(?:i(?: am|'m) (?:really )?(?:hungry|starving)(?:[, ]+(?:but |and )?(?:confused about what to eat|not sure what to eat|(?:i )?(?:can't|cannot) decide what to eat|(?:i )?(?:don't|do not) know what to eat))?|(?:i(?: am|'m) )?(?:not sure|unsure|confused about) what (?:to eat|i should eat)|(?:i )?(?:can't|cannot) decide what to eat|(?:i )?(?:don't|do not) know what to eat|help me (?:choose|pick|decide on) (?:something to eat|a meal|food)|what (?:can|should) i have (?:to eat|for dinner|for lunch))$/.test(t))return 'time';
 if(/^(?:bro[, ]+)?i(?: am|'m|m) (?:really )?hungry(?:[, ]+but (?:idk|i don't know) what to eat)$/.test(t))return 'time';
 if(/^(?:nah|no)[, ]+(?:show|give) me something (?:else|different|new)$/.test(t))return 'surprise';
 if(/^(?:surprise me(?: again)?(?: with (?:something (?:different|new)|a dish|a meal))?|i(?: am|'m) hungry[, .!]+surprise me|find something for me)$/.test(t))return 'surprise';
 if(/^(?:(?:give|find|suggest|recommend|show)(?: me)? |i (?:want|need) )?(?:something|a meal|food) (?:filling|hearty|satisfying)[, ]+(?:but |and )?(?:not too (?:costly|expensive|pricey)|affordable|budget[- ]friendly)(?: please)?$/.test(t))return 'value';
 if(/^(?:not too spicy|not very spicy)(?: please)?$/.test(t))return 'mild';
 if(/^(?:(?:pick|find|suggest|recommend|give)(?: me)? something (?:tasty|good|delicious) that (?:won't|will not) (?:hurt my wallet|break the bank)|what(?:'s| is) (?:good|the best) value for mon(?:ey|y)(?: food)?|(?:give|find|suggest|recommend|show)(?: me)? (?:some )?(?:good )?value for mon(?:ey|y) (?:food|dishes|meals?|options?)|(?:give|find|suggest|recommend|show)(?: me)? (?:something|some food|a meal) (?:affordable|budget[- ]friendly))$/.test(t))return 'value';
 if(/^(?:(?:give|find|suggest|recommend|show)(?: me)? (?:something|a meal|food) (?:filling|hearty|satisfying)[, ]+(?:but )?(?:not too spicy|not spicy|mild|with mild spice)|(?:give|find|suggest|recommend|show)(?: me)? (?:something|a meal|food) (?:mild|not too spicy|not spicy))$/.test(t))return 'mild';
}
// These are ranking hints, not new budget limits or verified nutritional facts.
export type ContextMealHints={filling:boolean;affordable:boolean};
export function contextualMealHints(message:string,previous:readonly string[]=[]):ContextMealHints{
 const hints={filling:false,affordable:false};
 for(const turn of [...previous,message].reverse()){
  const intent=contextualIntent(turn);
  if(!intent||intent==='usual'||intent==='weather'||intent==='time'||intent==='cuisine'||intent==='nearby'||intent==='meal')break;
  hints.filling ||= /\b(?:filling|hearty|satisfying)\b/i.test(turn);
  hints.affordable ||= intent==='value'||intent==='surprise'&&/\b(?:worth the money|good value|value for money)\b/i.test(turn);
 }
 return hints;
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

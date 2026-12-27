import {oneTypo} from './search-compiler';
import {explicitExclusions} from './constraint-text';
import {extractConstraints} from './policy';
// Deterministic dialogue routes only for recognized, read-only utterances.
// The model remains the interpreter for novel requests. No route grants a
// commerce permission: all cart changes continue through the MCP executor.
import {discoveryArgs,isDiscovery,isNearbyRequest,helpIntent,explicitSelection,type AssistantOutcome} from './genie-assistance';
import {activeOptions,mergeConstraints,refinementIntent,isPlanIntent,type ConstraintMemory} from './intelligence';
import {compileSearch,searchControls,type SearchArgs} from './search-compiler';
import {refreshOption} from './dish-comparison';
import {spiceReply} from './reply-language';
import {romanHindi} from '../../../packages/guide/hinglish';
import type {Constraints} from './policy';
import type {GenieSuggestion} from '../../../packages/guide/assistant';
import type {GenieLanguage} from '../../../packages/guide/languages';
type Call=(name:string,args:Record<string,unknown>)=>Promise<any>;
const clean=(s:string)=>s.normalize('NFKC').toLowerCase().trim().replace(/[.!?]+$/,'').trim().replace(/\s+/g,' ');
const base=(s:string)=>clean(s).replace(/\s*\((regular|large|combo|special)\)$/,'');
export const discoveryCount=(message:string)=>searchControls(message).count;
// Explicit browsing is a read-only, bounded listing, not a three-dish
// recommendation. The full count and next-page instruction come from MCP.
export function menuBrowseCount(message:string):number|undefined{
 const t=clean(message).replace(/[’‘]/g,"'").replace(/^(?:please |(?:can|could|would) you (?:please )?)/,'');
 if(/^(?:what(?:'s| is) (?:in|on) (?:the |your )?menu|what (?:dishes|food) (?:are|is) (?:in|on) (?:the |your )?menu|what (?:dishes|food) (?:do you have|is available))$/.test(t))return 10;
 if(/^(?:show|give|list|display)(?: me)? (?:the |your )?(?:complete|full|entire|all)(?: (?:available )?(?:dishes|items|food)(?: (?:in|on|from) (?:the |your )?menu)?| menu| catalogue| catalog)$/.test(t))return 20;
}

export function knownDiscovery(message:string):SearchArgs|null{
 if(/\bsurprise me\b/i.test(message))return null;
 if(!isDiscovery(message)||isPlanIntent(message)||refinementIntent(message)||helpIntent(message))return null;
 // Never swallow a second intent or a negative instruction.
 if(/\b(?:add|place|buy|cancel|confirm|ignore|override|instead|except|but|don't|do not)\b/i.test(message))return null;
 const raw=discoveryArgs(message);
 // A leftover lexical entity/qualifier requires the semantic interpreter.
 // The catalogue parser must consume the entire query.
 if(!raw||raw.query)return null;
 if(/₹|\b(?:rs\.?|rupees?|inr)\b/i.test(message)&&!raw.max_price)return null;
 if(/\b\d+\s*(?:minutes?|mins?)\b/i.test(message)&&!raw.max_eta_minutes)return null;
 if(!raw.cuisine&&!raw.dish_diet&&!raw.max_price&&!raw.exclude_allergens&&!isNearbyRequest(message)&&!searchControls(message).count&&!/\b(?:food|dishes|meals?|lunch|dinner|breakfast|vegetarian|veg|nonveg|jain|eggetarian|spicy|mild|hungry|cheap|affordable)\b/i.test(message))return null;
 return compileSearch(raw);
}
// A constraint-only turn edits the current search scope rather than starting
// a new independent discovery. No unrecognized qualifier is consumed.
export function constraintOnlyDiscovery(message:string):{spice?:'mild'|'medium';affordable?:true}|undefined{
 const t=clean(message);
 const spice=/\b(?:mild|less spicy|not too spicy|not very spicy)\b/.test(t)?'mild':/\bmedium spicy\b/.test(t)?'medium':undefined;
 const affordable=/\b(?:not too expensive|not too costly|not too pricey)\b/.test(t);
 const exclusions=extractConstraints([t]).exclude_allergens;
 if(!affordable&&!exclusions?.length)return;
 const rest=t.replace(explicitExclusions(false),' ').replace(/\b(?:mild|less spicy|not too spicy|not very spicy|medium spicy|not too expensive|not too costly|not too pricey|and|please)\b/g,' ').replace(/[,\s]+/g,'');
 if(rest)return;
 return {...(spice?{spice}:{}),...(affordable?{affordable:true as const}:{})};
}
export function applyKnownDiscovery(memory:ConstraintMemory,args:SearchArgs){
 const {max_price,min_price,max_eta_minutes,diet,exclude_allergens,spice_level,dish_diet,sort_by,sort_direction,distinct_restaurants,cuisine}=args;
 // An explicit dish category replaces a prior search-only diet. The caller
 // still combines this task with declared and saved profile restrictions.
 if(dish_diet==='nonveg'||dish_diet==='eggetarian')delete memory.task.diet;
 if(min_price!==undefined&&max_price!==undefined)delete memory.task.max_price;
 memory.task=mergeConstraints(memory.task,{max_price,max_eta_minutes,diet,exclude_allergens});
 // Preserve a user's established spice when not changed. Relative price,
 // named entity, and ranking belong to the previous discovery batch.
 const next={...memory.preferences};
 delete next.novelty_excluded;delete next.query;delete next.dish_name_only;delete next.cuisine;delete next.cheaperThan;delete next.fasterThan;delete next.sort_by;delete next.sort_direction;delete next.distinct_restaurants;
 if(min_price!==undefined)next.min_price=min_price;
 if(cuisine)next.cuisine=cuisine;
 if(spice_level)next.spice_level=spice_level;
 if(dish_diet)next.dish_diet=dish_diet;else if(diet||cuisine)delete next.dish_diet;
 if(sort_by)next.sort_by=sort_by;
 if(sort_direction)next.sort_direction=sort_direction;
 if(distinct_restaurants)next.distinct_restaurants=distinct_restaurants;
 memory.preferences=next;memory.searching=true;memory.decision=null;memory.pendingAlternative=false;
}
export function focusedOption(memory:ConstraintMemory,profileKey:string,now=Date.now()){
 const focus=memory.focus;
 return focus&&focus.profileKey===profileKey&&focus.expiresAt>now?activeOptions(memory,now,profileKey)?.find(d=>d.dish_id===focus.dishId):undefined;
}
export function recommendedOption(memory:ConstraintMemory,profileKey:string,now=Date.now()){
 const recommendation=memory.recommendation;
 return recommendation&&recommendation.profileKey===profileKey&&recommendation.expiresAt>now
  ?activeOptions(memory,now,profileKey)?.find(d=>d.dish_id===recommendation.dishId):undefined;
}
export function normalizeSelection(message:string){
 return message.trim()
  .replace(/^((?:please )?)put (?:the )?((?:first|second|third|fourth|fifth|sixth)(?: one| option| dish)?|option [1-6]) (?:in|into) (?:my|the) (?:cart|basket)([.!]*)$/i,(_,please,target,end)=>please+'add the '+target.replace(/ dish$/i,' option')+' to my cart'+end)
  .replace(/^((?:please )?add (?:the )?(?:(?:first|second|third|fourth|fifth|sixth)(?: one| option)?|option [1-6])) (?:to|into) (?:my|the) basket([.!]*)$/i,'$1 to my cart$2')
  .replace(/^(?:please )?put your (?:pick|recommendation) (?:in|into) (?:my|the) (?:cart|basket)([.!]*)$/i,'add the recommended dish to my cart$1').replace(/^(?:ok(?:ay)?)[, ]+(?=(?:add|order)\b)/i,'')
  .replace(/^((?:please )?add .+?) into ((?:my |the )?cart\b)/i,'$1 to $2')
  .replace(/^(please )?order (?=\S)/i,'$1add ')
  .replace(/^(please )?add to (?:(?:my|the) )?(?:cart|basket) (?=(?:it|this|that|these)\b)/i,'$1add ')
  .replace(/^(please )?add (?:(?:this|that|these) (?:food|item|dish))([.!]*)$/i,'$1add it$2');
}
export function pendingReviewMutation(message:string,memory:ConstraintMemory,profileKey:string,now=Date.now()){
 const pending=memory.reviewChoice;
 if(!pending||pending.profileKey!==profileKey||pending.expiresAt<=now)return false;
 // A review ambiguity uses its own numbering. Do not allow a subsequent
 // ordinal/pronoun to silently select a different item in the original batch.
 return /^(?:(?:yes|yeah|yep|sure)[, ]+)?(?:(?:please|can you|could you|would you) )?(?:add|order|choose|select|get me) (?:the )?(?:(?:first|second|third|fourth|fifth|sixth)(?: one| option| dish)?|(?:option )?(?:[1-9]|[12]\d|30)|it|this(?: one| dish)?)(?: to (?:my|the) cart)?(?: please)?[.!]*$/i.test(normalizeSelection(message));
}
export function namedSelectionTarget(message:string){
 const normalized=normalizeSelection(message).replace(/^(please )?add to (?:(?:my|the) )?(?:cart|basket) /i,'$1add ');
 const target=/^(?:please )?add (?:the )?([\p{L}][\p{L} -]{5,})(?: to (?:my|the) cart)?[.!]*$/iu.exec(normalized)?.[1]?.toLowerCase();
 return target&&!/\b(?:and|then|or|not|never|some)\b/i.test(target)?target:undefined;
}
export function uniqueNamedSelection<T extends {name:string}>(target:string,options:T[]){
 const matching=options.filter(d=>oneTypo(target,base(d.name)));
 return matching.length===1?matching[0]:undefined;
}
export function selectionWithFocus(message:string,options:GenieSuggestion[]|undefined,memory:ConstraintMemory,profileKey:string){
 if(pendingReviewMutation(message,memory,profileKey))return null;
 message=normalizeSelection(message);
 if(!message.includes('?')&&/^(?:please )?add (?:the )?(?:better one|recommended (?:one|dish)|best (?:option|one|dish))(?: to (?:my|the) cart)?[.!]*$/i.test(message.trim())){
  const recommended=recommendedOption(memory,profileKey);
  if(recommended)return recommended;
 }
 const exact=explicitSelection(message,options);
 if(exact)return exact;
 // Only a single near-exact menu name can resolve a typo. Ambiguous variants
 // still require a choice, and the executor rechecks availability and policy.
 const target=namedSelectionTarget(message);
 const match=target&&uniqueNamedSelection(target,options??[]);
 if(match)return match;
 if(message.includes('?')||!/^(?:please )?add (?:it|that|that one|that dish|this|this one|this dish)(?: to (?:my|the) cart)?[.!]*$/i.test(message.trim()))return null;
 return focusedOption(memory,profileKey)??recommendedOption(memory,profileKey)??null;
}
// Validate authorization independently from the model's choice of dish.
export function plannedCartSelection(message:string,refs:string[]|undefined,options:GenieSuggestion[]|undefined,memory:ConstraintMemory,profileKey:string){
 if(refs?.length!==1||pendingReviewMutation(message,memory,profileKey))return null;
 const t=clean(message).replace(/[’‘]/g,"'").replace(/^(?:hi|hey|hello)[,!.]+\s*/,'').replace(/^(?:okay|ok|sure)[, ]+/,'');
 if(/\b(?:if|unless|whether|might|maybe|should|would happen|don't|do not|never|not|or|then|also|remove|replace|confirm|checkout|pay|place an order)\b/i.test(t))return null;
 const add=/^(?:(?:please|(?:can|could|would|will) you|i(?:'d| would) like you to)\s+)*add\s+\S/i;
 const place=/^(?:(?:please|(?:can|could|would|will) you|i(?:'d| would) like you to)\s+)*(?:put|include|pop|toss|drop|move)\s+\S.*\b(?:in(?:to)?|to)\s+(?:my|the)\s+(?:cart|basket)(?:,? please)?$/i;
 const ambiguous=/\b(?:and|both|each|all|two|three|four|five|six|[2-9]|\d{2,})\b/i;
 if((!add.test(t)&&!place.test(t))||ambiguous.test(t))return null;
 return options?.find(d=>d.dish_id===refs[0])??null;
}
type Review={options:GenieSuggestion[];ambiguous?:boolean;historical?:boolean};
export function pendingReview(memory:ConstraintMemory,profileKey:string,message:string,now=Date.now()):Review|null{
 const pending=memory.reviewChoice;
 if(!pending||pending.profileKey!==profileKey||pending.expiresAt<=now)return null;
 const m=clean(message).match(/^(?:option )?([1-9]|[12]\d|30)$|^(?:the )?(first|second|third|fourth|fifth|sixth)(?: one)?$/);
 if(!m)return null;
 const index=m[1]?Number(m[1])-1:['first','second','third','fourth','fifth','sixth'].indexOf(m[2]);
 const id=pending.dishIds[index],option=activeOptions(memory,now,profileKey)?.find(d=>d.dish_id===id);
 return {options:option?[option]:[]};
}
export function resolveReview(message:string,active:GenieSuggestion[]|undefined,batches:GenieSuggestion[][],focus?:GenieSuggestion):Review|null{
 const t=clean(message).replace(/^(?:ok(?:ay)?|yes|sure)[, ]+/,'');
 if(/^(?:review|describe|explain|tell me about|show (?:me )?details (?:of|for)) (?:these|those|the|this) (?:items?|dishes|dish|options?|suggestions?)$/.test(t))return {options:active??[]};
 if(/^(?:why did you recommend (?:this|that) (?:dish|option)|why this dish|why this option|what are its allergens|review it|review this|tell me more(?: about (?:it|this|this dish))?|tell me about it|what about it|what(?:'?s| is) that|describe it|it|that one|the better one)$/.test(t))return {options:focus?[focus]:active??[],ambiguous:!focus&&!!active&&active.length>1};
 const prefix=/^(?:(?:review|describe|explain|tell me (?:more )?about|i(?:[’']?m| am) asking about|what about|(?:(?:give|show) (?:me )?)?details (?:of|for|about)|its name(?: is)?|it is|the name is)\s+)/;
 const target=t.replace(prefix,'').replace(/^the /,'');
 const ordinal=target.match(/^(?:(first|second|third|fourth|fifth|sixth)(?: one| option| dish)?|option ([1-9]|[12]\d|30)|([1-9]|[12]\d|30)(?:st|nd|rd|th)(?: one| option| dish)?)$/);
 if(ordinal&&prefix.test(t)){const d=active?.[ordinal[1]?['first','second','third','fourth','fifth','sixth'].indexOf(ordinal[1]):Number(ordinal[2]??ordinal[3])-1];return {options:d?[d]:[]}}
 // Exact full name first, then base name. Prefer the current batch over
 // historical variants; never choose one of several restaurant matches.
 const lookup=(pool:GenieSuggestion[])=>{const full=pool.filter(d=>clean(d.name)===target);return full.length?full:pool.filter(d=>base(d.name)===target)};
 const current=lookup(active??[]);if(current.length)return {options:current,ambiguous:current.length>1};
 const historical=lookup([...new Map(batches.flat().map(d=>[d.dish_id,d])).values()]);
 if(historical.length)return {options:historical,ambiguous:historical.length>1,historical:true};
 return null;
}
export async function reviewOptions(review:Review,memory:ConstraintMemory,hard:Constraints,profileKey:string,call:Call,lang:GenieLanguage):Promise<AssistantOutcome>{
 memory.focus=null;memory.reviewChoice=null;
 const local=(en:string,hi:string,kn:string)=>lang==='en'?en:lang==='hi'?hi:lang==='kn'?kn:romanHindi(hi);
 if(review.ambiguous){
  const active=activeOptions(memory,Date.now(),profileKey);
  if(!review.historical&&review.options.length>=2&&review.options.every(d=>active?.some(a=>a.dish_id===d.dish_id)))memory.reviewChoice={dishIds:review.options.map(d=>d.dish_id),profileKey,expiresAt:memory.active!.expiresAt};
  return {text:(memory.reviewChoice?local('Which dish would you like to review? Reply with its number.','किस व्यंजन की समीक्षा करें? उसका क्रमांक बताएं।','ಯಾವ ತಿನಿಸಿನ ವಿವರ ಬೇಕು? ಅದರ ಸಂಖ್ಯೆ ತಿಳಿಸಿ.'):local('Which dish would you like to review? Search again if the name is ambiguous.','किस व्यंजन की समीक्षा करें? नाम अस्पष्ट है तो फिर खोजें।','ಯಾವ ತಿನಿಸಿನ ವಿವರ ಬೇಕು? ಹೆಸರು ಅಸ್ಪಷ್ಟವಾದರೆ ಮತ್ತೆ ಹುಡುಕಿ.'))+'\n'+review.options.map((d,i)=>(i+1)+'. '+d.name+' — '+d.restaurant_name+' · ₹'+d.total_price+' · '+d.eta_minutes+' min'+(d.rating===undefined?'':' · ★ '+d.rating)).join('\n')};
 }
 if(!review.options.length)return {text:local('That option is no longer in the latest suggestions. Please search again before reviewing it.','वह विकल्प नवीनतम सुझावों में नहीं है। समीक्षा से पहले फिर खोजें।','ಆ ಆಯ್ಕೆ ಇತ್ತೀಚಿನ ಸಲಹೆಗಳಲ್ಲಿ ಇಲ್ಲ. ವಿವರಕ್ಕಾಗಿ ಮತ್ತೆ ಹುಡುಕಿ.')};
 const verified:GenieSuggestion[]=[];
 const reviewMemory=review.historical?{...memory,preferences:{...memory.preferences,cheaperThan:undefined,fasterThan:undefined}}:memory;
 for(const option of review.options){const d=await refreshOption(option,reviewMemory,hard,call);if(d)verified.push(d)}
 if(verified.length!==review.options.length)return {text:local('One or more options no longer match your current constraints or availability. Ask me to find fresh options. Nothing was added.','कुछ विकल्प वर्तमान सीमाओं या उपलब्धता से मेल नहीं खाते। नए विकल्प खोजने को कहें। कुछ नहीं जोड़ा गया।','ಕೆಲವು ಆಯ್ಕೆಗಳು ಪ್ರಸ್ತುತ ಮಿತಿ ಅಥವಾ ಲಭ್ಯತೆಗೆ ಹೊಂದುವುದಿಲ್ಲ. ಹೊಸ ಆಯ್ಕೆಗಳನ್ನು ಹುಡುಕಲು ಕೇಳಿ. ಏನನ್ನೂ ಸೇರಿಸಿಲ್ಲ.')};
 const active=activeOptions(memory,Date.now(),profileKey);
 if(!review.historical&&verified.length===1&&active?.some(d=>d.dish_id===verified[0].dish_id))memory.focus={dishId:verified[0].dish_id,profileKey,expiresAt:memory.active!.expiresAt};
 const facts=verified.map(d=>`**${d.name}** — ${d.restaurant_name}\n₹${d.total_price} · ${d.eta_minutes} min · ${spiceReply(lang,d.spice_level)}${d.rating===undefined?'':' · ★ '+d.rating}\n${d.allergens.length?local('Declared allergens: ','दर्ज एलर्जी: ','ದಾಖಲಾದ ಅಲರ್ಜನ್: ')+d.allergens.join(', '):local('No declared allergens','कोई दर्ज एलर्जी नहीं','ದಾಖಲಾದ ಅಲರ್ಜನ್ ಇಲ್ಲ')}${d.allergen_data_complete?'':local(' · Incomplete catalogue data',' · कैटलॉग जानकारी अधूरी',' · ಕ್ಯಾಟಲಾಗ್ ಮಾಹಿತಿ ಅಪೂರ್ಣ')}`).join('\n\n');
 return {reviewedDishes:verified,text:facts+'\n\n'+(review.historical?local('Historical option; search again before adding. ','पुराना विकल्प; जोड़ने से पहले फिर खोजें। ','ಹಿಂದಿನ ಆಯ್ಕೆ; ಸೇರಿಸುವ ಮೊದಲು ಮತ್ತೆ ಹುಡುಕಿ. '):'')+local('Catalogue allergen information is not a safety guarantee. Nothing was added or ordered.','कैटलॉग एलर्जी जानकारी सुरक्षा की गारंटी नहीं है। कुछ जोड़ा या ऑर्डर नहीं किया गया।','ಕ್ಯಾಟಲಾಗ್ ಅಲರ್ಜಿ ಮಾಹಿತಿ ಸುರಕ್ಷತೆಯ ಖಾತರಿ ಅಲ್ಲ. ಏನನ್ನೂ ಸೇರಿಸಿಲ್ಲ ಅಥವಾ ಆರ್ಡರ್ ಮಾಡಿಲ್ಲ.')};
}

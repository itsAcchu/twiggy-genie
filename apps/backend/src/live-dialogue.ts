import {deliveryEdit,contextualBudgetEdit,applyBudgetEdit} from './constraint-refinement';
import {namedDishDiscovery} from './catalog-order';
import {mergeConstraints,offerDecision,spiceFollowup,cheaperFollowup,quantityFollowup,type ConstraintMemory,type PendingDecision} from './intelligence';
import {entityQuery,explicitEntity,requestedBrowseCity,requestsNonveg,requestsEggCategory,searchControls,stripEggCategory,verifiedConstraints} from './search-compiler';
import {extractConstraints} from './policy';
import type {LlmPlan} from './llm-orchestrator';
import type {GenieSuggestion} from '../../../packages/guide/assistant';
import type {GenieLanguage} from '../../../packages/guide/languages';
import {romanHindi} from '../../../packages/guide/hinglish';
import {groupQuestion} from './group-clarification';
type Field='clarify_constraint'|'clarify_spice'|'clarify_eta'|'clarify_cuisine'|'clarify_budget'|'clarify_change'|'clarify_group';
export const clarification=(d:PendingDecision|undefined):d is PendingDecision&{kind:Field}=>Boolean(d?.kind.startsWith('clarify_'));
const clean=(s:string)=>s.toLowerCase().trim().replace(/[.!?]+$/,'').trim();
export const searchYes=(s:string)=>/^(?:yes|y|yes please|sure|okay|ok|yep|yap|yeah|(?:yep|yap|yeah|yes)[ ,]+sure|haan|ha|haan ji|हाँ|हां|हाँ जी|ಹೌದು)$/.test(clean(s));
const spiceValues={mild:'mild',medium:'medium','medium spice':'medium',hot:'hot',spicy:'hot','extra hot':'extra_hot','extra_hot':'extra_hot','less spicy':'mild','not spicy':'mild','any spice':'any','any spice level':'any','any':'any'} as const;
const spiceValue=(s:string)=>{const key=clean(s);return Object.hasOwn(spiceValues,key)?spiceValues[key as keyof typeof spiceValues]:undefined};
export const anySpice=(s:string)=>/\b(?:any spice(?: level)?|any level of spice|no spice preference|spice (?:does not|doesn't) matter|(?:ignore|drop|clear|remove) (?:the |my )?spice(?: level| filter| preference)?)\b/i.test(s);
export const dropSearchPrice=(s:string)=>/\b(?:don['’]?t care (?:about )?(?:the )?price|price (?:doesn['’]?t|does not) matter|(?:ignore|remove|drop|clear) (?:the |my )?(?:(?:search|chat|price) limit|price filter|cheaper(?: than before)? (?:filter|requirement)))\b/i.test(s);

export function applySearchPlan(memory:ConstraintMemory,plan:LlmPlan,message:string,previous?:GenieSuggestion[]){
 const prefs=memory.preferences;
 const browseCity=requestedBrowseCity(message);
 if(browseCity&&browseCity!==prefs.browse_city){
  prefs.browse_city=browseCity;
  delete prefs.cheaperThan;
  delete prefs.fasterThan;
  delete prefs.query;
  delete prefs.novelty_excluded;
  delete prefs.dish_name_only;
  delete prefs.cuisine;
 }
 if(dropSearchPrice(message)){
  delete prefs.cheaperThan;
  delete prefs.min_price;
  delete memory.task.max_price;
 }

 const quantity=quantityFollowup(message);
 if(quantity!==undefined){
  prefs.quantity=quantity;
  return;
 }
 const controls=searchControls(message);
 const constraints=verifiedConstraints(message,extractConstraints([controls.rest]),plan.constraints??{});
 if(controls.maxPrice!==undefined){
  constraints.max_price=Math.min(controls.maxPrice,extractConstraints([controls.rest]).max_price??Infinity);
  delete memory.task.max_price;
  delete prefs.cheaperThan;
  prefs.min_price=controls.minPrice;
 }
 memory.originalBudget??=constraints.max_price;
 const nonveg=requestsNonveg(message);
 const category=requestsEggCategory(controls.rest)?'eggetarian':nonveg?'nonveg':undefined;
 if(category){
  const changed=prefs.dish_diet!==category;
  prefs.dish_diet=category;
  delete memory.task.diet;
  delete constraints.diet;
  if(changed){delete prefs.query;delete prefs.dish_name_only;delete prefs.cuisine;}
 }else if(extractConstraints([message]).diet){
  delete prefs.dish_diet;
 }

 const named=namedDishDiscovery(message);
 const proposedQuery=typeof plan.query==='string'?searchControls(plan.query).rest:plan.query;
 const lexicalQuery=category==='eggetarian'&&typeof proposedQuery==='string'?stripEggCategory(proposedQuery):proposedQuery;
 const q=named??explicitEntity(lexicalQuery,controls.rest),c=explicitEntity(plan.cuisine,controls.rest);
 // A named target starts a new catalogue scope. Saved and declared diet
 // protections still apply independently of the old result category.
 if(!category&&!plan.other&&(q||c))delete prefs.dish_diet;
 if(q){delete prefs.novelty_excluded;prefs.query=q;delete prefs.cuisine;if(named)prefs.dish_name_only=true;else delete prefs.dish_name_only}
 if(c&&!named){delete prefs.novelty_excluded;prefs.cuisine=c;delete prefs.query;delete prefs.dish_name_only}

 if(anySpice(message))delete prefs.spice_level;
 else {
  const explicit=spiceFollowup(message)??(/\b(?:extra hot|very spicy)\b/i.test(message)?'extra_hot':/\b(?:less spicy|not spicy|mild)\b/i.test(message)?'mild':/\bmedium (?:spicy|spice)\b/i.test(message)?'medium':/\b(?:spicy|hot spice|hot (?:(?:vegetarian|veggie|veg|jain|nonveg) )?(?:food|dishes|dish|meals?|options|choices))\b/i.test(message)?'hot':undefined);
  if(explicit||plan.spice&&/\b(?:heat|spic(?:e|y|ier)|teekha|tikha|mild)\b/i.test(message)&&(!category||!prefs.spice_level))prefs.spice_level=explicit??plan.spice;
 }
 if(controls.sortBy){prefs.sort_by=controls.sortBy;prefs.sort_direction=controls.sortDirection;}
 else if(plan.sort&& (plan.sort!=='distance'||/\b(?:nearest|nearby|closest|near me|distance)\b/i.test(message))){prefs.sort_by=plan.sort;delete prefs.sort_direction;}
 if(plan.quantity&&(!controls.count||/\b(?:portions?|servings?)\b/i.test(message)))prefs.quantity=plan.quantity;
 if(!controls.sortBy&&!dropSearchPrice(message)&&(plan.cheaper||cheaperFollowup(message))){prefs.sort_by='price';delete prefs.sort_direction;if(previous?.length)prefs.cheaperThan=Math.min(prefs.cheaperThan??Infinity,...previous.map(d=>d.total_price))}
 if(plan.faster&&previous?.length)prefs.fasterThan=Math.min(prefs.fasterThan??Infinity,...previous.map(d=>d.eta_minutes));
 if(plan.faster&&!controls.sortBy){prefs.sort_by='eta';delete prefs.sort_direction;}
 memory.task=mergeConstraints(memory.task,constraints);
}
export type Resolution='search'|'ask'|'declined'|'other';
// Only interpret short slot answers in the context of a persisted question.
// A bare affirmative never chooses a field or authorizes checkout.
export function resolveClarification(memory:ConstraintMemory,decision:PendingDecision,message:string,profileKey:string):Resolution{
 if(!clarification(decision)||decision.kind==='clarify_group'||decision.profileKey!==profileKey||decision.expiresAt<=Date.now())return 'other';
 const t=clean(message);
 if(/^(?:no|not now|cancel|नहीं|ಇಲ್ಲ)$/.test(t)){memory.decision=null;return 'declined'}
 const spice=spiceValue(message)??spiceFollowup(message);
 const chosen=/^(?:spice|spice level|heat|spiciness)$/.test(t)?'clarify_spice':/^(?:delivery|delivery time|eta|time|delivery window)$/.test(t)?'clarify_eta':/^(?:cuisine|dish|food type|dish type)$/.test(t)?'clarify_cuisine':decision.kind==='clarify_change'&&/^(?:budget|price|cost|spending limit)$/.test(t)?'clarify_budget':undefined;
 if(chosen){offerDecision(memory,profileKey,chosen);return 'ask'}
 if(spice&&(decision.kind==='clarify_spice'||(decision.kind==='clarify_constraint'||decision.kind==='clarify_change')&&spice!=='any')){if(spice==='any')delete memory.preferences.spice_level;else memory.preferences.spice_level=spice;memory.decision=null;return 'search'}
 if(decision.kind==='clarify_eta'||decision.kind==='clarify_constraint'||decision.kind==='clarify_change'){
  const eta=deliveryEdit(message,true)??NaN;if(eta>=1&&eta<=180){memory.task={...memory.task,max_eta_minutes:eta};delete memory.preferences.fasterThan;memory.decision=null;return 'search'}
 }
 if(decision.kind==='clarify_budget'){
  const amount=contextualBudgetEdit(message,true);if(amount!==undefined){applyBudgetEdit(memory,amount);return 'search'}
 }
 if(decision.kind==='clarify_cuisine'){
  if(/^(?:any|any cuisine|any dish|no preference|you choose|your choice|surprise me)$/.test(t)){delete memory.preferences.query;delete memory.preferences.cuisine;delete memory.preferences.dish_name_only;memory.decision=null;return 'search'}
  // Only known cuisine labels, or explicitly labelled dish names. Unclear
  // free text and compound commands stay with the normal planner.
  const cuisine=t.match(/^(?:(?:cuisine|food style)(?: is|:)? )?(north indian|south indian|chinese|indian|punjabi|italian|continental|bengali|gujarati|rajasthani|maharashtrian|andhra|kerala|mexican|thai)$/)?.[1];
  const dish=t.match(/^(?:dish|dish name)(?: is|:)? ([\p{L}][\p{L} -]{1,60})$/u)?.[1];
  if(cuisine){memory.preferences.cuisine=cuisine;delete memory.preferences.query;delete memory.preferences.dish_name_only;memory.decision=null;return 'search'}
  if(dish&&entityQuery(dish)&&!/\b(?:and|or|without|no|avoid|add|order|confirm|cancel|remove|checkout|buy|pay|allergic|except|but)\b/.test(dish)){memory.preferences.query=dish;memory.preferences.dish_name_only=true;delete memory.preferences.cuisine;memory.decision=null;return 'search'}
 }
 if(searchYes(message)||/^(?:any|not sure|i don't know|i am not sure|i'm not sure)$/.test(t))return 'ask';
 return 'other';
}
// Exact localized clarification contract is the safe fallback if the LLM cannot
// express the pending decision. It cannot propose loosening diet/allergen limits.
export function clarificationFacts(d:PendingDecision){
 if(d.kind==='clarify_group')return {kind:d.kind,people:d.groupPeople??null,dietKnown:!!d.groupDietKnown,allergiesKnown:!!d.groupAllergiesKnown,unverifiedIngredient:!!d.groupBlocked,authorization:'search only',immutable:['saved diet','saved allergens','saved budget']};
 return {kind:d.kind,allowedFields:['spice','delivery time','cuisine or dish',...(d.kind==='clarify_change'||d.kind==='clarify_budget'?['budget']:[])],allowedSpice:['mild','medium','hot','extra hot','any'],etaRange:[1,180],authorization:'search only',immutable:['diet','allergens',...(d.kind==='clarify_change'||d.kind==='clarify_budget'?['saved budget']:['budget'])]};
}
export function clarificationQuestion(d:PendingDecision,lang:GenieLanguage){
 if(d.kind==='clarify_group')return groupQuestion(d,lang);
 if(d.kind==='clarify_change')return lang==='en'?'What would you like to change: spice, delivery time, dish/cuisine, or chat budget?':lang==='hi'?'क्या बदलना चाहेंगे: तीखापन, डिलीवरी समय, व्यंजन या चैट बजट?':lang==='kn'?'ಏನು ಬದಲಾಯಿಸಲು ಬಯಸುತ್ತೀರಿ: ಖಾರ, ವಿತರಣಾ ಸಮಯ, ತಿನಿಸು ಅಥವಾ ಚಾಟ್ ಬಜೆಟ್?':romanHindi('क्या बदलना चाहेंगे: तीखापन, डिलीवरी समय, व्यंजन या चैट बजट?');
 if(d.kind==='clarify_budget')return lang==='en'?'What total budget in rupees, including delivery, should I use? Your saved spending cap still applies.':lang==='hi'?'डिलीवरी सहित कुल बजट कितने रुपये रखें? आपकी सहेजी हुई खर्च सीमा लागू रहेगी।':lang==='kn'?'ವಿತರಣೆ ಸೇರಿ ಒಟ್ಟು ಬಜೆಟ್ ಎಷ್ಟು ರೂಪಾಯಿ? ಉಳಿಸಿದ ವೆಚ್ಚದ ಮಿತಿ ಅನ್ವಯಿಸುತ್ತದೆ.':romanHindi('डिलीवरी सहित कुल बजट कितने रुपये रखें? आपकी सहेजी हुई खर्च सीमा लागू रहेगी।');
 const i=d.kind==='clarify_spice'?1:d.kind==='clarify_eta'?2:d.kind==='clarify_cuisine'?3:0;
 const en=['Which search preference should change: spice, delivery time, or cuisine/dish?','Which spice level: mild, medium, hot, extra hot, or any?','What delivery limit in minutes would you like?','Which cuisine or dish would you like, or any cuisine?'][i];
 const hi=['कौन सी खोज पसंद बदलें: तीखापन, डिलीवरी समय या व्यंजन?','कितना तीखा खाना चाहिए: हल्का, मध्यम, तीखा, बहुत तीखा या कोई भी?','डिलीवरी के लिए कितने मिनट चाहिए?','कौन सा व्यंजन चाहिए या कोई भी?'][i];
 const kn=['ಯಾವ ಹುಡುಕಾಟದ ಆದ್ಯತೆಯನ್ನು ಬದಲಿಸಬೇಕು: ಖಾರ, ವಿತರಣಾ ಸಮಯ ಅಥವಾ ತಿನಿಸು?','ಯಾವ ಖಾರದ ಮಟ್ಟ ಬೇಕು: ಸೌಮ್ಯ, ಮಧ್ಯಮ, ಖಾರ, ಅತಿ ಖಾರ ಅಥವಾ ಯಾವುದಾದರೂ?','ವಿತರಣೆಗೆ ಎಷ್ಟು ನಿಮಿಷ ಬೇಕು?','ಯಾವ ತಿನಿಸು ಬೇಕು ಅಥವಾ ಯಾವುದಾದರೂ?'][i];
 return lang==='en'?en:lang==='hi'?hi:lang==='kn'?kn:romanHindi(hi);
}

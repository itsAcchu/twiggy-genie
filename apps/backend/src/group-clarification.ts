import {mergeConstraints,pendingDecision,type ConstraintMemory,type PendingDecision} from './intelligence';
import {normalizeAllergens,type Constraints} from './policy';
import {explicitExclusions,splitExclusions} from './constraint-text';
import {unsupportedExclusion} from './genie-assistance';
import {localCopy} from './constraint-refinement';
import type {GenieLanguage} from '../../../packages/guide/languages';
const clean=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ');
const cardinal:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6};
// These are complete group introductions, not a substring trigger on "friends".
const intro=/^(?:(?:i(?:'m| am) (?:ordering|buying food|planning (?:a )?meal)|we(?:'re| are) (?:ordering|having (?:a )?meal)|(?:please )?(?:find|suggest|recommend|plan|order)(?: me)? (?:food|a meal|dinner|lunch)?\s*) (?:for (?:my |our |the |a )?(?:friends?|family|guests?|group|colleagues?|team|partner|someone else)|for everyone)|(?:make|find) (?:it|something) suitable for everyone)(?:\s*[,;:]\s*|\s+|$)/;
const invite=/^(?:my|our) (?:friends?|guests?|family) (?:is|are) (?:coming|joining(?: us)?)(?: (?:over|for dinner|for lunch))?(?:\s*[,;:]\s*|$)/;
const guestIntro=/^(?:my|our) (?:friend|guest|family member) (?:only eats?|eats?|is|are|needs?|avoids?|skips?)\b/;
const noDiet=/\b(?:no (?:special |additional )?(?:dietary|diet) (?:restrictions?|requirements?|preferences?)|any diet|all diets are fine|everyone eats anything)\b/g;
const noAllergy=/\b(?:no (?:known |food |additional )?allerg(?:ies|ens)|no ingredients to avoid|no other ingredients to avoid|nobody has (?:any )?allergies)\b/g;
const dietPhrase=/\b(jain(?:[ -]friendly)?|vegetarian|veg|eggetarian|non[ -]?vegetarian|non[ -]?veg)\b/g;
const peoplePhrase=/\b(?:there are |we are |we're |it is for |for |total (?:of )?)?(\d{1,3}|one|two|three|four|five|six)\s+(?:people|persons?|guests?|of us|friends?|diners?)\b/g;
type GroupSlots={people?:number;diet?:Constraints['diet'];dietKnown:boolean;allergiesKnown:boolean;allergens:string[]};
const dietValue=(s:string):Constraints['diet']=>s.startsWith('jain')?'jain':s==='eggetarian'?'eggetarian':s.startsWith('non')?'nonveg':'veg';
// Parse only fully accounted-for slot answers. An unfamiliar qualifier,
// action, mixed count or contradictory diet is never silently discarded.
export function groupSlots(message:string,allowBareCount=false):GroupSlots|undefined{
 let t=clean(message);
 const bare=allowBareCount?t.match(/^(?:(?:there are|we are|we're|make it|party of) )?(\d{1,3}|one|two|three|four|five|six)$/):null;
 if(bare)t=bare[1]+' people';
 const counts=[...t.matchAll(peoplePhrase)].map(m=>cardinal[m[1]]??Number(m[1]));
 const dietNone=[...t.matchAll(noDiet)].length>0,allergyNone=[...t.matchAll(noAllergy)].length>0;
 t=t.replace(peoplePhrase,' ').replace(noDiet,' ').replace(noAllergy,' ');
 if(unsupportedExclusion(t))return;
 const diets=[...t.matchAll(dietPhrase)].map(m=>dietValue(m[1]));
 const exclusions=normalizeAllergens([...t.matchAll(explicitExclusions(false))].flatMap(m=>splitExclusions(m[1])));
 t=t.replace(explicitExclusions(false),' ').replace(dietPhrase,' ')
  .replace(/\b(?:and|also|but|everyone|all|they|we|he|she|i|am|is|are|has|have|only|eat|eats|food|diet|please|yes|my|our|friend|guest|family member)\b/g,' ').replace(/[\s,;:.]+/g,'');
 if(t||counts.some(n=>n<1||n>6)||new Set(counts).size>1||new Set(diets).size>1||dietNone&&diets.length||allergyNone&&exclusions.length||!counts.length&&!diets.length&&!dietNone&&!exclusions.length&&!allergyNone)return;
 return {people:counts[0],diet:diets[0],dietKnown:dietNone||diets.length>0,allergiesKnown:allergyNone||exclusions.length>0,allergens:exclusions};
}
export type GroupResult='ask'|'search'|'declined';
export function groupClarification(memory:ConstraintMemory,message:string,profileKey:string,now=Date.now()):GroupResult|undefined{
 const t=clean(message);
 const active=pendingDecision(memory,profileKey,now);
 const pending=active?.kind==='clarify_group'?active:undefined;
 const start=t.match(intro)??t.match(invite);
 const guest=guestIntro.test(t);
 const stale=memory.decision?.kind==='clarify_group'&&!pending;
 if(!pending&&!start&&!guest&&!stale)return;
 if((pending||stale)&&/^(?:cancel (?:the )?group (?:request|search)|cancel (?:the )?guest (?:request|adaptation)|just for me|never mind|nevermind)$/.test(t)){
  memory.decision=null;memory.pendingAlternative=false;return 'declined';
 }
 const rest=start?t.slice(start[0].length):guest?t.replace(/^(?:my|our) (?:friend|guest|family member) /,'they '):t;
 const blocked=Boolean(pending?.groupBlocked||stale&&memory.decision?.profileKey===profileKey&&memory.decision.groupBlocked)||unsupportedExclusion(rest.replace(noDiet,' ').replace(noAllergy,' '));
 // Expired/foreign state cannot interpret bare slot answers or resume a
 // stale group search. Start over with a fresh question instead.
 const slots=stale&&!start&&!guest?undefined:groupSlots(rest,Boolean(pending&&!pending.groupPeople));
 const needsRestatement=Boolean(pending?.groupNeedsRestatement||rest&&!slots&&!/^(?:yes|okay|ok|sure|not sure|i don't know|you decide|you choose)$/.test(rest))&&!(slots?.people&&slots.dietKnown&&slots.allergiesKnown);
 const people=slots?.people??pending?.groupPeople;
 const dietKnown=Boolean(pending?.groupDietKnown||slots?.dietKnown);
 const allergiesKnown=Boolean(pending?.groupAllergiesKnown||slots?.allergiesKnown);
 if(slots){
  memory.sticky=mergeConstraints(memory.sticky,{diet:slots.diet,exclude_allergens:slots.allergens});
  memory.task=mergeConstraints(memory.task,memory.sticky);
  if(slots.diet&&slots.diet!=='nonveg')delete memory.preferences.dish_diet;
 }
 memory.pendingAlternative=false;memory.searchPage=undefined;
 if(slots&&people&&dietKnown&&allergiesKnown&&!blocked&&!needsRestatement){
  // Explicit opt-in to group discovery only: quote one portion per person
  // for each option, not a mixed basket or automatic order.
  memory.preferences.quantity=people;
  // Relative limits remain in force until explicitly changed.
  memory.decision=null;memory.searching=true;
  return 'search';
 }
 memory.decision={kind:'clarify_group',profileKey,expiresAt:now+5*60_000,groupPeople:people,groupDietKnown:dietKnown,groupAllergiesKnown:allergiesKnown,groupBlocked:blocked,groupNeedsRestatement:needsRestatement};
 return 'ask';
}
export function groupQuestion(d:PendingDecision,lang:GenieLanguage){
 if(d.groupBlocked)return localCopy(lang,'I cannot verify one of the ingredient exclusions. I cannot recommend a group meal with that restriction. Cancel this group request or start a new chat if the requirement was mistaken.','एक सामग्री की जाँच संभव नहीं है। इस सीमा के साथ समूह के लिए भोजन नहीं सुझा सकता। यदि यह गलती थी, तो समूह अनुरोध रद्द करें या नई चैट शुरू करें।','ಒಂದು ಪದಾರ್ಥದ ನಿರ್ಬಂಧವನ್ನು ಪರಿಶೀಲಿಸಲಾಗುವುದಿಲ್ಲ. ಈ ನಿರ್ಬಂಧದೊಂದಿಗೆ ಗುಂಪಿಗೆ ಊಟ ಸೂಚಿಸಲಾಗುವುದಿಲ್ಲ. ತಪ್ಪಾಗಿದ್ದರೆ ಗುಂಪಿನ ವಿನಂತಿ ರದ್ದುಮಾಡಿ ಅಥವಾ ಹೊಸ ಚಾಟ್ ಪ್ರಾರಂಭಿಸಿ.');
 if(d.groupNeedsRestatement)return localCopy(lang,'I could not interpret the complete group request. I can quote one portion of the same dish per person. If that works, restate the total number (1–6), common diet and allergies in one message, or cancel the group request.','समूह अनुरोध पूरी तरह समझ नहीं आया। हर व्यक्ति के लिए एक ही व्यंजन का एक हिस्सा सुझा सकता हूँ। कुल लोग (1–6), आहार और एलर्जी एक संदेश में बताएँ या समूह अनुरोध रद्द करें।','ಗುಂಪಿನ ವಿನಂತಿ ಪೂರ್ಣವಾಗಿ ಅರ್ಥವಾಗಲಿಲ್ಲ. ಪ್ರತಿ ವ್ಯಕ್ತಿಗೆ ಒಂದೇ ತಿನಿಸಿನ ಒಂದು ಭಾಗದ ಬೆಲೆ ಹೇಳಬಹುದು. ಒಟ್ಟು ಜನರು (1–6), ಆಹಾರ ಮತ್ತು ಅಲರ್ಜಿಗಳನ್ನು ಒಂದೇ ಸಂದೇಶದಲ್ಲಿ ತಿಳಿಸಿ ಅಥವಾ ಗುಂಪಿನ ವಿನಂತಿ ರದ್ದುಮಾಡಿ.');
 if(!d.groupPeople)return localCopy(lang,'How many people are eating in total (1–6)? I will keep your budget and existing restrictions.','कुल कितने लोग खाएँगे (1–6)? बजट और मौजूदा सीमाएँ बनी रहेंगी।','ಒಟ್ಟು ಎಷ್ಟು ಜನ ಊಟ ಮಾಡುತ್ತಾರೆ (1–6)? ಬಜೆಟ್ ಮತ್ತು ಈಗಿನ ನಿರ್ಬಂಧಗಳು ಉಳಿಯುತ್ತವೆ.');
 if(!d.groupDietKnown)return localCopy(lang,'What common dietary restriction should all portions meet: vegetarian, Jain, eggetarian, or no additional dietary restriction?','सभी हिस्सों के लिए कौन सी आहार सीमा रखें: शाकाहारी, जैन, अंडाहारी या कोई अतिरिक्त सीमा नहीं?','ಎಲ್ಲ ಭಾಗಗಳಿಗೆ ಯಾವ ಸಾಮಾನ್ಯ ಆಹಾರ ನಿರ್ಬಂಧ ಬೇಕು: ಸಸ್ಯಾಹಾರಿ, ಜೈನ, ಮೊಟ್ಟೆ ಅಥವಾ ಹೆಚ್ಚುವರಿ ನಿರ್ಬಂಧ ಇಲ್ಲವೇ?');
 return localCopy(lang,'Does anyone have an allergy or ingredient to avoid? List them, or say “no additional allergies”. Existing restrictions will still apply.','क्या किसी को एलर्जी है या कोई सामग्री नहीं खानी है? बताएँ या कहें “कोई अतिरिक्त एलर्जी नहीं”। मौजूदा सीमाएँ बनी रहेंगी।','ಯಾರಿಗಾದರೂ ಅಲರ್ಜಿ ಇದೆಯೇ ಅಥವಾ ಪದಾರ್ಥ ತಪ್ಪಿಸಬೇಕೇ? ತಿಳಿಸಿ ಅಥವಾ “ಹೆಚ್ಚುವರಿ ಅಲರ್ಜಿ ಇಲ್ಲ” ಎಂದು ಹೇಳಿ. ಈಗಿನ ನಿರ್ಬಂಧಗಳು ಉಳಿಯುತ್ತವೆ.');
}

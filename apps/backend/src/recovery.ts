import type {ConstraintMemory} from './intelligence';
import {offerDecision,refinementArgs} from './intelligence';
import type {Constraints} from './policy';
import type {GenieLanguage} from '../../../packages/guide/languages';
import {romanHindi} from '../../../packages/guide/hinglish';
import type {GenieSuggestion} from '../../../packages/guide/assistant';
const local=(l:GenieLanguage,en:string,hi:string,kn:string)=>l==='en'?en:l==='hi'?hi:l==='kn'?kn:romanHindi(hi);
type Probe=(args:Record<string,unknown>,eta:number)=>Promise<any>;

// Probe one dimension only, read-only. Do not publish relaxed candidates until
// the user approves the exact proposal; never modify diet, allergens or budget.
export async function recoveryQuestion(memory:ConstraintMemory,hard:Constraints,budget:number,profile:string,previous:GenieSuggestion[]|undefined,probe:Probe,lang:GenieLanguage):Promise<string|null>{
 const price=memory.preferences.cheaperThan,eta=hard.max_eta_minutes;
 if(price===undefined)return null;
 if(eta&&eta<180){
  const next=Math.min(180,eta+15);
  const data=await probe({...refinementArgs(memory,hard,budget),max_eta_minutes:next,sort_by:'price',limit:3},next);
  const valid=Array.isArray(data?.results)?data.results.filter((r:any)=>r.dish?.eta_minutes>eta&&r.dish.eta_minutes<=next&&r.dish.total_price<price&&r.dish.total_price<=Math.min(budget,hard.max_price??Infinity)): [];
  if(valid.length){const d=valid[0].dish;offerDecision(memory,profile,'extend_eta',next);
   return local(lang,`I couldn't find a cheaper match within ${eta} minutes. I found a potential option at ₹${d.total_price} with a ${d.eta_minutes}-minute estimate. May I extend your delivery limit to ${next} minutes? Your spice, diet, allergy and budget requirements stay unchanged.`,`${eta} मिनट में सस्ता विकल्प नहीं मिला। ₹${d.total_price} का एक विकल्प ${d.eta_minutes} मिनट में मिल सकता है। क्या समय सीमा ${next} मिनट कर दूँ? तीखापन, आहार, एलर्जी और बजट नहीं बदलेंगे।`,`${eta} ನಿಮಿಷದಲ್ಲಿ ಕಡಿಮೆ ಬೆಲೆಯ ಆಯ್ಕೆ ಸಿಗಲಿಲ್ಲ. ₹${d.total_price} ಆಯ್ಕೆ ${d.eta_minutes} ನಿಮಿಷದಲ್ಲಿ ಸಿಗಬಹುದು. ಸಮಯ ಮಿತಿಯನ್ನು ${next} ನಿಮಿಷಕ್ಕೆ ಹೆಚ್ಚಿಸಲೇ? ಖಾರ, ಆಹಾರ, ಅಲರ್ಜಿ ಮತ್ತು ಬಜೆಟ್ ಬದಲಾಗುವುದಿಲ್ಲ.`);
  }
 }
 if(previous?.length){offerDecision(memory,profile,'restore_price');
  return local(lang,`No cheaper match was found within your current limits. We can recheck your earlier options for comparison. Would you like me to search again within your original budget, instead of requiring a lower price?`, 'मौजूदा सीमाओं में सस्ता विकल्प नहीं मिला। पुराने विकल्पों की तुलना कर सकते हैं। क्या कम कीमत की अतिरिक्त शर्त हटाकर मूल बजट में फिर खोजूँ?', 'ಪ್ರಸ್ತುತ ಮಿತಿಯಲ್ಲಿ ಕಡಿಮೆ ಬೆಲೆಯ ಆಯ್ಕೆ ಸಿಗಲಿಲ್ಲ. ಹಿಂದಿನ ಆಯ್ಕೆಗಳನ್ನು ಹೋಲಿಸಬಹುದು. ಕಡಿಮೆ ಬೆಲೆಯ ಹೆಚ್ಚುವರಿ ಷರತ್ತು ತೆಗೆದು ಮೂಲ ಬಜೆಟ್‌ನಲ್ಲಿ ಮತ್ತೆ ಹುಡುಕಲೇ?');
 }
 return null;
}
export const explicitRestore=(s:string)=>/^(?:use|show|return to|go back to) (?:the |my )?(?:previous|earlier|original|old) (?:options|suggestions|dishes)[.!?]*$/i.test(s.trim());
export const historicalNote=(lang:GenieLanguage)=>local(lang,'Here are the earlier options, rechecked against your current budget, dietary and delivery limits. They may not meet your newer lower-price goal. Nothing has been added.','ये पुराने विकल्प मूल सीमाओं के अनुसार फिर जाँचे गए हैं। ये नई कम कीमत की शर्त पूरी न करें। कुछ जोड़ा नहीं गया।','ಹಿಂದಿನ ಆಯ್ಕೆಗಳನ್ನು ಮೂಲ ಮಿತಿಗಳೊಂದಿಗೆ ಮತ್ತೆ ಪರಿಶೀಲಿಸಲಾಗಿದೆ. ಇವು ಹೊಸ ಕಡಿಮೆ ಬೆಲೆಯ ಗುರಿಗೆ ಹೊಂದದಿರಬಹುದು. ಏನನ್ನೂ ಸೇರಿಸಿಲ್ಲ.');
export const restoreQuestion=(lang:GenieLanguage)=>local(lang,'Would you like to use the earlier price range again? Reply yes to search again, not to order.','क्या पहले वाली कीमत सीमा फिर इस्तेमाल करें? हाँ कहने पर खोज होगी, ऑर्डर नहीं।','ಹಿಂದಿನ ಬೆಲೆ ಮಿತಿಯನ್ನು ಮತ್ತೆ ಬಳಸಬೇಕೇ? ಹೌದು ಎಂದರೆ ಹುಡುಕಾಟ ಮಾತ್ರ, ಆರ್ಡರ್ ಅಲ್ಲ.');
export const declinedDecision=(lang:GenieLanguage)=>local(lang,'Okay, I will keep your current limits. You can compare earlier options or ask for a new search.','ठीक है, मौजूदा सीमाएँ रखूँगा। पुराने विकल्पों की तुलना करें या नई खोज माँगें।','ಸರಿ, ಪ್ರಸ್ತುತ ಮಿತಿಗಳನ್ನು ಉಳಿಸುತ್ತೇನೆ. ಹಿಂದಿನ ಆಯ್ಕೆಗಳನ್ನು ಹೋಲಿಸಿ ಅಥವಾ ಹೊಸ ಹುಡುಕಾಟ ಕೇಳಿ.');

export const clarifyConstraint=(lang:GenieLanguage)=>local(lang,'Which preference would you like to change? For example, say “45 minutes” or “make it mild”. I will keep your diet, allergies and budget unchanged.','कौन-सी पसंद बदलें? जैसे “45 minutes” या “make it mild” कहें। आहार, एलर्जी और बजट नहीं बदलेंगे।','ಯಾವ ಆದ್ಯತೆಯನ್ನು ಬದಲಿಸಬೇಕು? ಉದಾಹರಣೆಗೆ “45 minutes” ಅಥವಾ “make it mild” ಎಂದು ಹೇಳಿ. ಆಹಾರ, ಅಲರ್ಜಿ ಮತ್ತು ಬಜೆಟ್ ಬದಲಾಗುವುದಿಲ್ಲ.');
export function explicitEta(message:string){const value=message.trim().match(/\b(?:if i wait|with (?:a |an )?)\s*(\d{1,3})(?:-minute (?:delivery )?(?:limit|window)|\s+minutes?)\b/i)??message.trim().match(/^(?:(?:make it|allow|extend (?:the )?(?:delivery(?: time)?|time) to|up to|within)\s+)?(\d+)\s*(?:minutes?|mins?)[.!?]*$/i);const eta=Number(value?.[1]);return Number.isInteger(eta)&&eta>0&&eta<=180?eta:undefined}

// Resolve a relative delivery change against the user's existing hard limit.
export function relativeEta(message:string,previous:number|undefined){
 if(previous===undefined)return undefined;
 const delta=message.match(/\bwait (?:another|an extra|an additional) (\d{1,3}) (?:minutes?|mins?)\b|\badd (\d{1,3}) (?:minutes?|mins?) to (?:the |my |our |the same )?(?:delivery (?:time|limit|window)|eta)\b/i);
 if(!delta)return undefined;
 const total=previous+Number(delta[1]??delta[2]);
 return total>previous&&total<=180?total:undefined;
}

import {valueScore} from './conversation-goal';
import type {GenieSuggestion} from '../../../packages/guide/assistant';
import type {GenieLanguage} from '../../../packages/guide/languages';
import {romanHindi} from '../../../packages/guide/hinglish';
import {spiceReply} from './reply-language';
import type {AssistantOutcome} from './genie-assistance';
import type {ConstraintMemory} from './intelligence';
import type {Constraints} from './policy';

type Call=(name:string,args:Record<string,unknown>)=>Promise<any>;
type Goal='value'|'price'|'eta'|'spice'|'rating'|'allergens';
const local=(lang:GenieLanguage,en:string,hi:string,kn:string)=>lang==='en'?en:lang==='hi'?hi:lang==='kn'?kn:romanHindi(hi);
const ranks:Record<string,number>={mild:0,medium:1,hot:2,extra_hot:3};
export function comparisonIntent(message:string):Goal|null{
 const t=message.toLowerCase().trim().replace(/[.!?]+$/,'');
 if(!/^(?:please )?(?:compare\b|which\b|what(?:'s| is) (?:the )?(?:best|better)\b|is (?:the )?(?:first|second|third)\b|tell me which\b)/.test(t))return null;
 if(/\b(?:order status|restaurant is near|hotel|payment|cart|weather|my order)\b/.test(t))return null;
 if(/\b(?:cheaper|cheapest|lower price|lowest price|less expensive)\b/.test(t))return 'price';
 if(/\b(?:faster|fastest|quicker|quickest|arrives first|less time)\b/.test(t))return 'eta';
 if(/\b(?:less spicy|least spicy|milder|mildest|lower spice)\b/.test(t))return 'spice';
 if(/\b(?:highest rated|better rating|best rating|higher rating)\b/.test(t))return 'rating';
 if(/\b(?:allergens?|allergies|ingredients|safer|safest)\b/.test(t))return 'allergens';
 return /\b(?:compare|better|best|good|value|recommend|prefer|which one|which dish|which option)\b/.test(t)?'value':null;
}
function selectedOptions(message:string,options:GenieSuggestion[]){
 const t=message.toLowerCase();
 const ordinals=['first','second','third','fourth','fifth','sixth'];
 const ord=ordinals.flatMap((word,i)=>new RegExp('\\b'+word+'\\b').test(t)?[i]:[]);
 const numbers=[...t.matchAll(/\b(?:options?\s+)([1-6])(?:\s+(?:and|vs\.?|versus)\s+(?:option\s+)?([1-6]))?/g)].flatMap(m=>[Number(m[1])-1,...(m[2]?[Number(m[2])-1]:[])]);
 const names=options.flatMap((d,i)=>{const full=d.name.toLowerCase(),base=full.replace(/\s*\((regular|large|combo|special)\)$/i,'');return t.includes(full)||base.length>3&&t.includes(base)?[i]:[]});
 const indices=[...new Set([...ord,...numbers,...names])];
 if(!indices.length&&/\b(?:both|these two)\b/.test(t)&&options.length!==2)return [];
 if(indices.some(i=>!options[i]))return [];
 return indices.length?indices.map(i=>options[i]):options;
}
export async function refreshOption(option:GenieSuggestion,memory:ConstraintMemory,hard:Constraints,call:Call):Promise<GenieSuggestion|null>{
 const {spice_level,dish_diet,cheaperThan,fasterThan}=memory.preferences;
 const maxPrice=Math.min(hard.max_price??Infinity,cheaperThan===undefined?Infinity:(Math.round(cheaperThan*100)-1)/100);
 const quantity=option.quantity??1;
 const data=await call('search_restaurants',{...hard,...(fasterThan===undefined?{}:{max_eta_minutes:Math.min(hard.max_eta_minutes??Infinity,Math.max(1,fasterThan-1))}),dish_id:option.dish_id,quantity,limit:1,...(spice_level?{spice_level}:{}),...(dish_diet?{dish_diet}:{}),...(Number.isFinite(maxPrice)&&maxPrice>0?{max_price:maxPrice}:{})});
 const row=data?.results?.find((r:any)=>r.dish?.dish_id===option.dish_id);
 const d=row?.dish;
 if(!d||!Number.isFinite(d.total_price)||d.total_price>maxPrice||!Number.isFinite(d.eta_minutes)||fasterThan!==undefined&&d.eta_minutes>=fasterThan)return null;
 return {dish_id:d.dish_id,name:d.name,restaurant_id:row.restaurant_id,restaurant_name:row.name,rating:d.rating,price:d.price,total_price:d.total_price,eta_minutes:d.eta_minutes,diet:d.diet,jain_friendly:d.jain_friendly,spice_level:d.spice_level,allergens:d.allergens,allergen_data_complete:d.allergen_data_complete,...(quantity>1?{quantity}:{})};
}
const labels=(goal:Goal,lang:GenieLanguage)=>goal==='eta'?local(lang,'Fastest delivery','सबसे तेज डिलीवरी','ವೇಗದ ವಿತರಣೆ'):goal==='price'?local(lang,'Lowest total price','सबसे कम कुल कीमत','ಅತಿ ಕಡಿಮೆ ಒಟ್ಟು ಬೆಲೆ'):goal==='spice'?local(lang,'Mildest listed spice','सबसे कम दर्ज तीखापन','ಅತಿ ಕಡಿಮೆ ದಾಖಲಾದ ಖಾರ'):goal==='rating'?local(lang,'Highest catalogue rating','सबसे ऊँची कैटलॉग रेटिंग','ಅತಿ ಹೆಚ್ಚು ಕ್ಯಾಟಲಾಗ್ ರೇಟಿಂಗ್'):local(lang,'Balanced price, rating and delivery time','कीमत, रेटिंग और डिलीवरी समय का संतुलन','ಬೆಲೆ, ರೇಟಿಂಗ್ ಮತ್ತು ವಿತರಣಾ ಸಮಯದ ಸಮತೋಲನ');
export async function compareDishes(message:string,goal:Goal,options:GenieSuggestion[]|undefined,memory:ConstraintMemory,hard:Constraints,call:Call,lang:GenieLanguage):Promise<AssistantOutcome>{
 const missing=()=>({text:local(lang,'Choose at least two current food suggestions to compare, or ask me to find options again.','तुलना के लिए कम से कम दो वर्तमान विकल्प चुनें या फिर विकल्प खोजने को कहें।','ಹೋಲಿಸಲು ಕನಿಷ್ಠ ಎರಡು ಪ್ರಸ್ತುತ ಆಯ್ಕೆಗಳನ್ನು ಆರಿಸಿ ಅಥವಾ ಮತ್ತೆ ಹುಡುಕಲು ಹೇಳಿ.')});
 if(!options||options.length<2)return missing();
 const selected=selectedOptions(message,options);if(selected.length<2)return {text:local(lang,'Which two current options should I compare? For example, say “Compare the first and second”. Nothing was added.','कौन से दो विकल्पों की तुलना करूँ? जैसे, पहले और दूसरे की तुलना करें। कुछ नहीं जोड़ा गया।','ಯಾವ ಎರಡು ಪ್ರಸ್ತುತ ಆಯ್ಕೆಗಳನ್ನು ಹೋಲಿಸಲಿ? ಉದಾಹರಣೆಗೆ ಮೊದಲ ಮತ್ತು ಎರಡನೆಯ ಆಯ್ಕೆಗಳನ್ನು ಹೋಲಿಸಿ. ಏನನ್ನೂ ಸೇರಿಸಿಲ್ಲ.')};
 const refreshed:GenieSuggestion[]=[];
 for(const option of selected){const d=await refreshOption(option,memory,hard,call);if(!d)return {text:local(lang,'One or more options no longer match your current constraints or availability. Ask me to find fresh options before comparing. Nothing was added.','एक या अधिक विकल्प वर्तमान सीमाओं या उपलब्धता से मेल नहीं खाते। तुलना से पहले नए विकल्प खोजें। कुछ नहीं जोड़ा गया।','ಒಂದು ಅಥವಾ ಹೆಚ್ಚು ಆಯ್ಕೆಗಳು ಪ್ರಸ್ತುತ ಮಿತಿಗಳಿಗೆ ಹೊಂದುವುದಿಲ್ಲ. ಹೋಲಿಸುವ ಮೊದಲು ಹೊಸ ಆಯ್ಕೆಗಳನ್ನು ಹುಡುಕಿ. ಏನನ್ನೂ ಸೇರಿಸಿಲ್ಲ.')};refreshed.push(d)}
 const score=valueScore(refreshed);
 const compare=(a:GenieSuggestion,b:GenieSuggestion)=>{const primary=goal==='value'?score(b)-score(a):goal==='eta'?a.eta_minutes-b.eta_minutes:goal==='spice'?(ranks[a.spice_level]??99)-(ranks[b.spice_level]??99):goal==='rating'?(b.rating??0)-(a.rating??0):a.total_price-b.total_price;return primary||a.total_price-b.total_price||a.eta_minutes-b.eta_minutes||(b.rating??0)-(a.rating??0)};
 const sorted=[...refreshed].sort(compare),winner=sorted[0],runner=sorted[1];
 const label=labels(goal,lang),tie=compare(winner,runner)===0;
 const facts=refreshed.map((d,i)=>`${i+1}. **${d.name}** — ₹${d.total_price} · ${d.eta_minutes} min · ${spiceReply(lang,d.spice_level)}${d.rating===undefined?'':' · ★ '+d.rating} · ${d.allergen_data_complete?(d.allergens.length?local(lang,'Declared: ','दर्ज: ','ದಾಖಲಾದ: ')+d.allergens.join(', '):local(lang,'No declared allergens','कोई दर्ज एलर्जी नहीं','ದಾಖಲಾದ ಅಲರ್ಜನ್ ಇಲ್ಲ')):local(lang,'Allergen data incomplete','एलर्जी जानकारी अधूरी','ಅಲರ್ಜಿ ಮಾಹಿತಿ ಅಪೂರ್ಣ')}`).join('\n');
 const valueReason=goal==='value'&&lang==='en'?` Listed rating ${winner.rating??'unavailable'} vs ${runner.rating??'unavailable'}. ${winner.eta_minutes>runner.eta_minutes?'The recommendation takes longer; its other value factors offset that trade-off.':winner.eta_minutes<runner.eta_minutes?'It also has the shorter estimated delivery.':'Both have the same estimated delivery.'}`:'';
 const verdict=goal==='allergens'?local(lang,'The declared allergen lists are shown below. I cannot rank real-world allergy safety or verify ingredients or cross-contact.','दर्ज एलर्जी नीचे हैं। वास्तविक एलर्जी सुरक्षा, सामग्री या संपर्क की पुष्टि नहीं कर सकता।','ದಾಖಲಾದ ಅಲರ್ಜನ್ ಕೆಳಗಿವೆ. ನೈಜ ಅಲರ್ಜಿ ಸುರಕ್ಷತೆ, ಪದಾರ್ಥ ಅಥವಾ ಅಡ್ಡ ಸಂಪರ್ಕ ದೃಢಪಡಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.'):tie?local(lang,'These options tie on the selected criteria.','चुने गए मापदंडों पर विकल्प समान हैं।','ಆಯ್ದ ಮಾನದಂಡಗಳಲ್ಲಿ ಆಯ್ಕೆಗಳು ಸಮಾನವಾಗಿವೆ.'):local(lang,`I recommend **${winner.name}** based on ${label.toLowerCase()}: ₹${winner.total_price} vs ₹${runner.total_price}, ${winner.eta_minutes} vs ${runner.eta_minutes} minutes. ${winner.total_price===runner.total_price&&winner.eta_minutes<runner.eta_minutes?'Same price, '+(runner.eta_minutes-winner.eta_minutes)+' minutes faster.':winner.total_price===runner.total_price&&winner.eta_minutes===runner.eta_minutes&&(winner.rating??0)>(runner.rating??0)?'Same price and ETA, '+(Math.round(((winner.rating??0)-(runner.rating??0))*10)/10)+' points higher catalogue rating.':''}${valueReason}`,`मेरी सलाह **${winner.name}** है। ${label}: ₹${winner.total_price} बनाम ₹${runner.total_price}, ${winner.eta_minutes} बनाम ${runner.eta_minutes} मिनट।`,`ನನ್ನ ಸಲಹೆ **${winner.name}**. ${label}: ₹${winner.total_price} ಎದುರು ₹${runner.total_price}, ${winner.eta_minutes} ಎದುರು ${runner.eta_minutes} ನಿಮಿಷ.`);
 return {suggestions:refreshed.map(d=>({...d,...(!tie&&goal!=='allergens'&&d.dish_id===winner.dish_id?{recommended_reason:label}:{})})),text:verdict+'\n\n'+facts+'\n\n'+local(lang,'Catalogue allergen information does not guarantee real-world safety. Nothing was added or ordered.','कैटलॉग एलर्जी जानकारी वास्तविक सुरक्षा की गारंटी नहीं है। कुछ जोड़ा या ऑर्डर नहीं किया गया।','ಕ್ಯಾಟಲಾಗ್ ಅಲರ್ಜಿ ಮಾಹಿತಿ ನೈಜ ಸುರಕ್ಷತೆಯ ಖಾತರಿ ಅಲ್ಲ. ಏನನ್ನೂ ಸೇರಿಸಿಲ್ಲ ಅಥವಾ ಆರ್ಡರ್ ಮಾಡಿಲ್ಲ.')};
}

// Explicit pair references only; arbitrary free-form requests still go to
// the general planner. All IDs must be resolved against a current batch.
export function explicitPairComparison(message:string){
 const t=message.trim().replace(/[.!?]+$/,'').trim();
 return /^(?:please )?(?:compare (?:the )?(?:options? [1-6] (?:and|vs\.?|versus) (?:option )?[1-6]|(?:first|second|third|fourth|fifth|sixth) and (?:first|second|third|fourth|fifth|sixth)(?: options?| dishes?)?)|how do options? [1-6] and (?:option )?[1-6] (?:stack up|compare))$/i.test(t);
}
export const pairRecommendation=(message:string)=>/^(?:of (?:those|these|the) two,? )?(?:what|which(?: one)?) would you (?:pick|recommend)(?: for me)?(?: of (?:those|these|the) two)?[.!?]*$/i.test(message.trim())
 && /\b(?:those|these|the) two\b/i.test(message);
// An explicit cart mutation is distinct from a relative search or a request
// to compare. Questions and compound checkout instructions are not consumed.
export function comparisonReplacement(message:string){
 const t=message.trim().replace(/[.!]+$/,'');
 const m=t.match(/^(?:please )?(?:swap|replace) (?:(?:the |my )?(?:cart|basket) item|it|that dish) (?:with|for) (?:the )?(runner[- ]up|other (?:dish|option)) (?:from (?:our|the|that) comparison|we compared)$/i);
 return m?{runnerUp:/runner/i.test(m[1])}:null;
}

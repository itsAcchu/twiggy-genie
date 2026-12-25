import {refinementArgs,type ConstraintMemory} from './intelligence';
import type {Constraints} from './policy';
import type {GenieLanguage} from '../../../packages/guide/languages';
import {romanHindi} from '../../../packages/guide/hinglish';

type Profile={budget:number;diet:string;allergens:string[]};
export function publicSearchPreferences(p:ConstraintMemory['preferences']){
 const {novelty_excluded,...visible}=p;
 return {...visible,historyBasedExclusion:Boolean(novelty_excluded?.length)};
}
export function verifiedRecall(memory:ConstraintMemory,hard:Constraints,profile:Profile,lang:GenieLanguage,originalOnly=false){
 const local=(en:string,hi:string,kn:string)=>lang==='en'?en:lang==='hi'?hi:lang==='kn'?kn:romanHindi(hi);
 const p=memory.preferences;
 const original=memory.originalBudget;
 const effective=refinementArgs(memory,hard,profile.budget);
 const current=Number(effective.max_price);
 const eta=effective.max_eta_minutes;
 const originalLine=original===undefined?local('No original chat budget was recorded.','इस चैट का शुरुआती बजट दर्ज नहीं है।','ಈ ಚಾಟ್‌ನ ಆರಂಭಿಕ ಬಜೆಟ್ ದಾಖಲಾಗಿಲ್ಲ.'):local(`Original chat budget: ₹${original}.`,`चैट का शुरुआती बजट: ₹${original}।`,`ಚಾಟ್‌ನ ಆರಂಭಿಕ ಬಜೆಟ್: ₹${original}.`);
 if(originalOnly)return originalLine;
 const list=[
  originalLine,
  local(`Current effective budget: ₹${current} including delivery (saved account limit ₹${profile.budget}${hard.max_price!==undefined?', chat limit ₹'+hard.max_price:''}).`,`वर्तमान बजट डिलीवरी सहित ₹${current} (सहेजी सीमा ₹${profile.budget}${hard.max_price!==undefined?', चैट सीमा ₹'+hard.max_price:''})।`,`ಪ್ರಸ್ತುತ ಬಜೆಟ್ ವಿತರಣೆ ಸೇರಿ ₹${current} (ಉಳಿಸಿದ ಮಿತಿ ₹${profile.budget}${hard.max_price!==undefined?', ಚಾಟ್ ಮಿತಿ ₹'+hard.max_price:''}).`),
  local(`Saved diet: ${profile.diet}. Saved allergen exclusions: ${profile.allergens.join(', ')||'none recorded'}.`,`सहेजा आहार: ${profile.diet}। सहेजे एलर्जी प्रतिबंध: ${profile.allergens.join(', ')||'कोई दर्ज नहीं'}।`,`ಉಳಿಸಿದ ಆಹಾರ: ${profile.diet}. ಉಳಿಸಿದ ಅಲರ್ಜಿ ನಿರ್ಬಂಧಗಳು: ${profile.allergens.join(', ')||'ದಾಖಲಾಗಿಲ್ಲ'}.`),
  ...(hard.diet||p.dish_diet?[local(`Chat diet/category: ${[hard.diet,p.dish_diet].filter(Boolean).join(', ')}.`,`चैट का आहार: ${[hard.diet,p.dish_diet].filter(Boolean).join(', ')}।`,`ಚಾಟ್ ಆಹಾರ: ${[hard.diet,p.dish_diet].filter(Boolean).join(', ')}.`)]:[]),
  ...(hard.exclude_allergens?.length?[local(`Chat allergen exclusions: ${hard.exclude_allergens.join(', ')}.`,`चैट के एलर्जी प्रतिबंध: ${hard.exclude_allergens.join(', ')}।`,`ಚಾಟ್ ಅಲರ್ಜಿ ನಿರ್ಬಂಧಗಳು: ${hard.exclude_allergens.join(', ')}.`)]:[]),
  ...(hard.max_eta_minutes||p.fasterThan?[local(`Delivery limit: ${eta} minutes.`,`डिलीवरी सीमा: ${eta} मिनट।`,`ವಿತರಣೆ ಮಿತಿ: ${eta} ನಿಮಿಷ.`)]:[]),
  ...(p.spice_level?[local(`Search spice: ${p.spice_level.replace('_',' ')}.`,`खोज का तीखापन: ${p.spice_level}।`,`ಹುಡುಕಾಟದ ಖಾರ: ${p.spice_level}.`)]:[]),
  ...(p.query||p.cuisine?[local(`Current search: ${[p.query,p.cuisine].filter(Boolean).join(' · ')}.`,`वर्तमान खोज: ${[p.query,p.cuisine].filter(Boolean).join(' · ')}।`,`ಪ್ರಸ್ತುತ ಹುಡುಕಾಟ: ${[p.query,p.cuisine].filter(Boolean).join(' · ')}.`)]:[]),
  ...(p.novelty_excluded?.length?[local('Genie is excluding previously delivered dish names based on your request for something different.','कुछ अलग खोजने के लिए Genie पिछले डिलीवर व्यंजन हटा रहा है।','ಬೇರೆ ಆಯ್ಕೆಗಾಗಿ Genie ಹಿಂದಿನ ವಿತರಿಸಿದ ತಿನಿಸುಗಳನ್ನು ಹೊರಗಿಡುತ್ತಿದೆ.')]:[]),
 ];
 return list.join('\n\n');
}

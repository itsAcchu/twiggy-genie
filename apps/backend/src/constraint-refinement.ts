// User-supplied, read-only search edits. These patterns never grant ordering
// authority, and never change saved account settings or allergy protections.
import {checkDish,DietSchema,type Diet} from './policy';
import type {ConstraintMemory} from './intelligence';
import type {GenieLanguage} from '../../../packages/guide/languages';
import {romanHindi} from '../../../packages/guide/hinglish';
const clean=(s:string)=>s.normalize('NFKC').toLowerCase().trim().replace(/[.!?]+$/,'').trim().replace(/\s+/g,' ');
export const localCopy=(lang:GenieLanguage,en:string,hi:string,kn:string)=>lang==='en'?en:lang==='hi'?hi:lang==='kn'?kn:romanHindi(hi);
export function budgetEdit(message:string):number|undefined{
 const t=clean(message).replace(/[.;,]\s*(?:keep|leave) (?:all )?other (?:restrictions|constraints|requirements) unchanged$/,"");
 const m=t.match(/^(?:(?:actually|please|now|instead)[, ]+)*(?:(?:my |the |chat )?budget (?:is|should be|must be)|(?:reduce|lower|decrease|increase|raise|change|set|adjust|update|revise) (?:my |the |chat |search )?budget (?:to|at)|i can (?:only )?spend)\s*(?:only |just )?(?:₹\s*|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d{1,2})?)(?:\s*(?:rupees?|rs\.?|inr|₹))?(?: including delivery)?$/);
 if(!m)return;
 const v=Number(m[1].replaceAll(',',''));return Number.isFinite(v)&&v>0&&v<=100000?v:undefined;
}
// A currency-qualified "make it" refers to budget only in an active
// search/clarification. Bare amounts require an explicit budget slot.
export function contextualBudgetEdit(message:string,allowBare=false):number|undefined{
 const t=clean(message).replace(/^(?:actually|please|now|instead)[, ]+/,'');
 const m=t.match(/^(?:make it|change it to|set it to)\s*(?:₹\s*|(?:rs\.?|inr)\s*)(\d[\d,]*(?:\.\d{1,2})?)$/)
  ??t.match(/^(?:make it|change it to|set it to)\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupees?|rs\.?|inr)$/)
  ??(allowBare?t.match(/^(?:₹\s*|(?:rs\.?|inr)\s*)?(\d[\d,]*(?:\.\d{1,2})?)(?:\s*(?:rupees?|rs\.?|inr))?$/):null);
 const v=Number(m?.[1].replaceAll(',',''));return Number.isFinite(v)&&v>0&&v<=100000?v:undefined;
}
export function deliveryEdit(message:string,allowBare=false):number|undefined{
 const t=clean(message).replace(/^(?:actually|please|now)[, ]+/,'');
 const m=t.match(/^(?:(?:i (?:need|want) (?:the )?delivery|deliver(?: it)?|delivery) (?:within|in|under|at most|no more than)|(?:set|change|reduce|extend) (?:my |the )?(?:delivery (?:time|limit|window)|eta) to|(?:within|up to|allow))\s*(\d{1,3})\s*[- ]?\s*(?:minutes?|mins?)$/)
  ?? t.match(/^(?:search|look|try|find food) again with (?:a |the )?(\d{1,3})\s*[- ]?\s*(?:minutes?|mins?)\s+(?:delivery (?:limit|window|time)|eta)$/)
  ?? t.match(/^(?:if (?:nothing|no (?:options|dishes)) matches?, keep (?:my|the|all) allerg(?:ies|y restrictions)(?: unchanged)?[.;,]\s*)?(?:search|look|try|find food) again (?:within|in|under|up to|at most)\s*(\d{1,3})\s*(?:minutes?|mins?)$/)
  ?? t.match(/^(\d{1,3})\s*[- ]?\s*(?:minutes?|mins?)\s+(?:delivery|eta)$/)
  ?? (allowBare?t.match(/^(\d{1,3})\s*(?:minutes?|mins?)$/):null);
 const v=Number(m?.[1]);return Number.isInteger(v)&&v>=1&&v<=180?v:undefined;
}
export function betterRating(message:string){
 return /^(?:(?:find|show|suggest|recommend|give)(?: me)? (?:something|anything|(?:some )?(?:dishes|options|food)) (?:better rated|better-rated|higher rated|higher-rated|with (?:a )?better rating|with (?:a )?higher rating)|(?:show|find|give)(?: me)? (?:the )?(?:highest[- ]rated|top[- ]rated) (?:options|dishes|food))$/.test(clean(message));
}
export function applyBudgetEdit(memory:ConstraintMemory,value:number){
 memory.originalBudget??=memory.task.max_price??value;
 memory.task.max_price=value;
 delete memory.preferences.cheaperThan;
 memory.decision=null;memory.searchPage=undefined;memory.pendingAlternative=false;memory.searching=true;
}
export function applyDeliveryEdit(memory:ConstraintMemory,value:number){
 memory.task.max_eta_minutes=value;
 delete memory.preferences.fasterThan;
 memory.decision=null;memory.searchPage=undefined;memory.pendingAlternative=false;memory.searching=true;
}
export const sessionOrderQuestion=(message:string)=>/^(?:did (?:you|genie|we|i) (?:place|make|submit) (?:any |an |the |my )?orders?(?: (?:in|during) this (?:chat|conversation|session))?(?: (?:yet|just now))?|(?:have|has) (?:you|genie|we|i) (?:placed|made|submitted) (?:any |an |the |my )?orders?(?: (?:in|during) this (?:chat|conversation|session))?(?: (?:yet|just now))?|(?:was|is) (?:my |the |an )?order (?:placed|confirmed)(?: in this chat)?|(?:what|which) orders? (?:did (?:you|we|i) place|(?:were|was) placed) in this (?:chat|session|conversation))$/.test(clean(message));

type Profile={diet:Diet;allergens:string[];budgetPaise:number};
// Independently validate every actual MCP search receipt before exposing
// it to the narrator, cards, or execution graph. Invalid receipts fail closed.
export function validSearchReceipt(value:unknown,args:Record<string,unknown>,profile:Profile):boolean{
 const data=value as {results?:any[]}|null;
 if(!Array.isArray(data?.results))return false;
 const cap=Math.min(profile.budgetPaise/100,typeof args.max_price==='number'?args.max_price:Infinity);
 return data.results.every(row=>{
  const d=row?.dish;
  if(!d||!DietSchema.safeParse(d.diet).success||typeof d.jain_friendly!=='boolean'||typeof d.allergen_data_complete!=='boolean'||!Array.isArray(d.allergens)||d.allergens.some((a:unknown)=>typeof a!=='string')||!Number.isFinite(d.total_price)||d.total_price<0||d.total_price>cap||!Number.isFinite(d.eta_minutes)||d.eta_minutes<1)return false;
  if(typeof args.min_price==='number'&&d.total_price<args.min_price||typeof args.max_eta_minutes==='number'&&d.eta_minutes>args.max_eta_minutes||typeof args.min_rating==='number'&&(!Number.isFinite(d.rating)||d.rating<args.min_rating)||args.dish_diet&&d.diet!==args.dish_diet||args.dish_id&&d.dish_id!==args.dish_id||Array.isArray(args.exclude_dish_ids)&&args.exclude_dish_ids.includes(d.dish_id))return false;
  if(args.spice_level&&d.spice_level!==args.spice_level&&!(args.spice_level==='hot'&&d.spice_level==='extra_hot'))return false;
  try{checkDish(profile,{diet:d.diet,jainFriendly:d.jain_friendly,allergens:d.allergens,allergenDataComplete:d.allergen_data_complete,isAvailable:true},args.diet as Diet|undefined,Array.isArray(args.exclude_allergens)?args.exclude_allergens as string[]:[]);return true}catch{return false}
 });
}

// Chat-level changes do not change the independently enforced account limit.
export function budgetEditNote(requested:number,accountCap:number,lang:GenieLanguage){
 const effective=Math.min(requested,accountCap);
 return requested>accountCap
  ?localCopy(lang,`Requested chat budget: ₹${requested}. Your saved account limit is ₹${accountCap}, so I can only use ₹${effective} including delivery. To increase that limit, update Preferences. Other restrictions are unchanged.`,`चैट बजट ₹${requested} है, लेकिन खाते की सीमा ₹${accountCap} है। डिलीवरी सहित ₹${effective} तक ही खोजूँगा। बाकी प्रतिबंध नहीं बदले।`,`ಚಾಟ್ ಬಜೆಟ್ ₹${requested}, ಆದರೆ ಖಾತೆ ಮಿತಿ ₹${accountCap}. ವಿತರಣೆ ಸೇರಿ ₹${effective} ಒಳಗೆ ಹುಡುಕುತ್ತೇನೆ. ಇತರ ನಿರ್ಬಂಧಗಳು ಬದಲಾಗಿಲ್ಲ.`)
  :localCopy(lang,`Chat budget updated to ₹${effective} including delivery. Other restrictions are unchanged.`,`डिलीवरी सहित चैट बजट ₹${effective} कर दिया गया। बाकी प्रतिबंध नहीं बदले।`,`ವಿತರಣೆ ಸೇರಿ ಚಾಟ್ ಬಜೆಟ್ ₹${effective}. ಇತರ ನಿರ್ಬಂಧಗಳು ಬದಲಾಗಿಲ್ಲ.`);
}

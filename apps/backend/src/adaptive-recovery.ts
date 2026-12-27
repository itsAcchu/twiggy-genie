import {rankMealRows,isSweetDish} from './meal-discovery-ranking';
import {refinementArgs,type ConstraintMemory,type PendingDecision} from './intelligence';
import type {Constraints} from './policy';
import type {GenieLanguage} from '../../../packages/guide/languages';
import {romanHindi} from '../../../packages/guide/hinglish';
import {spiceReply} from './reply-language';
type Spice='mild'|'medium'|'hot'|'extra_hot';
const levels:Spice[]=['mild','medium','hot','extra_hot'];
type Proposal={kind:'extend_eta'|'change_spice'|'extend_eta_and_spice'|'restore_price'|'change_scope';eta?:number;spice?:Spice;candidate:{name:string;price:number;eta:number;spice:Spice};matches:number};
export type RecoveryFacts={original:{eta?:number;spice?:string;budget:number};attempts:{eta?:number;spice?:string;price:number;scope?:'other_dishes';matches:number|null}[];proposal?:Proposal};
type Probe=(args:Record<string,unknown>,eta?:number)=>Promise<any>;
// No writes, no unsafe relaxations. Every alternative is freshly verified by
// MCP. Stop at the first useful bounded alternative; only consent can apply it.
export async function adaptiveRecovery(memory:ConstraintMemory,hard:Constraints,budget:number,profileKey:string,probe:Probe,preferMeal=false):Promise<RecoveryFacts>{
 const args=refinementArgs(memory,hard,budget),price=Number(args.max_price),eta=typeof args.max_eta_minutes==='number'?args.max_eta_minutes:undefined,spice=memory.preferences.spice_level;
 const facts:RecoveryFacts={original:{eta,spice,budget:price},attempts:[]};
 const variants:{kind:Proposal['kind'];eta?:number;spice?:Spice;price:number}[]=[];
 const canExtend=memory.preferences.fasterThan===undefined&&eta!==undefined&&eta<180;
 const shortExtension=canExtend?{kind:'extend_eta' as const,eta:Math.min(180,eta+15),spice,price}:undefined;
 const longExtension=canExtend&&eta+15<180?{kind:'extend_eta' as const,eta:Math.min(180,eta+30),spice,price}:undefined;
 if(shortExtension)variants.push(shortExtension);
 if(memory.preferences.cheaperThan!==undefined){
  if(longExtension)variants.push(longExtension);
  variants.push({kind:'restore_price',eta,spice,price:Math.min(budget,hard.max_price??Infinity)});
 }
 if(spice)variants.push({kind:'change_spice',eta,price});
 if(longExtension&&memory.preferences.cheaperThan===undefined)variants.push(longExtension);
 if(spice&&canExtend)variants.push({kind:'extend_eta_and_spice',eta:Math.min(180,eta+30),price});

 if(args.query||args.cuisine)variants.unshift({kind:'change_scope',eta,spice,price});
 for(const v of variants){
  const query={...args,max_price:v.price,sort_by:'price',limit:preferMeal?30:8} as Record<string,unknown>;
  if(v.kind==='change_scope'){delete query.query;delete query.cuisine;delete query.dish_name_only;}
  if(v.eta!==undefined)query.max_eta_minutes=v.eta;
  if(v.spice)query.spice_level=v.spice;else delete query.spice_level;
  let data:any;try{data=await probe(query,v.eta)}catch{data=null}
  const rows=Array.isArray(data?.results)?data.results:null;
  facts.attempts.push({eta:v.eta,spice:v.spice,price:v.price,...(v.kind==='change_scope'?{scope:'other_dishes' as const}:{}),matches:rows?Number(data.total_matches??rows.length):null});
  if(!rows)continue;
  const changedSpice=v.kind==='change_spice'||v.kind==='extend_eta_and_spice';
  const d=(preferMeal?rankMealRows(rows):rows).map((r:any)=>r.dish).find((d:any)=>d&&(!preferMeal||!isSweetDish(d.name??''))&&typeof d.name==='string'&&Number.isFinite(d.total_price)&&d.total_price<=v.price&&Number.isFinite(d.eta_minutes)&&(!v.eta||d.eta_minutes<=v.eta)&&levels.includes(d.spice_level)&&(!changedSpice||d.spice_level!==spice&&!(spice==='hot'&&d.spice_level==='extra_hot'))&&(!v.spice||d.spice_level===v.spice||v.spice==='hot'&&d.spice_level==='extra_hot')&&(!(v.kind==='extend_eta'||v.kind==='extend_eta_and_spice')||!eta||d.eta_minutes>eta));
  if(!d)continue;
  const proposal:Proposal={kind:v.kind,...(v.kind==='extend_eta'||v.kind==='extend_eta_and_spice'?{eta:v.eta}:{}),...(changedSpice?{spice:d.spice_level as Spice}:{}),candidate:{name:d.name,price:d.total_price,eta:d.eta_minutes,spice:d.spice_level},matches:rows.length};
  facts.proposal=proposal;
  memory.decision={kind:proposal.kind,eta:proposal.eta,spice:proposal.spice,profileKey,expiresAt:Date.now()+5*60_000};
  break;
 }
 return facts;
}
// Exact consent text is a transaction boundary, not model conversation.
// No alternative dish is selectable before this proposal is accepted.
export function recoveryConsent(d:PendingDecision,lang:GenieLanguage){
 const spice=d.spice?spiceReply(lang,d.spice):'';
 const en=d.kind==='change_scope'?'Search other dishes while keeping your budget, delivery limit, diet and allergen rules?':d.kind==='extend_eta'? `Extend the delivery limit to ${d.eta} minutes?`:d.kind==='change_spice'?`Change the search to ${spice} food?`:d.kind==='extend_eta_and_spice'?`Extend delivery to ${d.eta} minutes and change spice to ${spice}?`:'Remove the cheaper-than-previous requirement while keeping the original budget?';
 const hi=d.kind==='change_scope'?'बजट, डिलीवरी, आहार और एलर्जी की सीमाएँ रखते हुए दूसरे व्यंजन खोजें?':d.kind==='extend_eta'?`डिलीवरी सीमा ${d.eta} मिनट कर दूँ?`:d.kind==='change_spice'?`खोज में ${spice} खाना रखें?`:d.kind==='extend_eta_and_spice'?`डिलीवरी ${d.eta} मिनट और तीखापन ${spice} कर दूँ?`:'मूल बजट रखते हुए पहले से सस्ता होने की शर्त हटाएँ?';
 const kn=d.kind==='change_scope'?'ಬಜೆಟ್, ವಿತರಣೆ, ಆಹಾರ ಮತ್ತು ಅಲರ್ಜಿ ಮಿತಿಗಳನ್ನು ಉಳಿಸಿ ಬೇರೆ ತಿನಿಸು ಹುಡುಕಲೇ?':d.kind==='extend_eta'?`ವಿತರಣಾ ಮಿತಿಯನ್ನು ${d.eta} ನಿಮಿಷಗಳಿಗೆ ಹೆಚ್ಚಿಸಲೇ?`:d.kind==='change_spice'?`ಹುಡುಕಾಟವನ್ನು ${spice} ಆಹಾರಕ್ಕೆ ಬದಲಿಸಲೇ?`:d.kind==='extend_eta_and_spice'?`ವಿತರಣೆಯನ್ನು ${d.eta} ನಿಮಿಷಗಳಿಗೆ ಮತ್ತು ಖಾರವನ್ನು ${spice} ಗೆ ಬದಲಿಸಲೇ?`:'ಮೂಲ ಬಜೆಟ್ ಉಳಿಸಿ ಕಡಿಮೆ ಬೆಲೆಯ ಷರತ್ತು ತೆಗೆದುಹಾಕಲೇ?';
 return lang==='en'?en+' Reply yes to search, not to order.':lang==='hi'?hi+' हाँ कहने पर केवल खोज होगी।':lang==='kn'?kn+' ಹೌದು ಎಂದರೆ ಹುಡುಕಾಟ ಮಾತ್ರ.':romanHindi(hi+' हाँ कहने पर केवल खोज होगी।');
}

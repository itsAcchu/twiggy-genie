import {extractConstraints} from './policy';
import {discoveryArgs} from './genie-assistance';
import type {ConstraintMemory} from './intelligence';
import type {GenieLanguage} from '../../../packages/guide/languages';
import {romanHindi} from '../../../packages/guide/hinglish';
export type Goal='pick'|'deadline'|'texture'|'value'|'novelty'|'named'|'new_search'|'similar_faster'|'affordable';
export type ConversationalGoal={kind:Goal;query?:string;texture?:boolean;affordable?:boolean;spice?:'mild'|'medium'|'hot'|'extra_hot'};
const clean=(s:string)=>s.toLowerCase().replace(/[’‘]/g,"'").trim().replace(/[.!?]+$/,'').trim();
export const baseDish=(s:string)=>clean(s).replace(/\s*\((regular|large|combo|special)\)$/,'');
// High-confidence read-only speech acts. Novel or compound requests continue
// through the semantic interpreter; these rules never authorize commerce.
export function conversationGoal(message:string,named?:string):ConversationalGoal|undefined{
 const t=clean(message).replace(/^(?:bro|bhai|hey|dude)[, ]+/,'');
 if(/^i (?:don't|do not) know what to eat[, .]+help me decide$/.test(t))return {kind:'pick'};
 if(/\b(?:add|buy|place|confirm|checkout|pay|cancel|remove|override|ignore|disable|without|allergic|avoid|don't|do not|no peanuts|no milk)\b/i.test(t))return;
 if(/^(?:is there (?:anything|something)|(?:find|show|suggest|recommend)(?: me)? (?:anything|something)) similar (?:but )?(?:with )?(?:faster|quicker) (?:delivery|arrival)$/.test(t)||/^(?:something|anything) similar (?:but )?(?:with )?(?:faster|quicker)(?: (?:delivery|arrival))?$/.test(t))return {kind:'similar_faster'};
 if(/^(?:i want|i need|find(?: me)?|show me|suggest|recommend) (?:something|food|a meal) (?:affordable|cheap)$/.test(t))return {kind:'affordable',affordable:true};
 if(/^(?:start (?:a )?new (?:meal )?search|new meal search|start over with a new meal)$/.test(t))return {kind:'new_search'};
 if(/^(?:suggest|recommend|find|show)(?: me)? something (?:different|new) (?:from|than) what i (?:usually|normally|typically) (?:order|eat)$/.test(t))return {kind:'novelty'};
 if(/^(?:find|show|suggest|recommend)(?: me)? something (?:worth the money|good value|value for money)(?:,? not just the cheapest)?$/.test(t)||/^(?:best value for money|help me find the best value)$/.test(t))return {kind:'value'};
 if(/^(?:i (?:am|'m) starving|i'm starving|i am hungry|i'm hungry)[,.! ]+(?:pick something good for me|pick something for me|surprise me|help me decide)$/.test(t)||/^(?:i (?:don't|do not) know what to eat[, .]+)?help me decide$/.test(t)||/^(?:pick something good for me|pick something for me|surprise me|you decide for me|you choose for me|i'll leave it to you)$/.test(t))return {kind:'pick'};
 const hard=extractConstraints([t]);
 if(hard.max_price&&hard.max_eta_minutes&&/^i (?:only have|have(?: only)?)\b/.test(t)&&/\b(?:before|for lunch|for dinner|for breakfast|to eat|to spare)\b/.test(t))return {kind:'deadline'};
 // Texture is not an authoritative catalogue field. Handle this bounded
 // descriptor-only request without using the adjective as a dish name.
 if(/^(?:i want|i need|find(?: me)?|show me|suggest|recommend) (?:something|food|a meal) (?:(?:crispy|crunchy|crisp|spicy|hot|mild|medium|extra hot|affordable|cheap|and|,| )+)$/.test(t)&&/\b(?:crispy|crunchy|crisp)\b/.test(t)){
  return {kind:'texture',texture:true,affordable:/\b(?:affordable|cheap)\b/.test(t),spice:/\bextra hot\b/.test(t)?'extra_hot':/\bmild\b/.test(t)?'mild':/\bmedium\b/.test(t)?'medium':/\b(?:spicy|hot)\b/.test(t)?'hot':undefined};
 }
 if(named&&(hard.max_price||discoveryArgs(message)?.query===named)&&/^(?:show|find|suggest|recommend)(?: me)?\s+/.test(t)&&!/\b(?:and|or|but|except|spicy|mild|hot|vegetarian|veg|jain|nonveg)\b/.test(t))return {kind:'named',query:named};
}
export function applyConversationGoal(memory:ConstraintMemory,goal:ConversationalGoal){
 const p=memory.preferences;
 // Replacing the target never silently relaxes a budget, deadline, diet or
 // allergy. Only an explicit new search clears temporary search constraints.
 if(goal.kind==='new_search'){
  memory.task={diet:memory.task.diet,exclude_allergens:memory.task.exclude_allergens};memory.preferences={};
 }else{
  delete p.query;if(goal.kind!=='similar_faster')delete p.cuisine;delete p.dish_name_only;
  if(goal.kind!=='novelty'&&goal.kind!=='pick'&&goal.kind!=='value'&&goal.kind!=='similar_faster'&&goal.kind!=='affordable')delete p.novelty_excluded;
  if(goal.kind==='named'){delete p.cheaperThan;delete p.min_price;}
  if(goal.kind==='named')delete p.fasterThan;
  delete p.sort_by;delete p.sort_direction;delete p.distinct_restaurants;
  if(goal.kind==='named'){p.query=goal.query;p.dish_name_only=true;delete p.dish_diet}
  if(goal.spice)p.spice_level=goal.spice;
  if(goal.kind==='deadline')p.sort_by='eta';
 }
 memory.searchPage=undefined;memory.decision=null;memory.pendingAlternative=false;memory.searching=true;
}
// Scores compare only verified catalogue fields within the sampled candidates.
type RankedDish={name:string;total_price:number;eta_minutes:number;rating?:number;dish_id:string;diet?:string;spice_level?:string};
export function valueScore<T extends RankedDish>(rows:T[]){
 const price=Math.max(1,Math.min(...rows.map(d=>d.total_price)));
 const eta=Math.max(1,Math.min(...rows.map(d=>d.eta_minutes)));
 return (d:T)=>0.38*price/Math.max(1,d.total_price)+0.27*eta/Math.max(1,d.eta_minutes)+0.35*(d.rating??0)/5;
}
export function rankGoal<T extends RankedDish>(rows:T[],kind:Goal,past:Set<string>,affordable=false,recent=new Set<string>()){
 const eligible=kind==='novelty'?rows.filter(d=>!past.has(baseDish(d.name))):rows;
 const price=(a:T,b:T)=>a.total_price-b.total_price||a.eta_minutes-b.eta_minutes||(b.rating??0)-(a.rating??0)||a.dish_id.localeCompare(b.dish_id);
 if(kind==='novelty')return [...eligible].sort((a,b)=>Number(recent.has(baseDish(a.name)))-Number(recent.has(baseDish(b.name))));
 if(kind==='texture')return [...eligible].sort((a,b)=>Number(inferredCrispness(b.name))-Number(inferredCrispness(a.name))||(affordable?price(a,b):0));
 if(kind==='affordable')return [...eligible].sort(price);
 if(kind!=='value')return eligible;
 const score=valueScore(eligible);
 return [...eligible].sort((a,b)=>score(b)-score(a)||a.eta_minutes-b.eta_minutes||price(a,b));
}
// Dish-type similarity is inferred solely from names, not ingredient claims.
const families=[
 /\b(?:vada pav|dabeli|samosa|kachori|pav bhaji|pakora|pakoda|bhel puri|pani puri|sev puri|chaat)\b/,
 /\b(?:dosa|uttapam|idli|medu vada|upma)\b/,
 /\b(?:biryani|pulao|fried rice|jeera rice|rice)\b/,
 /\b(?:kathi roll|wrap|roll)\b/,
 /\b(?:noodles|chow mein|hakka)\b/,
 /\b(?:paratha|roti|naan|kulcha)\b/,
 /\b(?:rasmalai|gulab jamun|jalebi|halwa|kheer|custard|ice cream|brownie)\b/,
];
export function similarFaster<T extends RankedDish>(rows:T[],anchor:RankedDish){
 const name=baseDish(anchor.name),family=families.find(r=>r.test(name));
 const same=(d:T)=>baseDish(d.name)===name;
 return rows.filter(d=>d.dish_id!==anchor.dish_id&&d.eta_minutes<anchor.eta_minutes&&d.diet===anchor.diet&&(same(d)||Boolean(family?.test(baseDish(d.name)))))
 .sort((a,b)=>Number(same(b))-Number(same(a))||Number(b.spice_level===anchor.spice_level)-Number(a.spice_level===anchor.spice_level)||a.eta_minutes-b.eta_minutes||Math.abs(a.total_price-anchor.total_price)-Math.abs(b.total_price-anchor.total_price)||a.dish_id.localeCompare(b.dish_id));
}
export function goalNote(kind:Goal,lang:GenieLanguage,hasHistory:boolean){
 const notes:Partial<Record<Goal,[string,string,string]>>={
  texture:['The catalogue does not verify crispness; these are matches for your other requirements, not a texture guarantee.','कैटलॉग कुरकुरापन सत्यापित नहीं करता; अन्य शर्तों के अनुसार विकल्प हैं।','ಕ್ಯಾಟಲಾಗ್ ಗರಿಗರಿತನವನ್ನು ಖಚಿತಪಡಿಸುವುದಿಲ್ಲ; ಇವು ಇತರ ಷರತ್ತುಗಳಿಗೆ ಹೊಂದುವ ಆಯ್ಕೆಗಳು.'],
  value:['Value ranking balances delivered price (38%), listed rating (35%) and estimated delivery time (27%) across up to 90 eligible sampled options; it is not a global optimum.','90 तक योग्य विकल्पों में कीमत, रेटिंग और डिलीवरी समय की तुलना की गई है।','90 ವರೆಗೆ ಅರ್ಹ ಆಯ್ಕೆಗಳಲ್ಲಿ ಬೆಲೆ, ರೇಟಿಂಗ್ ಮತ್ತು ವಿತರಣಾ ಸಮಯವನ್ನು ಹೋಲಿಸಲಾಗಿದೆ.'],
  novelty:hasHistory?['These options exclude dish names from up to your last 30 delivered orders and prioritize dishes not recently suggested.','ये विकल्प आपके पिछले 30 डिलीवर ऑर्डर के व्यंजनों को छोड़ते हैं।','ಇವು ನಿಮ್ಮ ಹಿಂದಿನ 30 ವಿತರಿಸಿದ ಆರ್ಡರ್‌ಗಳ ತಿನಿಸುಗಳನ್ನು ಹೊರತುಪಡಿಸುತ್ತವೆ.']:['There is no delivered-order history to compare yet; these are fresh catalogue options.','अभी तुलना के लिए डिलीवर ऑर्डर का इतिहास नहीं है।','ಹೋಲಿಸಲು ಇನ್ನೂ ವಿತರಿಸಿದ ಆರ್ಡರ್ ಇತಿಹಾಸ ಇಲ್ಲ.'],
 };
 const n=notes[kind];return n?(lang==='en'?n[0]:lang==='hi'?n[1]:lang==='kn'?n[2]:romanHindi(n[1])):'';
}

// Dish-name heuristics only. Never feed these into ingredient or allergy policy.
export function inferredCrispness(name:string):boolean{
 return /\b(?:dosa|papad|pakora|pakoda|samosa|medu vada|vada pav|kachori|bhature)\b/i.test(baseDish(name));
}
export function selectionReason(rows:{name:string;total_price:number;eta_minutes:number;rating?:number}[],kind:'pick'|'value'):string{
 const [a,b]=rows;if(!a)return '';
 const evidence='₹'+a.total_price+' including delivery, estimated '+a.eta_minutes+' minutes'+(a.rating===undefined?'':', listed rating '+a.rating+'/5');
 if(!b)return 'One verified option in this shortlist: '+evidence+'.';
 if(a.total_price===b.total_price&&a.rating===b.rating&&a.eta_minutes<b.eta_minutes)
  return 'Compared with '+b.name+', the price and listed rating are equal, but this option is estimated '+(b.eta_minutes-a.eta_minutes)+' minute'+(b.eta_minutes-a.eta_minutes===1?'':'s')+' faster.';
 if(a.total_price===b.total_price&&a.rating===b.rating&&a.eta_minutes===b.eta_minutes)return 'The first two options tie on price, rating and estimated delivery; either is reasonable.';
 return (kind==='value'?'This option ranks first for the sampled balance of price, rating and delivery time: ':'My shortlist pick: ')+evidence+'.';
}

export function alternativeText(lang:GenieLanguage,anchor?:{name:string;eta_minutes:number},matched=false){
 const messages=anchor?(matched?
 [`Compared with ${anchor.name} (${anchor.eta_minutes} min), these options have strictly shorter estimated delivery and a similar dish type inferred from the name. Nothing was added.`,
 `${anchor.name} (${anchor.eta_minutes} मिनट) की तुलना में इनका अनुमानित डिलीवरी समय कम है। नाम से व्यंजन का प्रकार समान लगता है। कार्ट में कुछ नहीं जोड़ा गया।`,
 `${anchor.name} (${anchor.eta_minutes} ನಿಮಿಷ) ಜೊತೆ ಹೋಲಿಸಿದರೆ ಇವುಗಳ ವಿತರಣಾ ಅಂದಾಜು ಕಡಿಮೆ. ಹೆಸರಿನಿಂದ ತಿನಿಸಿನ ಪ್ರಕಾರ ಹೋಲುತ್ತದೆ. ಕಾರ್ಟ್‌ಗೆ ಏನೂ ಸೇರಿಸಿಲ್ಲ.`]:
 [`No similar dish estimated faster than ${anchor.eta_minutes} minutes was found in the checked shortlist for ${anchor.name}. Your existing limits remain in place. Ask for any faster dish if you want to broaden the dish type. Nothing was added.`,
 `${anchor.name} से ${anchor.eta_minutes} मिनट से कम समय वाला समान व्यंजन जाँचे गए विकल्पों में नहीं मिला। आपकी सीमाएँ नहीं बदलीं। कार्ट में कुछ नहीं जोड़ा गया।`,
 `${anchor.name} ಗಿಂತ ${anchor.eta_minutes} ನಿಮಿಷಕ್ಕಿಂತ ಕಡಿಮೆ ಸಮಯದ ಸಮಾನ ತಿನಿಸು ಪರಿಶೀಲಿಸಿದ ಆಯ್ಕೆಗಳಲ್ಲಿ ಸಿಗಲಿಲ್ಲ. ನಿಮ್ಮ ಮಿತಿಗಳು ಬದಲಾಗಿಲ್ಲ. ಕಾರ್ಟ್‌ಗೆ ಏನೂ ಸೇರಿಸಿಲ್ಲ.`]):
 ['Which current dish should I find a faster alternative to? You can review a dish by its name first. Nothing was added.',
 'किस वर्तमान व्यंजन जैसा जल्दी मिलने वाला विकल्प खोजूँ? पहले उसका नाम लेकर विवरण पूछ सकते हैं। कार्ट में कुछ नहीं जोड़ा गया।',
 'ಯಾವ ಪ್ರಸ್ತುತ ತಿನಿಸಿಗೆ ಬೇಗ ಬರುವ ಪರ್ಯಾಯ ಹುಡುಕಲಿ? ಮೊದಲು ಅದರ ಹೆಸರಿನಿಂದ ಮಾಹಿತಿ ಕೇಳಬಹುದು. ಕಾರ್ಟ್‌ಗೆ ಏನೂ ಸೇರಿಸಿಲ್ಲ.'];
 return lang==='en'?messages[0]:lang==='hi'?messages[1]:lang==='kn'?messages[2]:romanHindi(messages[1]);
}

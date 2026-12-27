import {looksLikeDishPhrase,requestsEggCategory,searchControls} from './search-compiler';
import {closureText} from './availability';
import {extractConstraints} from './policy';
import type {GenieSuggestion} from '../../../packages/guide/assistant';
import {romanHindi} from '../../../packages/guide/hinglish';
import type {GenieLanguage} from '../../../packages/guide/languages';
import {tr,previewReply,spiceReply} from './reply-language';
type Call=(name:string,args:Record<string,unknown>)=>Promise<any>;
type Selection={query?:string;cuisine?:string;quantity:number;nameMatch?:string;restaurantMatch?:string;maxQuantity?:number};
const cuisines=['south indian','north indian','chinese','street food','healthy','seafood','biryani','desserts'];
const qtyWords:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
const words=(s:string)=>s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(Boolean);
const matches=(name:string,query:string)=>words(query).every(w=>words(name).some(n=>n===w||n===w+'s'||w===n+'s'));
/** Conservative structured requests. Unknown modifiers and conversational requests go to the LLM. */
export function catalogSelection(message:string):Selection|null{
 let t=message.toLowerCase().trim().replace(/[.!?]+$/,'');
 if(/\b(?:swap|replace|remove|instead|change|what|compare|recommendations|track|cancel|why|how|weather|group|friend)\b/.test(t))return null;
 const from=t.match(/^order from (.+?),?\s+(?:whatever they recommend|anything they recommend|anything)$/);
 if(from)return {query:from[1].replace(/,$/,''),restaurantMatch:from[1].replace(/,$/,''),quantity:1};
 const hard=extractConstraints([t]);
 // Only remove constraints recognized by the policy, never swallow arbitrary modifiers.
 if(hard.max_price)t=t.replace(/\b(?:under|below|at most|up to|within|budget(?: of)?)\s*₹?\s*\d[\d,]*(?:\s*(?:rupees|rs\.?|inr))?/g,' ');
 if(hard.exclude_allergens?.length)t=t.replace(/(?:,?\s*)(?:without|no|avoid|i am allergic to|i'm allergic to|allergic to)\s+(?:peanuts?|tree nuts?|milk|dairy|eggs?|gluten|soy|shellfish|prawns?|sesame|mustard|fish)\b/g,' ').replace(/\b(?:gluten|dairy)[ -]free\b/g,' ');
 t=t.replace(/[,\s]+/g,' ').trim();
 const requested=/^(?:order(?: me)?|get me|i want|i would like|give me|bring me)\s+/.test(t);
 t=t.replace(/^(?:order(?: me)?|get me|i want|i would like|give me|bring me)\s+/,'').replace(/\s+please$/,'').trim();
 let quantity=1;
 const suffix=t.match(/\s+for (\d+|one|two|three|four|five|six|seven|eight|nine|ten)$/);
 if(suffix){quantity=qtyWords[suffix[1]]??Number(suffix[1]);t=t.slice(0,suffix.index).trim()}
 const prefix=t.match(/^(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+/);
 if(prefix){quantity=qtyWords[prefix[1]]??Number(prefix[1]);t=t.slice(prefix[0].length)}
 t=t.replace(/^a[n]?\s+/,'').trim();
 if(!Number.isInteger(quantity)||quantity<1||quantity>100)return null;
 // Broad meal requests choose only when diet/cuisine/price supplies useful guidance.
 if(/^(?:(?:light|vegetarian|veg|jain|nonveg|eggetarian)\s+)*(?:lunch|dinner|breakfast|meal|food)$/.test(t)&&((hard.diet||hard.max_price)||requested)){
  if(/\blight\b/.test(t))return {quantity,cuisine:undefined};
  return {quantity};
 }
 const cuisine=cuisines.find(c=>t===c||t===c+' food'||t===c+' meal'||t===c+' cuisine'||(c==='desserts'&&t==='dessert'));
 if(cuisine)return {quantity,cuisine};
 // Named dishes only, with explicit request or recognizable dish noun. Exact word
 // matching after fuzzy search protects against choosing an unrelated dish.
 t=t.replace(/\s+for (?:the )?(?:office|team|family)$/,'').trim();
 if(/^[a-z][a-z ]{1,65}$/.test(t)&&/\b(?:biryanis?|rice|curr(?:y|ies)|dosa|idli|vada|noodles?|paneer|paratha|roti|dal|pulao|samosa|chutney|sandwich|salad|pizza|burger|chicken|fish|prawn|egg|soup)\b/.test(t)&&! /\b(?:spicy|less|more|with|without|no|and|or|cheap|best|near|minutes|under)\b/.test(t)){
  const name=t.replace(/\bbiryanis\b/g,'biryani').replace(/\bcurries\b/g,'curry');
  return {query:name,nameMatch:name,quantity};
 }
 return null;
}
// A named browse request preserves its full wording as evidence. The search
// tool resolves spelling against its own catalogue rather than trusting a
// model to drop words or invent a substitution.
export function namedDishDiscovery(message:string){
 message=searchControls(message).rest;
 if(requestsEggCategory(message))return undefined;
 const requested=/^(?:(?:please|ok(?:ay)?)[, ]+)?(?:i (?:want|need|would like|feel like(?: eating)?)|(?:can|could) you (?:find|show|suggest|recommend)|find|show(?: me)?|suggest|recommend|give me)\s+(.+)$/i.exec(message.trim())?.[1];
 if(!requested||/\b(?:order|add|buy|replace|without any(?:thing)? other|instead of)\b/i.test(requested))return undefined;
 const target=requested.replace(/^(?:(?:me|some|a|an|the|good|nice|tasty|best|spicy|mild|hot|non[ -]?veg(?:etarian)?|veg(?:etarian)?|jain)\s+)+/i,'');
 let name=target.replace(/[.!?]+$/,'').trim();
 const hard=extractConstraints([name]);
 if(hard.max_price)name=name.replace(/\s+(?:under|below|within|at most|up to)\s*₹?\s*\d[\d,]*(?:\s*(?:rupees?|rs\.?|inr))?$/i,'');
 if(hard.max_eta_minutes)name=name.replace(/\s+(?:in|within|under|at most|up to)\s+\d+\s*(?:minutes?|mins?)$/i,'');
 name=name.replace(/\s+(?:dishes|items|options|choices)$/i,'');
 const selection=catalogSelection('i want '+name);
 if(selection?.nameMatch)return selection.nameMatch;
 if(selection?.cuisine==='biryani'&&/^biryani$/i.test(name))return name;
 return !selection&&looksLikeDishPhrase(name)?name:undefined;
}
export async function runCatalogRequest(message:string,call:Call,lang:GenieLanguage='en'){
 if(/^(?:something (?:nice|good|tasty)|anything (?:nice|good|tasty)|i am hungry|i'm hungry|food)[.!?\s]*$/i.test(message.trim()))return {text:tr(lang,'What kind of food are you in the mood for—something spicy, a light meal, or a particular cuisine?')};
 const request=catalogSelection(message);if(!request)return null;
 const cart=await call('view_cart',{});if(!Array.isArray(cart?.items))return {text:tr(lang,'I could not read your cart. Please try again.')};
 if(cart.items.length)return {text:tr(lang,'You already have items in your cart. Should I keep them or replace them?')};
 const hard=extractConstraints([message]);const budget=Math.min(cart.budget,hard.max_price??Infinity);
 const result=await call('search_restaurants',{...(request.query?{query:request.query}:{}),...(request.nameMatch?{dish_name_only:true}:{}),...(request.cuisine?{cuisine:request.cuisine}:{}),quantity:request.quantity,...(Number.isFinite(budget)?{max_price:budget}:{}),limit:30});
 if(!Array.isArray(result?.results))return {text:tr(lang,'I could not search the menu. Please try again.')};
 const candidates=result.results.filter((r:any)=>(!request.nameMatch||matches(r.dish.name,request.nameMatch))&&(!request.restaurantMatch||matches(r.name,request.restaurantMatch)));
 const chosen=candidates.find((r:any)=>Number.isFinite(r.dish.total_price)&&r.dish.total_price<=budget);
 if(!chosen){
  const closed=closureText(result,lang);if(closed)return {text:closed,actions:['home' as const]};
  if(candidates.length)return {text:tr(lang,'I found matching dishes but the requested quantity exceeds your budget. I cannot add them. Would you like fewer portions or a different dish?')};
  // For an unavailable exact request, offer actual eligible related dishes
  // for the same quantity, never silently substitute or mutate.
  const recovery=request.nameMatch&&['chicken','paneer','dosa','rice','fish','egg','mutton','prawn','noodles','paratha','biryani'].find(k=>matches(request.nameMatch!,k)&&request.nameMatch!==k);
  if(recovery){
   const meat=['chicken','fish','mutton','prawn'].includes(recovery);
   const alternative=await call('search_restaurants',{query:recovery,dish_name_only:true,quantity:request.quantity,...(Number.isFinite(budget)?{max_price:budget}:{}),...(meat?{dish_diet:'nonveg'}:{}),limit:30});
   const suggestions:GenieSuggestion[]=[];const seen=new Set<string>();
   for(const row of Array.isArray(alternative?.results)?alternative.results:[]){
    const d=row.dish;if(!d||!row.name||!d.dish_id||!matches(d.name,recovery)||(meat&&d.diet!=='nonveg')||!Number.isFinite(d.price)||!Number.isFinite(d.total_price))continue;
    // The MCP quote already prices the requested quantity and one delivery fee.
    const total=d.total_price;
    if(total>budget||seen.has(d.dish_id))continue;
    seen.add(d.dish_id);suggestions.push({dish_id:d.dish_id,name:d.name,restaurant_name:row.name,restaurant_id:row.restaurant_id,rating:d.rating,quantity:request.quantity,price:d.price,total_price:total,eta_minutes:d.eta_minutes,diet:d.diet,jain_friendly:d.jain_friendly,spice_level:d.spice_level,allergens:d.allergens,allergen_data_complete:d.allergen_data_complete});
    if(suggestions.length===3)break;
   }
   if(suggestions.length){
    const copy=['The exact requested dish is not available within your current constraints. Here are eligible related dishes for the same quantity, with delivery included. Would you like one of these alternatives? Nothing has been added.','आपकी वर्तमान सीमाओं में व्यंजन उपलब्ध नहीं है। उसी मात्रा में डिलीवरी सहित ये संबंधित योग्य व्यंजन हैं। क्या इनमें से कोई विकल्प चाहेंगे? कार्ट में कुछ नहीं जोड़ा गया।','ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಮಿತಿಗಳಲ್ಲಿ ವಿನಂತಿಸಿದ ತಿನಿಸು ಲಭ್ಯವಿಲ್ಲ. ಅದೇ ಪ್ರಮಾಣಕ್ಕೆ ವಿತರಣೆ ಸೇರಿದಂತೆ ಇವು ಹೊಂದುವ ತಿನಿಸುಗಳು. ಇವುಗಳಲ್ಲಿ ಒಂದು ಆಯ್ಕೆ ಬೇಕೇ? ಕಾರ್ಟ್‌ಗೆ ಏನೂ ಸೇರಿಸಿಲ್ಲ.'];
    const text=lang==='hinglish'?romanHindi(copy[1]):copy[lang==='hi'?1:lang==='kn'?2:0];
    const lines=suggestions.map((d,i)=>`${i+1}. **${d.quantity} × ${d.name}** — ${d.restaurant_name} · ₹${d.total_price} · ${d.eta_minutes} min`).join('\n');
    return {text:text+'\n\n'+lines,suggestions};
   }
  }
  return {text:tr(lang,'I could not find a matching available dish that meets your diet, allergy, delivery and budget requirements. Would you like a safe alternative?')};
 }
 const updated=await call('add_to_cart',{dish_id:chosen.dish.dish_id,quantity:request.quantity});
 if(!Array.isArray(updated?.items))return {text:tr(lang,'I could not add that dish under your current constraints. Your cart is unchanged.')};
 const preview=await call('preview_order',{});
 if(!preview?.confirmation_id)return {text:tr(lang,'I updated your cart, but could not validate a preview. Please review the cart again.')};
 const items=preview.items.map((i:any)=>`${i.quantity} × ${i.name}`).join(', ');
 return {preview,text:previewReply(lang,preview.total,preview.eta_minutes,items)};
}

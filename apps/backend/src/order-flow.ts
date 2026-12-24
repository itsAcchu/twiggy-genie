import {closureText} from './availability';
import {romanHindi} from '../../../packages/guide/hinglish';
import {extractConstraints,type Constraints} from './policy';
import type {GenieLanguage} from '../../../packages/guide/languages';
import {tr,previewReply,spiceReply} from './reply-language';

type Call=(name:string,args:Record<string,unknown>)=>Promise<unknown>;
type Item={cart_item_id:string;dish_id:string;name:string;quantity:number;spice_level:string;price:number;restaurant_name:string};
type Cart={items:Item[];budget:number;total:number;eta_minutes:number;version?:number;subtotal?:number;delivery_fee?:number};
type Candidate={dish:{dish_id:string;spice_level:string;price:number;total_price:number}};
type Preview=Cart&{confirmation_id:string};
type Outcome={text:string;preview?:Preview;budgetConflict?:{quantity:number}};
type Intent={kind:'select';spice?:'hot'|'medium'|'mild'}|{kind:'less_spicy'}|{kind:'quantity';quantity:number};

// Only handle unambiguous, explicitly delegated requests. Everything else goes
// to the language model; unknown modifiers must not be silently discarded.
export function simpleOrderIntent(message:string):Intent|null{
 const t=message.toLowerCase().replace(/[’]/g,"'").replace(/[.!?]+$/,'').trim();
 if(/^(?:make it |something |can you make it )?less spicy$/.test(t))return {kind:'less_spicy'};
 const qty=t.match(/^make it (?:for )?(\d+|one|two|three|four|five|six)(?: people| portions)?$/);
 if(qty){const n=({one:1,two:2,three:3,four:4,five:5,six:6} as Record<string,number>)[qty[1]]??Number(qty[1]);if(n>=1&&n<=100)return {kind:'quantity',quantity:n}}
 const m=t.match(/^order (?:me )?(?:something|anything|a meal)(?:\s+(spicy|mild|medium spicy))?\b(.*)$/);
 if(!m)return null;
 const rest=m[2]
  .replace(/\b(?:under|below|up to|at most)\s*₹?\s*\d[\d,]*/g,' ')
  .replace(/\b(?:that arrives |arriving |delivered )?(?:in|within|under)\s*\d+\s*(?:minutes?|mins?)\b/g,' ')
  .replace(/\b(?:i'm|i am)\s+(?:vegetarian|veg|jain|eggetarian)\b/g,' ')
  .replace(/\b(?:no|without|avoid)\s+(?:peanuts?|groundnuts|milk|dairy|eggs?|gluten|soy|sesame|mustard|cashews|almonds|tree nuts|shellfish|fish|prawns)\b/g,' ')
  .replace(/[,\s]+/g,'').trim();
 if(rest)return null;
 // Ensure every parsed restriction is actually represented in the hard policy.
 const hard=extractConstraints([t]);
 if(/\b(?:under|below|up to|at most)\s*₹?\s*\d/.test(t)&&hard.max_price===undefined&&!/\b(?:under|within)\s*\d+\s*(?:minutes?|mins?)/.test(t))return null;
 if(/₹/.test(t)&&hard.max_price===undefined)return null;
 if(/\b(?:minutes?|mins?)\b/.test(t)&&hard.max_eta_minutes===undefined)return null;
 return {kind:'select',spice:m[1]==='spicy'?'hot':m[1]==='medium spicy'?'medium':m[1]==='mild'?'mild':undefined};
}
function cartResult(value:unknown):Cart|null{
 const v=value as Cart|null;
 return v&&Array.isArray(v.items)&&typeof v.total==='number'?v:null;
}
function candidates(value:unknown):Candidate[]|null{
 const v=value as {results?:Candidate[]}|null;
 return v&&Array.isArray(v.results)?v.results:null;
}
const ranks:Record<string,number>={mild:0,medium:1,hot:2,extra_hot:3};

function budgetError(result:unknown){
 const r=result as {details?:{type?:string;text?:string}[]}|null;
 for(const part of Array.isArray(r?.details)?r.details:[]){try{const e=JSON.parse(part.text??'');const d=e.details;if(e.code==='BUDGET_EXCEEDED'&&Number.isSafeInteger(d?.requested_total_paise)&&Number.isSafeInteger(d?.budget_paise)&&d.requested_total_paise>d.budget_paise)return d as {requested_total_paise:number;budget_paise:number};}catch{}}
 return null;
}
export function budgetConflict(lang:GenieLanguage,item:Pick<Item,'name'|'price'>,quantity:number,totalPaise:number,budgetPaise:number,offerAlternatives=true):Outcome{
 const total=totalPaise/100,budget=budgetPaise/100,excess=(totalPaise-budgetPaise)/100,subtotal=Math.round(item.price*100)*quantity/100,fee=total-subtotal;
 const affordable=Math.min(100,Math.max(0,Math.floor((budgetPaise-Math.round(fee*100))/Math.max(1,Math.round(item.price*100)))));
 const copy=[`Changing to ${quantity} × ${item.name} would cost ₹${subtotal} + ₹${fee} delivery = **₹${total}**, exceeding your ₹${budget} budget by **₹${excess}**. Your existing cart is unchanged. At this price, the budget covers at most ${affordable} portion(s).`,`${quantity} × ${item.name} की कीमत ₹${subtotal} + ₹${fee} डिलीवरी = **₹${total}** होगी। ₹${budget} बजट से **₹${excess}** अधिक है। कार्ट नहीं बदला। इस कीमत पर अधिकतम ${affordable} हिस्से बजट में हैं।`,`${quantity} × ${item.name} ಬೆಲೆ ₹${subtotal} + ₹${fee} ವಿತರಣೆ = **₹${total}**. ₹${budget} ಬಜೆಟ್‌ಗಿಂತ **₹${excess}** ಹೆಚ್ಚು. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ. ಈ ಬೆಲೆಗೆ ಗರಿಷ್ಠ ${affordable} ಭಾಗಗಳು ಬಜೆಟ್‌ನಲ್ಲಿವೆ.`];
 const questions=[
  ' Would you like cheaper alternatives for '+quantity+' portions?',
  ' क्या '+quantity+' हिस्सों के लिए सस्ते विकल्प चाहेंगे?',
  ' '+quantity+' ಭಾಗಗಳಿಗೆ ಕಡಿಮೆ ಬೆಲೆಯ ಆಯ್ಕೆಗಳು ಬೇಕೇ?',
 ];
 const i=lang==='en'?0:lang==='kn'?2:1;
 const text=copy[i]+(offerAlternatives?questions[i]:'');
 return {text:lang==='hinglish'?romanHindi(text):text,budgetConflict:{quantity}};
}
export async function runSimpleOrder(message:string,previousUserMessage:string|undefined,call:Call,lang:GenieLanguage='en',hard:Constraints={}):Promise<Outcome|null>{
 const intent=simpleOrderIntent(message);if(!intent)return null;
 const cart=cartResult(await call('view_cart',{}));
 if(!cart)return {text:tr(lang,'I could not read your cart. Please try again.')};
 if(intent.kind==='select'&&cart.items.length)return {text:tr(lang,'You already have items in your cart. Should I replace them or keep them?')};
 if(intent.kind==='quantity'){
  if(cart.items.length!==1)return {text:cart.items.length?tr(lang,'Which dish should I change the quantity of?'):tr(lang,'Which dish would you like to order?')};
  const item=cart.items[0];
  const requested=Math.round(cart.total*100)+Math.round(item.price*100)*(intent.quantity-item.quantity);
  const budget=Math.round(Math.min(cart.budget,hard.max_price??Infinity)*100);
  if(requested>budget&&Number.isFinite(requested)&&Number.isFinite(budget))return budgetConflict(lang,item,intent.quantity,requested,budget);
  const result=await call('update_cart',{cart_item_id:item.cart_item_id,quantity:intent.quantity,...(Number.isInteger(cart.version)?{expected_version:cart.version}:{})});
  const updated=cartResult(result);
  if(!updated){const bill=budgetError(result);if(bill)return budgetConflict(lang,item,intent.quantity,bill.requested_total_paise,bill.budget_paise);return {text:tr(lang,'I could not change the quantity within your cart constraints. Your previous cart is unchanged.')};}
 }else{
  const old=cart.items[0];
  if(intent.kind==='less_spicy'&&cart.items.length>1)return {text:tr(lang,'Which dish in your cart should be less spicy?')};
  if(intent.kind==='less_spicy'&&!old){
   const prior=previousUserMessage&&simpleOrderIntent(previousUserMessage);
   if(!prior||prior.kind!=='select'||prior.spice!=='hot')return {text:tr(lang,'Which dish would you like to make less spicy?')};
  }
  const upper=old?ranks[old.spice_level]:2;
  if(intent.kind==='less_spicy'&&upper===0)return {text:tr(lang,'Your dish is already mild. Would you like a different dish?')};
  const levels=intent.kind==='select'?[intent.spice]:upper>=2?['medium','mild']:['mild'];
  let chosen:Candidate|undefined;
  for(const level of levels){
   const data=await call('search_restaurants',{...(level?{spice_level:level}:{}),limit:30});
   const closed=closureText(data,lang);if(closed)return {text:closed};
   const found=candidates(data);
   if(!found)return {text:tr(lang,'I could not search the menu. Please try again.')};
   chosen=found.find(({dish})=>(intent.kind==='select'||(ranks[dish.spice_level]<upper&&dish.dish_id!==old?.dish_id))&&
    dish.total_price+dish.price*((old?.quantity??1)-1)<=cart.budget);
   if(chosen)break;
  }
  if(!chosen)return {text:tr(lang,'I could not find a suitable dish that meets your constraints. Your cart is unchanged.')};
  const changed=cartResult(await call(old?'replace_cart_item':'add_to_cart',{
   ...(old?{cart_item_id:old.cart_item_id}:{}),dish_id:chosen.dish.dish_id,quantity:old?.quantity??1
  }));
  if(!changed)return {text:tr(lang,'The suggested dish could not be added under your cart constraints. Your previous cart is unchanged.')};
 }
 const p=await call('preview_order',{}) as Preview|null;
 if(!p?.confirmation_id||!cartResult(p))return {text:tr(lang,'I updated your cart, but could not validate a checkout preview. Please request a new preview before ordering.')};
 const items=p.items.map(i=>`- ${i.quantity} × ${i.name} (${spiceReply(lang,i.spice_level)}) — ₹${i.price*i.quantity}`).join('\n');
 return {preview:p,text:previewReply(lang,p.total,p.eta_minutes,items,p.items[0].restaurant_name)};
}

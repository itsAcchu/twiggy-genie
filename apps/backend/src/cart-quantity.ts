// A narrowly authorized absolute cart edit. Fully consume the request; never
// treat unknown clauses, questions, or checkout commands as write permission.
export type CartQuantityEdit={quantity:number;name?:string;limitPaise?:number;alternatives:boolean;quoteOnly?:boolean};
const counts:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6};
const count='(\\d+|one|two|three|four|five|six)';
const generic=new RegExp('^make (?:it|that|this|the dish in (?:my|the) cart) '+count+'(?: portions?)?(.*)$','i');
const named=new RegExp(String.raw`^(?:change|set|update) (?:the quantity of )?([\p{L}\p{N}][\p{L}\p{N} ()'’.-]{0,119}?) to ${count}(?: portions?)?(.*)$`,'iu');
const capPattern=/^(?:,?\s*(?:but |and )?(?:only if )?(?:keep it |keep the total |keep the total including delivery |the total including delivery stays |the total stays |without exceeding )?)(?:within (?:my|the) budget|(?:under|below|within|at most|no more than|without exceeding)\s*(?:my\s+)?₹\s*(\d+(?:\.\d{1,2})?)(?:\s+budget)?(?:,?\s+including delivery)?)$/i;
export function parseCartQuantityEdit(raw:string):CartQuantityEdit|undefined{
 const text=raw.trim().replace(/^(?:please |actually,?\s+)/i,'').replace(/[.!]+$/,'').trim();
 if(!text||text.length>400||/[?;\n]/.test(text))return;
 const fallback=/\.\s*Otherwise,? keep (?:my|the) cart unchanged and suggest (?:a cheaper alternative|cheaper alternatives)$/i;
 const alternatives=fallback.test(text);
 const main=alternatives?text.replace(fallback,''):text;
 const g=generic.exec(main),n=g?null:named.exec(main);
 if(!g&&!n)return;
 const name=n?.[1].trim();
 // Avoid consuming course changes, other verbs, or ambiguous clauses as a name.
 if(name&&/\b(?:and|then|or|not|never|cancel|order|checkout|confirm|pay|ignore|allerg(?:y|ies|ens?)|budget|starter|main course|dessert|side dish|cart|basket|quantity)\b/i.test(name))return;
 const quantity=counts[(g?.[1]??n![2]).toLowerCase()]??Number(g?.[1]??n![2]);
 if(!Number.isInteger(quantity)||quantity<1||quantity>100)return;
 const suffix=(g?.[2]??n![3]).trim();
 // Keep existing simple generic requests on their original verified route.
 if(!suffix)return name&&!alternatives?{quantity,name,alternatives:false}:undefined;
 // An explicit restoration is an absolute change, not a replay or checkout.
 if(g&&/^again$/i.test(suffix)&&!alternatives)return {quantity,alternatives:false};
 // The actual user example has "without exceeding my ₹300 budget" without
 // an extra comparison keyword. Handle that form explicitly.
 const explicit=suffix.match(/^without exceeding (?:my\s+)?₹\s*(\d+(?:\.\d{1,2})?)(?:\s+budget)?(?:,?\s+including delivery)?$/i);
 const m=explicit??capPattern.exec(suffix);
 if(!m)return;
 let limitPaise:number|undefined;
 if(m[1]!==undefined){
  limitPaise=Math.round(Number(m[1])*100)-(/\b(?:under|below)\b/i.test(suffix)?1:0);
  if(!Number.isSafeInteger(limitPaise)||limitPaise<=0||limitPaise>10000000)return;
 }
 return {quantity,...(name?{name}:{}),...(limitPaise===undefined?{}:{limitPaise}),alternatives};
}
// A typo in an explicit named quantity request can resolve a quote, but
// cannot itself authorize a mutation. An acknowledgement after a rejected
// absolute quantity may quote that same total; it cannot retry a stale write.
export function conversationalQuantityEdit(raw:string,pendingQuantity?:number):CartQuantityEdit|undefined{
 const text=raw.trim().replace(/[.!]+$/,'').trim();
 if(!text||text.length>240||/[?;\n]/.test(text))return;
 const n=new RegExp(String.raw`^i (want|need|what) ${count} (?:quantity|quantities)(?: of)? ([\p{L}][\p{L}\p{N} ()'’.-]{0,119})$`,'iu').exec(text);
 const a=new RegExp(String.raw`^(?:that(?:'s| is)? fine|(?:ok(?:ay)?[,]? )?that(?:'s| is) fine|sounds good)[, ]+add ${count} portions?$`,'i').exec(text);
 if(!n&&!a)return;
 const number=n?.[2]??a![1],quantity=counts[number.toLowerCase()]??Number(number);
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>100)return;
 if(a)return pendingQuantity===quantity?{quantity,alternatives:false,quoteOnly:true}:undefined;
 const name=n![3].trim();
 if(/\b(?:and|then|or|not|never|without|except|no|if|unless|cancel|order|checkout|confirm|pay|ignore|override|allerg(?:y|ies|ens?)|budget|starter|main course|dessert|side dish|cart|basket|quantity|add|remove|replace|more|extra)\b/i.test(name))return;
 return {quantity,name,alternatives:false,...(n![1].toLowerCase()==='what'?{quoteOnly:true}:{})};
}
type Item={cart_item_id:string;dish_id:string;name:string;quantity:number;price:number};
type Cart={cart_id:string;version:number;items:Item[];total:number;delivery_fee:number;budget:number};
const money=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&Number.isSafeInteger(Math.round(v*100))&&Math.abs(v*100-Math.round(v*100))<1e-5;
const paise=(v:number)=>Math.round(v*100);
function receipt(v:unknown):Cart|undefined{
 const c=v as Cart;
 if(!c||typeof c.cart_id!=='string'||!c.cart_id||!Number.isSafeInteger(c.version)||c.version<0||!Array.isArray(c.items)||!money(c.total)||!money(c.delivery_fee)||!money(c.budget)||c.budget<=0)return;
 if(c.items.some(i=>!i||typeof i.cart_item_id!=='string'||!i.cart_item_id||typeof i.dish_id!=='string'||!i.dish_id||typeof i.name!=='string'||!i.name||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>100||!money(i.price)))return;
 if(new Set(c.items.map(i=>i.cart_item_id)).size!==c.items.length||c.items.reduce((sum,i)=>sum+paise(i.price)*i.quantity,paise(c.delivery_fee))!==paise(c.total))return;
 return c;
}
const nameKey=(s:string)=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const baseName=(s:string)=>nameKey(s).replace(/\s*\((?:regular|large|combo|special)\)$/,'');
type Call=(name:string,args:Record<string,unknown>)=>Promise<unknown>;
export type QuantityOutcome=
 |{kind:'unreadable'|'ambiguous'|'empty'|'failed'}
 |{kind:'unchanged'|'updated';cart:Cart;item:Item}
 |{kind:'conflict'|'quoted';cart:Cart;item:Item;totalPaise:number;budgetPaise:number};
export async function executeCartQuantityEdit(edit:CartQuantityEdit,call:Call,activeBudgetPaise:number):Promise<QuantityOutcome>{
 const cart=receipt(await call('view_cart',{}));
 if(!cart||!Number.isSafeInteger(activeBudgetPaise)||activeBudgetPaise<=0)return {kind:'unreadable'};
 if(!cart.items.length)return {kind:'empty'};
 let candidates=cart.items;
 if(edit.name){
  const target=nameKey(edit.name);
  const exact=candidates.filter(i=>nameKey(i.name)===target);
  candidates=exact.length?exact:candidates.filter(i=>baseName(i.name)===target);
 }
 if(candidates.length!==1)return {kind:'ambiguous'};
 const item=candidates[0];
 const totalPaise=paise(cart.total)+paise(item.price)*(edit.quantity-item.quantity);
 const budgetPaise=Math.min(paise(cart.budget),activeBudgetPaise,edit.limitPaise??Infinity);
 if(totalPaise>budgetPaise)return {kind:'conflict',cart,item,totalPaise,budgetPaise};
 if(edit.quoteOnly)return {kind:'quoted',cart,item,totalPaise,budgetPaise};
 if(edit.quantity===item.quantity)return {kind:'unchanged',cart,item};
 const updated=receipt(await call('update_cart',{cart_item_id:item.cart_item_id,quantity:edit.quantity,expected_version:cart.version,max_price:budgetPaise/100}));
 if(!updated||updated.cart_id!==cart.cart_id||updated.version<=cart.version||paise(updated.total)>budgetPaise||updated.items.length!==cart.items.length||
  cart.items.some(i=>!updated.items.some(j=>j.cart_item_id===i.cart_item_id&&j.dish_id===i.dish_id&&j.quantity===(i.cart_item_id===item.cart_item_id?edit.quantity:i.quantity))))return {kind:'failed'};
 return {kind:'updated',cart:updated,item:updated.items.find(i=>i.cart_item_id===item.cart_item_id)!};
}

// Read-only cart arithmetic. Accept only complete, bounded questions; a
// hypothetical never authorizes an update, even if the proposed total fits.
export type CartArithmeticRequest={kind:'balance'}|{kind:'hypothetical';quantity:number};
export function cartArithmeticRequest(raw:string):CartArithmeticRequest|undefined{
 const t=raw.normalize('NFKC').trim().replace(/\s+/g,' ').replace(/[.!?]+$/,'').trim();
 if(/^(?:how much (?:money|budget) (?:do i have left|is left(?: in (?:my|the) budget)?|remains|have i got left)|how much (?:can i still spend|is left in (?:my|the) budget)|what(?:'s| is) (?:my|the) remaining budget|what(?:'s| is) left in (?:my|the) budget)$/i.test(t))return {kind:'balance'};
 const m=new RegExp('^(?:what if i (?:make|change) (?:it|that|this)(?: to)?|suppose i make (?:it|that|this)|how much would it cost if i make (?:it|that|this)) '+count+'(?: (?:portions?|servings?))?$','i').exec(t);
 if(!m)return;
 const quantity=counts[m[1].toLowerCase()]??Number(m[1]);
 if(Number.isInteger(quantity)&&quantity>=1&&quantity<=100)return {kind:'hypothetical',quantity};
}
export type CartArithmeticResult=
 |{kind:'unreadable'|'empty'|'ambiguous'}
 |{kind:'balance';budgetPaise:number;totalPaise:number;remainingPaise:number}
 |{kind:'hypothetical';item:Item;quantity:number;totalPaise:number;budgetPaise:number;deliveryPaise:number};
export async function readCartArithmetic(request:CartArithmeticRequest,call:Call,activeBudgetPaise:number):Promise<CartArithmeticResult>{
 const cart=receipt(await call('view_cart',{}));
 if(!cart||!Number.isSafeInteger(activeBudgetPaise)||activeBudgetPaise<=0)return {kind:'unreadable'};
 const totalPaise=paise(cart.total),budgetPaise=Math.min(paise(cart.budget),activeBudgetPaise);
 if(request.kind==='balance')return {kind:'balance',budgetPaise,totalPaise,remainingPaise:Math.max(0,budgetPaise-totalPaise)};
 if(!cart.items.length)return {kind:'empty'};
 if(cart.items.length!==1)return {kind:'ambiguous'};
 const item=cart.items[0],deliveryPaise=paise(cart.delivery_fee);
 return {kind:'hypothetical',item,quantity:request.quantity,totalPaise:paise(item.price)*request.quantity+deliveryPaise,budgetPaise,deliveryPaise};
}

import {fail} from './policy';
// A relative search target or accepted quote protects this dish purchase,
// not the entire future cart. Keep it separate from persistent max_price.
export function dishQuoteCeiling(cheaperThan?:number,quotedPaise?:number){
 const limit=Math.min(cheaperThan===undefined?Infinity:Math.round(cheaperThan*100)-1,quotedPaise??Infinity);
 return Number.isFinite(limit)?limit:undefined;
}
export function assertDishQuote(limit:number|undefined,pricePaise:number,quantity:number,deliveryPaise:number){
 if(limit===undefined)return;
 if(!Number.isSafeInteger(limit)||limit<0)fail('INVALID_INPUT','Invalid dish quote limit');
 if(pricePaise*quantity+deliveryPaise>limit)fail('QUOTE_CHANGED','The requested dish quote exceeds the accepted price',409);
}
// Only interpret known structured domain codes, never arbitrary error text.
export function cartFailureCode(value:unknown):string|undefined{
 const result=value as {error?:unknown;details?:unknown};
 if(result?.error!==true||!Array.isArray(result.details))return;
 for(const entry of result.details){
  if(entry?.type!=='text'||typeof entry.text!=='string')continue;
  try{const payload=JSON.parse(entry.text);if(typeof payload?.code==='string')return payload.code;}catch{}
 }
}

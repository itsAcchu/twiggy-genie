// Ranking only: never alter the catalogue's hard filters, prices, or consent.
const hungry=/\b(?:hungr+y+|starving+|filling|hearty|satisfying|bhookh?|bhukh)\b/i;
const sweet=/\b(?:desserts?|sweets?|sweet dish|rasmalai|rasgulla|gulab jamun|fruit custard|ice cream|kulfi|halwa|kheer|cake|jalebi|laddu|ladoo|barfi|rabri|brownie|pudding|shake|lassi|juice)\b/i;
export function mealDiscoveryPreference(turns:readonly string[]):boolean{
 for(const turn of [...turns].reverse()){
  // A new explicit sweet request or transaction ends this meal-ranking hint.
  if(sweet.test(turn)||/\b(?:sort by|lowest price first|highest rated first|fastest first)\b/i.test(turn)||/\b(?:add|order|checkout|confirm|buy|cancel|remove|pay)\b/i.test(turn))return false;
  if(hungry.test(turn)||/\b(?:for|at) (?:breakfast|lunch|dinner)\b/i.test(turn))return true;
 }
 return false;
}
export function rankMealRows<T extends {dish?:{name?:string}}>(rows:readonly T[]):T[]{
 return [...rows].sort((a,b)=>Number(sweet.test(a.dish?.name??''))-Number(sweet.test(b.dish?.name??'')));
}
export function isSweetDish(name:string){return sweet.test(name)}
// Full utterance only. A conditional search proposal isn't an active dish.
export function pendingAlternativeAdd(message:string){
 return /^(?:(?:ok(?:ay)?|sure)[, ]+)?(?:please )?add (?:it|this|that|these|those|the alternative|the option|this dish|that dish|to (?:my |the )?cart)(?: to (?:my |the )?cart)?[.!]*$/i.test(message.trim());
}

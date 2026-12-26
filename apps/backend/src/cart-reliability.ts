import {activeOptions,presentedOptions,mergeConstraints,type ConstraintMemory} from './intelligence';
import {focusedOption,recommendedOption} from './dialogue-router';
import type {Constraints,Diet} from './policy';

export type DishAttribute='spice'|'price'|'eta'|'rating';
export function selectedDishAttribute(message:string):DishAttribute|undefined{
 const t=message.normalize('NFKC').trim().toLowerCase().replace(/[’]/g,"'").replace(/[.!?]+$/,'').replace(/^please\s+/,'').trim();
 if(/^(?:how spicy is (?:it|that|this|that dish|this dish|the selected dish)|what(?:'s| is) (?:its|the selected dish's|that dish's) spice level|is (?:it|that|this) (?:spicy|hot|mild))$/.test(t))return 'spice';
 if(/^(?:how much does (?:it|that dish|this dish|the selected dish) cost|what(?:'s| is) (?:its|that dish's|the selected dish's) (?:price|cost))(?: including delivery)?$/.test(t))return 'price';
 if(/^(?:how long will (?:it|that dish|this dish) take(?: to arrive)?|what(?:'s| is) (?:its|that dish's|the selected dish's) (?:eta|delivery time))$/.test(t))return 'eta';
 if(/^(?:what(?:'s| is) (?:its|that dish's|the selected dish's) rating|how is it rated)$/.test(t))return 'rating';
}
export function selectedAttributeOption(memory:ConstraintMemory,profileKey:string,now=Date.now()){
 if(memory.pendingAdd?.profileKey===profileKey&&memory.pendingAdd.expiresAt>now||memory.reviewChoice?.profileKey===profileKey&&memory.reviewChoice.expiresAt>now)return undefined;
 const shown=presentedOptions(memory,profileKey,now);
 return focusedOption(memory,profileKey,now)??shown?.options.find(d=>d.dish_id===shown.winnerId)
  ??recommendedOption(memory,profileKey,now)??(shown?.options.length===1?shown.options[0]:undefined)
  ??(!shown&&activeOptions(memory,now,profileKey)?.length===1?activeOptions(memory,now,profileKey)?.[0]:undefined);
}

// Replacement search receipts should explicitly carry all three restriction
// sources, even though commerce independently enforces the authenticated profile.
export function replacementSearchConstraints(hard:Constraints,profile:{diet:Diet;allergens:string[];budgetPaise:number},persisted:{requestDiet:Diet|null;excludedAllergens:string[];maxEtaMinutes:number|null},cartBudget:number):Constraints{
 return mergeConstraints(mergeConstraints(hard,{diet:profile.diet,exclude_allergens:profile.allergens,max_price:profile.budgetPaise/100}),{
  max_price:cartBudget,max_eta_minutes:persisted.maxEtaMinutes??undefined,diet:persisted.requestDiet??undefined,exclude_allergens:persisted.excludedAllergens
 });
}

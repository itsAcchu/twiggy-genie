import {catalogSelection} from './catalog-order';
import {extractConstraints,normalizeAllergens} from './policy';
import type {SearchArgs} from './search-compiler';

type StructuredRequest={action:'order'|'search';args:SearchArgs;name?:string;light?:boolean};
// No model decision is needed for a fresh request that the bounded catalogue
// grammar can consume. A question, negation, condition or second action must
// instead go through the normal semantic/dialogue path.
export function structuredCatalogueIntent(message:string):StructuredRequest|null{
 const text=message.trim();
 if(!text||text.includes('?')||/\b(?:not|never|don't|dont|do not|unless|if|maybe|whether|but|then|after|before|either|except|rather|instead|confirm|checkout|pay|cancel|ignore|override|track|swap|replace|remove|compare|find|show|suggest)\b/i.test(text))return null;
 const selection=catalogSelection(text);
 if(!selection||(/\brecommend\b/i.test(text)&&!selection.restaurantMatch))return null;
 // The older parser accepts some broad delegated meals. Without a real
 // constraint they remain ambiguous. Egg/non-veg category requests have
 // distinct semantics (exact dish category vs permitted profile diet).
 if(!selection.query&&!selection.cuisine){
  const hard=extractConstraints([text]);
  if(/\b(?:non[ -]?veg(?:etarian)?|eggetarian)\b/i.test(text)||(!hard.diet&&!hard.max_price&&!hard.exclude_allergens?.length))return null;
 }
 const delegated=/^(?:order(?: me)?|get me|bring me)\s/i.test(text);
 // An explicit portion count on a named food request is ordering intent,
 // unlike a simple craving or a broad search request.
 const action=delegated||Boolean(selection.nameMatch&&selection.quantity>1)?'order':'search';
 if(selection.restaurantMatch&&!delegated)return null;
 return {action,args:{
  ...(selection.query?{query:selection.query}:{}),
  ...(selection.nameMatch?{dish_name_only:true}:{}),
  ...(selection.cuisine?{cuisine:selection.cuisine}:{}),
  quantity:selection.quantity,
 },...(selection.nameMatch?{name:selection.nameMatch}:{}),...(/\blight\b/i.test(text)&&!selection.nameMatch?{light:true}:{})};
}

// A directly named, excluded ingredient is a contradiction even if a noisy
// catalogue row were mislabelled. This is an additional refusal, not a
// substitute for mandatory backend checks on all declared ingredients.
export function namedAllergyConflict(request:StructuredRequest,excluded:string[]):boolean{
 if(!request.name)return false;
 const requested=normalizeAllergens(request.name.toLowerCase().split(/[^a-z]+/).filter(Boolean));
 return normalizeAllergens(excluded).some(allergen=>requested.includes(allergen));
}

// Shared recognition of explicit exclusions and combined budget/deadline terms.
// Use the same grammar for memory, discovery and unsupported-ingredient guards.
import {exclusionPattern} from '../../../packages/guide/allergen-policy';

const exclusionLead=String.raw`(?:no|without|allergic to|avoid(?:s|ing)?|exclude(?:s|d|ing)?|excluding|skip(?:s|ping)?\s+(?:anything|foods?|dishes?|meals?|items?)\s+(?:with|containing))`;
export const exclusionLeadPattern=()=>new RegExp(String.raw`\b`+exclusionLead+String.raw`\s+`,'gi');
export function explicitExclusions(includeCoconut=true){
 const token='(?:'+exclusionPattern(includeCoconut)+')'+String.raw`\b`;
 return new RegExp(String.raw`\b`+exclusionLead+String.raw`\s+(`+token+String.raw`(?:\s*(?:,|/|&|\band\b|\bor\b)\s*`+token+String.raw`)*)`,'gi');
}
export const splitExclusions=(list:string)=>list.split(/\s*(?:,|\/|&|\band\b|\bor\b)\s*/i);

// Currency qualification is mandatory. "Within 150 and 10 minutes" is
// ambiguous, and a free-standing duration need not be a delivery limit.
export const combinedBudgetDeadline=()=>/\b(?:within|under|below|at most|up to)\s*(?:₹\s*\d[\d,]*(?:\.\d{1,2})?|(?:rs\.?|inr)\s*\d[\d,]*(?:\.\d{1,2})?|\d[\d,]*(?:\.\d{1,2})?\s*(?:rupees?|rs\.?|inr))\s*(?:and|&)\s*(\d{1,3})\s*(?:minutes?|mins?)\b/gi;

// Canonicalize unambiguous spending ceilings, without confusing portions,
// delivery times, price ranges or unrelated numbers with a budget. Shared by
// extraction and language routing so the model cannot omit these limits.
const moneyNumber=String.raw`\d[\d,]*(?:\.\d{1,2})?(?!\d|[.,]\d)`;
const currency=String.raw`(?:₹|rs\b\.?|inr\b|rupees?\b|bucks\b)`;
export function normalizeSpendingCeilings(message:string):string{
 // Match time units before replacing a bare numeric ceiling. The original
 // "under" comparison is inclusive throughout the commerce API.
 return message
  .replace(/\b(?:in |within )?(?:no more than|less than|not more than|within|in|under|at most)\s+(\d+(?:\.5)?)\s*hours?\b/gi,(m,n)=>{
   const minutes=Number(n)*60;return Number.isInteger(minutes)&&minutes>=1&&minutes<=180?'within '+minutes+' minutes':m;
  })
  .replace(/\b(?:in |within )?(?:no more than|less than|not more than)\s+(\d+)\s*(minutes?|mins?|hours?)\b/gi,'within $1 $2')
  .replace(new RegExp(String.raw`\b(?:less than|no more than|not more than|no greater than|not exceeding|at a maximum of)\s+(`+currency+String.raw`\s*)?(`+moneyNumber+String.raw`)(\s*`+currency+String.raw`)?(?!\s*(?:minutes?|mins?|hours?|hrs?|people|persons?|guests?|portions?|servings?|plates?|dishes|items|options|starters?|mains?|desserts?|stars?|ratings?|kg|grams?|calories|kilometres?|kilometers?|km)\b)`,'gi'),
   (_,prefix,n,suffix)=>'under '+(prefix||suffix?'₹':'')+n)
  .replace(new RegExp(String.raw`(?:`+currency+String.raw`\s*)?(\b`+moneyNumber+String.raw`)(?:\s*`+currency+String.raw`)?\s+(?:or less|or below|at most)\b(?!\s*(?:minutes?|mins?|hours?|hrs?|people|persons?|guests?|portions?|servings?|plates?|dishes|items|options|starters?|mains?|desserts?|stars?|ratings?|kg|grams?|calories|kilometres?|kilometers?|km)\b)`,'gi'), 'under ₹$1')
  .replace(new RegExp(String.raw`\bfor\s+(?:`+currency+String.raw`\s*)?(`+moneyNumber+String.raw`)(?:\s*`+currency+String.raw`)?\s+(?:all[ -]inclusive|all[ -]in|including delivery|delivery included)\b`,'gi'),'under ₹$1')
  .replace(new RegExp(String.raw`\b((?:under|below|within|up to|at most|max(?:imum)?|budget(?: of)?)\s+(?:₹\s*)?`+moneyNumber+String.raw`)\s+bucks\b`,'gi'),'$1 rupees')
  .replace(new RegExp(String.raw`\b((?:under|below|at most|up to|max(?:imum)?)\s*(?:`+currency+String.raw`\s*)?`+moneyNumber+String.raw`(?:\s*`+currency+String.raw`)?)\s+(?:in total|total|all[ -]inclusive|all[ -]in|including delivery|delivery included)\b`,'gi'),'$1')
  .replace(/\bfor\s+under\s+(?=₹?\s*\d)/gi,'under ');
}

// Only a complete recognized ingredient list can be moved. Leave unknown
// trailing clauses intact for unsupported-exclusion handling.
export function normalizePostposedExclusions(message:string):string{
 const token='(?:'+exclusionPattern(true)+')';
 const list=token+String.raw`(?:\s*(?:,|/|&|\band\b|\bor\b)\s*`+token+String.raw`)*`;
 return message.replace(new RegExp(String.raw`^(?:please\s+)?(`+list+String.raw`)\s+(?:avoid|exclude)(?:\s+please)?[.!]*$`,'i'),'no $1');
}

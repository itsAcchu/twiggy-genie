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

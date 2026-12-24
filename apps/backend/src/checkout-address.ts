import {z} from 'zod';

export const checkoutAddressSchema=z.object({
 locationKey:z.string(),
 draft:z.string().max(300).optional(),
 expiresAt:z.number(),
});
type CheckoutAddress=z.infer<typeof checkoutAddressSchema>;

const deliveryTarget=/\b(?:(?:deliver|send|bring|ship|drop)(?:\s+(?:it|(?:this|that)(?: item| dish| order)?|the food|the order|my order))?(?:\s+off)?\s+(?:to|at)|(?:use|switch to)\s+(?:this|the following)\s+(?:delivery )?address\s*[:\-]?)\s+(.+)$/iu;
const addressPart=/\b(?:layout|road|street|lane|main|cross|stage|block|sector|phase|apartment|building|flat|house|door|floor|tower|plot|pincode)\b/i;
const dwelling=/\b(?:flat|house|door|unit|plot|apartment)\s*(?:(?:no\.?|number|#)\s*)?[a-z]?\d+[a-z]?\b|^\s*#?[a-z]?\d+[a-z]?\s*[,/]/i;
const checkoutCommand=/^(?:(?:okay|ok|actually|please)[, ]+)*(?:yes|no|confirm|cancel|done|saved|checkout|continue|go ahead|thanks|thank you|hi|hello|hey|sure|yep|yeah|later)(?:[.!?]*$|\s+(?:please|the order|it|my order)[.!?]*$)/iu;
const otherTask=/^(?:(?:okay|ok|actually|please)[, ]+)*(?:show|find|suggest|recommend|search|what|why|how|where|which|is|are|can|could|would|give|check|review|preview|order|add|remove|replace|swap|open|cancel|place|track|use|keep|ignore|i (?:already|want|need|gave|provided))\b/iu;
const foodOrFilter=/\b(?:cart|checkout|preview|budget|price|cheaper|spicier|(?:more|less) spicy|non[- ]?veg(?:etarian)?|vegetarian|food|dishes|food options|^(?:hot|mild|medium)$)\b/iu;

export function addressChangeRequest(text:string){
 const input=text.trim();
 return !/^(?:(?:please|ok|okay)[, ]+)*(?:how|where|why|what|which)\b/iu.test(input)
  && !/\b(?:do not|don['’]t|never)\s+(?:change|update|switch|edit|deliver|send|ship|bring|drop)\b/iu.test(input)
  && (/\b(?:(?:diff(?:e)?rent|new|another|alternate|alternative) (?:delivery )?address|(?:change|update|edit|switch) (?:my |the )?(?:delivery )?(?:address|location))\b/i.test(input)||deliveryTarget.test(input));
}

// The checkout slot supplies meaning to otherwise ambiguous short text.
// A draft remains editable and cannot change the saved delivery address.
export function addressFragment(text:string,awaitingAddress=false){
 const explicit=deliveryTarget.exec(text.trim())?.[1];
 if(explicit&&!addressChangeRequest(text))return undefined;
 const candidate=(explicit??text).trim()
  .replace(/\s+(?:order|deliver)(?:\s+(?:these?|that|the|my|this|it)\b).*$/i,'')
  .replace(/^(?:(?:actually|please)[, ]+)?(?:my |the )?(?:delivery )?address(?: is|:)?\s+/i,'')
  .replace(/^actually[, ]+/i,'')
  .replace(/\s+address[.!?]*$/i,'')
  .replace(/\s+(?:please|thanks)[.!?]*$/i,'')
  .replace(/\s+/g,' ').trim();
 if(candidate.length<2||candidate.length>260||!/\p{L}/u.test(candidate)||/[?!]|https?:\/\/|[@<>]/i.test(candidate)
  ||checkoutCommand.test(candidate)||otherTask.test(candidate)||foodOrFilter.test(candidate)||addressChangeRequest(candidate)
  ||/\b(?:already|provided|provoded|override|confirm)\b/iu.test(candidate))return undefined;
 if(explicit||addressPart.test(candidate)||awaitingAddress&&/^[\p{L}\p{M}\p{N}\p{Pd} .,'’#/()]+$/u.test(candidate)&&candidate.split(' ').length<=14)return candidate;
}

export function collectAddress(previous:CheckoutAddress|undefined,text:string,locationKey:string,now=Date.now()):CheckoutAddress{
 const supplied=addressFragment(text,Boolean(previous));
 const prior=previous?.draft;
 const addition=supplied&&prior&&dwelling.test(supplied)&&!dwelling.test(prior)&&
  !supplied.toLowerCase().includes(prior.toLowerCase())&&!/\b(?:layout|stage|phase|sector|pincode)\b/i.test(supplied);
 const draft=addition?`${supplied}, ${prior}`:supplied??prior;
 return {locationKey,expiresAt:now+30*60_000,...(draft?{draft:draft.slice(0,300)}:{})};
}

export function looksLikeAddress(text:string,awaitingAddress=false){return Boolean(addressFragment(text,awaitingAddress));}

export function hasUnitOrHouse(draft:string){
 return dwelling.test(draft);
}

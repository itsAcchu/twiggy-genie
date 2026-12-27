import {normalizeSpendingCeilings} from './constraint-text';
// Closed grammar for explicit shared-portion meal requests. Normalization
// retains restrictions; the existing complete parser rejects leftover words.
const opening=/^(?:please\s+)?(?:plan|build|create|put together|optimi[sz]e|compare)\s+.*\b(?:meal|lunch|dinner|breakfast|meals)\b/i;
const number='(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten)';
const course='(?:starters?|appeti[sz]ers?|main(?:[ -]courses?)?s?|desserts?)';
export const explicitCourseCounts=(message:string)=>new RegExp('\\b'+number+'\\s+'+course+'\\b','i').test(message);
export function normalizeMealPhrases(message:string):string{
 // A group subject with explicitly counted courses is a plan, not an
 // implicit order. Preserve every remaining word for full validation.
 message=normalizeSpendingCeilings(message);
 const group=new RegExp('^(?:please\\s+)?(?:we(?: are|re|\\x27re)|there are|there\\x27s|we have|for)\\s+('+number+')\\s+(?:people|ppl|persons?|guests?|friends)(?:[, ]+(?:and )?(?:we )?(?:need|want|would like|looking for))?[, ]+(.+)$','i').exec(message.trim());
 const ofUs=new RegExp('^(?:there are |we are )?('+number+')\\s+of us(?:[, ]+(?:we )?(?:need|want|would like))?[, ]+(.+)$','i').exec(message.trim());
 const subject=group??ofUs;
 if(subject&&explicitCourseCounts(subject[2])&&!/\b(?:order|add|buy|checkout|pay|confirm|place|remove|cancel)\b/i.test(subject[2]))message='plan a meal for '+subject[1]+' people with '+subject[2];
 if(!opening.test(message.trim()))return message;
 return message.replace(/(?:[,;]\s*|\band\s+)(\d[\d,]*(?:\.\d{1,2})?)\s+(?:all[ -]in|all[ -]inclusive|including delivery)\b/gi,', under ₹$1')
 .replace(/\bmain-course\b/gi,'main course')
 .replace(/\b(?:everyone|all of us|all guests) (?:is|are) (vegetarian|veg|jain|eggetarian)\b/gi,'$1')
 .replace(/\b(?:one person|one guest|a guest|a person) has (?:a |an )?([a-z]+(?:[ -]nuts?)?) allergy\b/gi,'no $1.')
 .replace(/\bdelivery (?:must be|should be|is needed) (within|under|in)\b/gi,'$1')
 .replace(/\b(?:main courses?|starters?|desserts?|appeti[sz]ers?)\s+portions\b/gi,m=>m.replace(/\s+portions$/i,''));
}

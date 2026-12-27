import {z} from 'zod';
import {createHash} from 'node:crypto';
export const DietSchema=z.enum(['veg','jain','eggetarian','nonveg']);
export type Diet=z.infer<typeof DietSchema>;
export class DomainError extends Error{constructor(public code:string,message:string,public status=400,public details?:Record<string,unknown>){super(message)}}
export const fail=(code:string,message:string,status=400,details?:Record<string,unknown>):never=>{throw new DomainError(code,message,status,details)};
export const norm=(x:string)=>x.trim().toLowerCase().replace(/[\s-]+/g,'_');
import {allergenBlock,normalizeAllergens} from '../../../packages/guide/allergen-policy';
import {combinedBudgetDeadline,explicitExclusions,splitExclusions,normalizeSpendingCeilings,normalizePostposedExclusions} from './constraint-text';
export {normalizeAllergens,unsupportedAllergens,catalogueAllergenCoverage} from '../../../packages/guide/allergen-policy';
export const dietAllows=(diet:Diet,d:{diet:Diet;jainFriendly:boolean})=>diet==='nonveg'||(diet==='jain'?d.diet==='veg'&&d.jainFriendly:diet==='veg'?d.diet==='veg':d.diet==='veg'||d.diet==='eggetarian');
export const checkDish=(profile:{diet:Diet;allergens:string[]},dish:{diet:Diet;jainFriendly:boolean;allergens:string[];allergenDataComplete:boolean;isAvailable:boolean},extraDiet?:Diet|null,excluded:string[]=[])=>{
 if(!dish.isAvailable)fail('DISH_UNAVAILABLE','This dish is unavailable');
 if(!dietAllows(profile.diet,dish)||(extraDiet&&!dietAllows(extraDiet,dish)))fail('DIET_CONFLICT','Dish conflicts with diet');
 const block=allergenBlock([...profile.allergens,...excluded],dish.allergens,dish.allergenDataComplete);
 if(block)fail('ALLERGEN_CONFLICT',block);
};
export const haversine=(a:{latitude:number;longitude:number},b:{latitude:number;longitude:number})=>{const rad=(x:number)=>x*Math.PI/180;const q=Math.sin(rad(b.latitude-a.latitude)/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,q)))};
export const catalogueNow=()=>process.env.NODE_ENV==='test'&&process.env.TWIGGY_TEST_CATALOG_TIME?new Date(process.env.TWIGGY_TEST_CATALOG_TIME):new Date();
export function isOpen(r:{isActive:boolean;openingTime:string;closingTime:string},now=catalogueNow()){
 if(!r.isActive)return false;if(r.openingTime===r.closingTime)return true;
 const t=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
 return r.openingTime<r.closingTime?t>=r.openingTime&&t<r.closingTime:t>=r.openingTime||t<r.closingTime;
}
export const eta=(prep:number,km:number)=>prep+Math.ceil(km*1.25/20*60)+3;
export const sha=(x:string)=>createHash('sha256').update(x).digest('hex');
export const constraintsSchema=z.object({max_price:z.number().positive().max(100000).optional(),max_eta_minutes:z.number().int().positive().max(180).optional(),diet:DietSchema.optional(),exclude_allergens:z.array(z.string().min(1).max(60)).max(30).optional()});
export type Constraints=z.infer<typeof constraintsSchema>;
export function extractConstraints(messages:string[]):Constraints{
 const text=messages.map(m=>normalizeSpendingCeilings(normalizePostposedExclusions(m))).join('\n');const lowers=text.toLowerCase();const out:Constraints={};
 const budgets=[...text.matchAll(/(?:under|below|within|at most|up to|max(?:imum)?|budget(?: of| to| is| should be| must be)?)[\s:]*(?:₹|rs\.?|inr)?[\s]*(\d[\d,]*(?:\.\d{1,2})?)(?!\d|[.,]\d)(?:\s*(?:rs\.?|rupees|inr|₹))?/gi)].filter(m=>!/^\s*(?:min|minute|hour)/i.test(text.slice(m.index!+m[0].length)));
 // Explicit currency holdings and deadline phrases are independently
 // extracted, even when the semantic planner omits them.
 const holdings=[...text.matchAll(/\b(?:i (?:have|only have|have only|can spend)|my budget(?: is)?|budget(?: is)?)\s*(?:only |just )?(?:₹\s*|(?:rs\.?|inr)\s*)(\d[\d,]*(?:\.\d{1,2})?)/gi),...text.matchAll(/\b(?:i (?:have|only have|have only|can (?:only )?spend)|(?:my |our )?budget (?:is|should be|must be))\s*(?:only |just )?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupees?|rs\.?|inr|bucks)\b/gi)];
 const times=[...text.matchAll(/(?:within|under|in|at most|only|just|less than|no more than|have|max(?:imum)?)\s*(\d+)\s*(?:minutes?|mins?)\b/gi)];
 const spokenTimes=[...text.matchAll(/\b(?:within|under|in|at most|only|just|less than|no more than|have)\s+(?:(?:only|just)\s+)?(half an hour|an hour and a half|one and a half hours|an hour|one hour|two hours|quarter of an hour|a quarter of an hour)\b/gi)].map(m=>/quarter/i.test(m[1])?15:/half an hour/i.test(m[1])?30:/and a half/i.test(m[1])?90:/two/i.test(m[1])?120:60);
 const ceilings=[...text.matchAll(/₹\s*(\d[\d,]*(?:\.\d{1,2})?)\s+or less\b/gi)];
 const values=[...budgets,...holdings,...ceilings].map(m=>Number(m[1].replaceAll(',',''))).filter(n=>n>0&&n<=100000);
 if(values.length)out.max_price=Math.min(...values);
 const numericHours=[...text.matchAll(/\b(?:within|under|in|at most|only|just|less than|no more than|have)\s+(\d+(?:\.5)?)\s*hours?\b/gi)].map(m=>Number(m[1])*60);
 const pairedTimes=[...text.matchAll(combinedBudgetDeadline())].map(m=>Number(m[1]));
 const validTimes=[...times.map(m=>Number(m[1])),...spokenTimes,...numericHours,...pairedTimes].filter(n=>n>0&&n<=180);if(validTimes.length)out.max_eta_minutes=Math.min(...validTimes);
 if(/\bjain\b/.test(lowers))out.diet='jain';else if(/\b(vegetarian|veggie|veg|shakahari|shakahaari|shaakahari)\b/.test(lowers.replace(/non[ -]?veg(etarian)?/g,'')))out.diet='veg';else if(/\beggetarian\b/.test(lowers))out.diet='eggetarian';
 const excluded=[...text.matchAll(explicitExclusions())].flatMap(m=>splitExclusions(m[1]));
 if(/\bgluten[ -]free\b/i.test(text))excluded.push('gluten');if(/\bdairy[ -]free\b/i.test(text))excluded.push('dairy');if(excluded.length)out.exclude_allergens=normalizeAllergens(excluded);
 return out;
}

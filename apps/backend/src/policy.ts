import {z} from 'zod';
import {createHash} from 'node:crypto';
export const DietSchema=z.enum(['veg','jain','eggetarian','nonveg']);
export type Diet=z.infer<typeof DietSchema>;
export class DomainError extends Error{constructor(public code:string,message:string,public status=400){super(message)}}
export const fail=(code:string,message:string,status=400):never=>{throw new DomainError(code,message,status)};
export const norm=(x:string)=>x.trim().toLowerCase().replace(/[\s-]+/g,'_');
const aliases:Record<string,string>={peanut:'peanuts',groundnut:'peanuts',groundnuts:'peanuts',milk_products:'milk',dairy:'milk',egg:'eggs',wheat:'gluten',tree_nut:'tree_nuts',shellfish:'crustaceans',nuts:'tree_nuts',cashew:'tree_nuts',cashews:'tree_nuts',almond:'tree_nuts',almonds:'tree_nuts',shrimp:'crustaceans',prawn:'crustaceans',prawns:'crustaceans',soya:'soy'};
export const normalizeAllergens=(a:string[])=>[...new Set(a.flatMap(x=>['nuts','nut','all_nuts'].includes(norm(x))?['peanuts','tree_nuts']:[aliases[norm(x)]??norm(x)]).filter(Boolean))].sort();
export const dietAllows=(diet:Diet,d:{diet:Diet;jainFriendly:boolean})=>diet==='nonveg'||(diet==='jain'?d.diet==='veg'&&d.jainFriendly:diet==='veg'?d.diet==='veg':d.diet==='veg'||d.diet==='eggetarian');
export const checkDish=(profile:{diet:Diet;allergens:string[]},dish:{diet:Diet;jainFriendly:boolean;allergens:string[];allergenDataComplete:boolean;isAvailable:boolean},extraDiet?:Diet|null,excluded:string[]=[])=>{
 if(!dish.isAvailable)fail('DISH_UNAVAILABLE','This dish is unavailable');
 if(!dietAllows(profile.diet,dish)||(extraDiet&&!dietAllows(extraDiet,dish)))fail('DIET_CONFLICT','Dish conflicts with diet');
 const a=normalizeAllergens([...profile.allergens,...excluded]);const b=normalizeAllergens(dish.allergens);
 if(a.length&&(!dish.allergenDataComplete||a.some(x=>b.includes(x))))fail('ALLERGEN_CONFLICT','Dish contains an excluded allergen or has incomplete allergen data');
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
 const text=messages.join('\n');const lowers=text.toLowerCase();const out:Constraints={};
 const budgets=[...text.matchAll(/(?:under|below|within|at most|up to|max(?:imum)?|budget(?: of)?)[\s:]*[₹]?[\s]*(\d[\d,]*)(?:\s*(?:rs\.?|rupees|inr|₹))?/gi)].filter(m=>!/^\s*(min|minute)/i.test(text.slice(m.index!+m[0].length)));
 const times=[...text.matchAll(/(?:within|under|in|at most)\s*(\d+)\s*(?:minutes?|mins?)\b/gi)];
 const values=budgets.map(m=>Number(m[1].replaceAll(',',''))).filter(n=>n>0&&n<=100000);
 if(values.length)out.max_price=Math.min(...values);
 const validTimes=times.map(m=>Number(m[1])).filter(n=>n>0&&n<=180);if(validTimes.length)out.max_eta_minutes=Math.min(...validTimes);
 if(/\bjain\b/.test(lowers))out.diet='jain';else if(/\b(vegetarian|veg)\b/.test(lowers.replace(/non[ -]?veg(etarian)?/g,'')))out.diet='veg';else if(/\beggetarian\b/.test(lowers))out.diet='eggetarian';
 const tags=['peanuts','peanut','groundnuts','milk','dairy','eggs','egg','gluten','soy','sesame','mustard','cashews','almonds','tree nuts','tree nut','shellfish','fish','prawns','prawn','shrimp','crustaceans','nuts','nut','groundnut','wheat','soya','cashew','almond'];
 const allergyPattern=tags.sort((a,b)=>b.length-a.length).join('|');
 const exclusion=new RegExp('(?:no |without |allergic to |avoid )((?:'+allergyPattern+')(?:\\s*(?:,|and|&|or)\\s*(?:'+allergyPattern+'))*)','gi');
 const excluded=[...text.matchAll(exclusion)].flatMap(m=>m[1].split(/\s*(?:,|\band\b|&|\bor\b)\s*/i));
 if(/\bgluten[ -]free\b/i.test(text))excluded.push('gluten');if(/\bdairy[ -]free\b/i.test(text))excluded.push('dairy');if(excluded.length)out.exclude_allergens=normalizeAllergens(excluded);
 return out;
}

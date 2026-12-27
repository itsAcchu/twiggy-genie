import {z} from 'zod';
import cities from '../../../packages/guide/cities.json';
import {constraintsSchema,DietSchema,normalizeAllergens,type Constraints} from './policy';
const id=z.string().min(1).max(120);
export const maxSearchPage=30;
export const maxSeenDishes=2000;
export const sortDirectionSchema=z.enum(['asc','desc']);
export const catalogueCitySchema=z.string().refine(city=>cities.some(entry=>entry.city===city));
export const searchSchema=constraintsSchema.extend({menu_only:z.boolean().optional(),browse_city:catalogueCitySchema.optional(),dish_name_only:z.boolean().optional(),dish_diet:DietSchema.optional(),sort_by:z.enum(['distance','recommended','price','eta']).optional(),sort_direction:sortDirectionSchema.optional(),min_price:z.number().min(0).max(100000).optional(),exclude_dish_ids:z.array(id).max(maxSeenDishes).optional(),distinct_restaurants:z.boolean().optional(),query:z.string().max(120).optional(),cuisine:z.string().max(80).optional(),spice_level:z.enum(['mild','medium','hot','extra_hot']).optional(),min_rating:z.number().min(0).max(5).optional(),limit:z.number().int().min(1).max(maxSearchPage).optional(),restaurant_id:id.optional(),dish_id:id.optional(),quantity:z.number().int().min(1).max(100).optional()});
export type SearchArgs=z.infer<typeof searchSchema>;
const amount=String.raw`(?:₹|(?:rs\.?|inr)\s*)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupees?|rs\.?|inr|₹)?`;
const range=new RegExp(String.raw`\bbetween\s+`+amount+String.raw`\s+and\s+`+amount+String.raw`(?![\d.,]|\s*(?:minutes?|mins?|hours?)\b)|(?:^|\s)`+amount+String.raw`\s*(?:to|[-–—])\s*`+amount+String.raw`(?:\s+(?:price(?: range)?|range)\b|(?=[.!?]*\s*$))`,'i');
const countWords=['','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty','thirty'];
const resultCount=new RegExp(String.raw`\b(\d{1,5}|`+countWords.slice(1).join('|')+String.raw`)\s+(?=(?:[\p{L}]+(?:[- ][\p{L}]+)?\s+){0,4}(?:dishes|items|options|choices|meals|results)\b)`,'iu');
const sorting=/\b(?:(?:by\s+)?(?:price|cost|rating|delivery time|eta|distance)\s+(?:in\s+)?(?:asc(?:ending)?|desc(?:ending)?|ass|dec)(?:\s+order)?|(?:in\s+)?(?:asc(?:ending)?|desc(?:ending)?|ass|dec)(?:\s+order)?(?:\s+(?:by|of)\s+(?:price|cost|rating|delivery time|eta|distance))?|(?:price\s+)?(?:low(?:est)?\s+to\s+high(?:est)?|high(?:est)?\s+to\s+low(?:est)?)|(?:cheapest|lowest[- ]priced|most expensive|highest[- ]priced)\s+first)\b/i;
export function searchControls(message:string){
 const span=range.exec(message);
 const numbers=span?(span[1]===undefined?span.slice(3,5):span.slice(1,3)).map(s=>Number(s.replaceAll(',',''))):[];
 const [min,max]=[...numbers].sort((a,b)=>a-b);
 const validRange=min>=0&&max>0&&max<=100000;
 const sort=sorting.exec(message);
 const sortText=sort?.[0];
 const sortBy:SearchArgs['sort_by']=sortText?(/\brating\b/i.test(sortText)?'recommended':/\b(?:eta|delivery time)\b/i.test(sortText)?'eta':/\bdistance\b/i.test(sortText)?'distance':'price'):undefined;
 const sortDirection:SearchArgs['sort_direction']=sortText?(/\b(?:desc(?:ending)?|dec|high(?:est)?\s+to\s+low(?:est)?|most expensive|highest[- ]priced)\b/i.test(sortText)?'desc':'asc'):undefined;
 let rest=message;
 if(validRange)rest=rest.replace(range,' ').replace(/\b(?:price range|price|range)\s*$/i,' ');
 if(sort)rest=rest.replace(sorting,' ');
 const candidate=resultCount.exec(rest);
 const count=candidate&&!/\b(?:under|below|within|at most|up to|budget|over|above)\s*₹?\s*$/i.test(rest.slice(0,candidate.index))?candidate:null;
 // An explicit counted diverse list requests different dish families,
 // not multiple size variants. Consume this adjective only at the count
 // position; retain all other qualifiers for the complete parser.
 const distinctNames=Boolean(count&&/^\s+(?:different|distinct|unique)\s+(?:dishes|items|options|choices|meals|results)\b/i.test(rest.slice(count.index+count[1].length)));
 if(count){
  const start=count.index??0;
  const remainder=rest.slice(start+count[0].length);
  rest=rest.slice(0,start)+' '+(distinctNames?remainder.replace(/^(?:different|distinct|unique)\s+/i,''):remainder);
 }
 const countValue=count?(count[1].toLowerCase()==='thirty'?30:Math.max(countWords.indexOf(count[1].toLowerCase()),Number(count[1])||0)):undefined;
 return {rest:rest.replace(/\s+/g,' ').trim(),count:countValue||undefined,distinctNames,minPrice:validRange?min:undefined,maxPrice:validRange?max:undefined,sortBy,sortDirection};
}
// Lexical search is for named entities, not descriptions of structured filters.
// Only discard an entirely generic phrase: retain real names such as Hot Dog.
const generic=new Set('a an the some something anything any food foods type kind dish dishes meal meals item items options option choice choices available availability find search show suggest recommend vegetarian veggie veggies veg shakahari shakahaari shaakahari non vegetarian nonveg jain friendly eggetarian spicy spice level levels hot mild medium extra less more heat not no cheap cheaper cheapest affordable crispy crunchy crisp texture value worth money decide pick starving hungry meeting half hour budget price cost under below within minutes minute mins min delivery deliver quick fast tasty delicious good best light healthy filling hearty substantial satisfying comfort comforting warm something else what which is are can i eat me my for and or with without of in to please rupees rs inr peanut peanuts groundnut groundnuts milk dairy gluten soy eggs shellfish tree nuts accha achha acha achcha acchi achhi mast badhiya badiya khana khaana chahiye chaheye rakhna'.split(' '));
const tokens=(s:string):string[]=>s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu)??[];
// A non-veg profile permits every diet, so a positive meat-category request
// needs an exact catalogue category independently of the model's permissions.
export function requestsNonveg(message:string){
 const text=message.normalize('NFKC').replace(/[‐‑‒–—]/g,'-').replace(/[’‘]/g,"'");
 const category=/\bnon[ -]?veg(?:etarian)?\b/i;
 const clauses=text.split(/[,.!?;]|\b(?:but|instead)\b/i);
 return clauses.some(clause=>{
  const match=category.exec(clause);
  if(!match)return false;
  const before=clause.slice(0,match.index);
  return !/\b(?:avoid|without|no|not|don't|do not|exclude|versus|vs|or)\s+(?:(?:want|need|recommend|show|give|me|eat|any|the|more|some|spicy|mild|hot)\s+)*$/i.test(before)
   && !/^\s*(?:(?:food|dishes|meals)\s+)?(?:or|versus|vs)\b/i.test(clause.slice(match.index+match[0].length));
 });
}
// Asking for egg dishes is an exact catalogue category. An eggetarian
// profile, by contrast, is also compatible with vegetarian dishes.
const eggCategoryPhrase=/\b(?:eggs?|anda|ande|eggetarian)(?:[ -]+(?:based|related))?(?=\s+(?:(?:mild|spicy|hot|good)\s+)*(?:food|dishes|dish|meals?|items?|options?|recipes?)\b|[.!?]*\s*$)/i;
export function requestsEggCategory(message:string){
 const text=message.normalize('NFKC').replace(/[‐‑‒–—]/g,'-').replace(/[’‘]/g,"'").trim();
 const match=eggCategoryPhrase.exec(text);
 if(!match)return false;
 const before=text.slice(0,match.index);
 return !/\b(?:no|without|avoid|exclude|not|don't|do not|allergic to|versus|vs|or)\s+(?:(?:want|need|show|give|me|eat|any|the|some|more)\s+)*$/i.test(before);
}
export function stripEggCategory(message:string){
 return requestsEggCategory(message)?message.replace(eggCategoryPhrase,' '):message;
}
export function oneTypo(a:string,b:string){
 if(a===b)return true;
 if(Math.abs(a.length-b.length)>1)return false;
 if(a.length>b.length)return oneTypo(b,a);
 let i=0;
 while(i<a.length&&a[i]===b[i])i++;
 if(a.length<b.length)return a.slice(i)===b.slice(i+1);
 return a.slice(i+1)===b.slice(i+1)||a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2);
}
// Use real catalogue words as candidates. A correction requires one unique
// match; a known word is never replaced by a different catalogue word.
export function resolveDishName(query:string,names:string[]){
 const vocabulary=new Set(names.flatMap(tokens));
 const words=tokens(query);
 // Indian transliteration may omit aspirated h and double a consonant.
 // This familiar full-dish alias is permitted only when the catalogue has
 // the canonical dish and no literal match; never guess a standalone word.
 const hasWords=(candidate:string[])=>names.some(name=>candidate.every(w=>tokens(name).includes(w)));
 const requested=words.join(' ')==='pav bajji'&&!hasWords(words)&&hasWords(['pav','bhaji'])?['pav','bhaji']:words;
 const consonants=(word:string)=>word.replace(/ck/g,'k').replace(/[aeiou]/g,'').replace(/(.)\1+/g,'$1');
 const resolved=requested.map(word=>{
  if(vocabulary.has(word))return word;
  if(word.length<4||!/^[a-z]+$/.test(word))return undefined;
  const typo=[...vocabulary].filter(candidate=>candidate.length>=4&&oneTypo(word,candidate));
  if(typo.length)return typo.length===1?typo[0]:undefined;
  const skeleton=consonants(word);
  if(skeleton.length<4)return undefined;
  const variants=[...vocabulary].filter(candidate=>/^[a-z]+$/.test(candidate)&&Math.abs(candidate.length-word.length)<=2&&consonants(candidate)===skeleton);
  return variants.length===1?variants[0]:undefined;
 });
 if(!resolved.length||resolved.some(word=>word===undefined))return undefined;
 return {
  name:resolved.join(' '),
  matches(dishName:string){
   const words=new Set(tokens(dishName));
   return resolved.every(word=>words.has(word!));
  },
 };
}
export function requestedBrowseCity(message:string){
 const words=tokens(message);
 if(!/\b(?:show|find|search|suggest|options?|food|dishes|location|menu|browse|in|near)\b/i.test(message))return undefined;
 const exact=cities.filter(({city})=>words.includes(city.toLowerCase()));
 if(exact.length)return exact.length===1?exact[0].city:undefined;
 if(!/\b(?:city|location|in|near|from)\b/i.test(message))return undefined;
 const near=cities.filter(({city})=>words.some(word=>word.length>=5&&oneTypo(word,city.toLowerCase())));
 return near.length===1?near[0].city:undefined;
}
export function looksLikeDishPhrase(value:string){
 const terms=tokens(value);
 return /^[\p{L}\p{M} -]+$/u.test(value)&&terms.length>=2&&terms.length<=5&&terms.every(term=>!generic.has(term));
}
export function entityQuery(value:unknown):string|undefined{
 if(typeof value!=='string')return undefined;
 const q=value.trim().replace(/\s+/g,' ');
 if(!q||q.length>120||!tokens(q).some(t=>!generic.has(t)&&!/^\d+$/.test(t)))return undefined;
 return q;
}
export function explicitEntity(value:unknown,message:string):string|undefined{
 const q=entityQuery(value);if(!q)return undefined;
 const city=requestedBrowseCity(message);
 if(city&&tokens(q).some(word=>oneTypo(word,city.toLowerCase())))return undefined;
 const source=' '+tokens(message).join(' ')+' ';
 return source.includes(' '+tokens(q).join(' ')+' ')?q:undefined;
}
export function compileSearch(args:Record<string,unknown>):SearchArgs{
 const clean={...args,query:entityQuery(args.query),cuisine:entityQuery(args.cuisine)};
 // No unknown or arbitrary model keys reach MCP.
 const out=searchSchema.parse(clean);
 return Object.fromEntries(Object.entries(out).filter(([,v])=>v!==undefined)) as SearchArgs;
}
export function verifiedConstraints(message: string, extracted:Constraints, proposed:Constraints):Constraints{
 // The safety extractor remains an independent lower bound. Model constraints
 // must have evidence in the user's text; never mistake a price for an ETA.
 const out={...extracted};
 const normalized=message.replace(/(\d),(?=\d{3}\b)/g,'$1');
 const amounts=[...normalized.matchAll(/(?:₹\s*|\b(?:rs\.?|inr|rupees?|budget(?:\s+of)?|cost|price)\s*[:=]?\s*)(\d+(?:\.\d+)?)(?![\d.])|\b(\d+(?:\.\d+)?)\s*(?:rs\.?|inr|rupees?)\b/gi)].map(m=>Number(m[1]??m[2]));
 const minutes=[...normalized.matchAll(/\b(\d+)\s*(?:minutes?|mins?)\b/gi)].map(m=>Number(m[1]));
 if(out.max_price===undefined&&proposed.max_price!==undefined&&amounts.includes(proposed.max_price))out.max_price=proposed.max_price;
 if(out.max_eta_minutes===undefined&&proposed.max_eta_minutes!==undefined&&minutes.includes(proposed.max_eta_minutes))out.max_eta_minutes=proposed.max_eta_minutes;
 // A model may tighten diet/allergen restrictions but never remove the
 // independently identified restrictions. Unsupported exclusions fail closed.
 const strength={nonveg:0,eggetarian:1,veg:2,jain:3};
 if(proposed.diet&&(!out.diet||strength[proposed.diet]>strength[out.diet]))out.diet=proposed.diet;
 const exclusions=normalizeAllergens([...(out.exclude_allergens??[]),...(proposed.exclude_allergens??[])]);
 if(exclusions.length)out.exclude_allergens=exclusions;
 return out;
}

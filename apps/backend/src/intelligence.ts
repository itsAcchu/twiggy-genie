import {normalizeMealPhrases} from './meal-phrases';
import {checkoutAddressSchema} from './checkout-address';
import {z} from 'zod';
import {catalogueCitySchema,compileSearch,entityQuery,maxSearchPage,maxSeenDishes,searchControls,sortDirectionSchema} from './search-compiler';
import {constraintsSchema,extractConstraints,normalizeAllergens,type Constraints} from './policy';
import {conversationConstraints,discoveryArgs,helpIntent,isDiscovery,coverageReply,type AssistantOutcome} from './genie-assistance';
import {mealRequestSchema,strongerDiet} from './meal-planner';
import {closureText} from './availability';
import {romanHindi} from '../../../packages/guide/hinglish';
import type {GenieLanguage} from '../../../packages/guide/languages';
import type {MealRequest,MealCourse,MealPlan,GenieSuggestion} from '../../../packages/guide/assistant';
import {previewReply,tr} from './reply-language';
type Call=(name:string,args:Record<string,unknown>)=>Promise<any>;
const localized=(lang:GenieLanguage,en:string,hi:string,kn:string)=>lang==='en'?en:lang==='kn'?kn:lang==='hi'?hi:romanHindi(hi);
export const spiceSchema=z.enum(['mild','medium','hot','extra_hot']);
const prefsSchema=z.object({novelty_excluded:z.array(z.string().min(1).max(120)).max(maxSeenDishes).optional(),browse_city:catalogueCitySchema.optional(),dish_name_only:z.boolean().optional(),spice_level:spiceSchema.optional(),query:z.string().max(120).optional(),cuisine:z.string().max(80).optional(),dish_diet:z.enum(['veg','jain','eggetarian','nonveg']).optional(),sort_by:z.enum(['price','distance','recommended','eta']).optional(),sort_direction:sortDirectionSchema.optional(),min_price:z.number().min(0).max(100000).optional(),quantity:z.number().int().min(1).max(100).optional(),cheaperThan:z.number().positive().optional(),distinct_restaurants:z.boolean().optional(),fasterThan:z.number().int().positive().optional()});
type Preferences=z.infer<typeof prefsSchema>;
const suggestionSchema=z.object({dish_id:z.string(),name:z.string(),restaurant_name:z.string(),restaurant_id:z.string().optional(),price:z.number(),total_price:z.number(),eta_minutes:z.number(),rating:z.number().optional(),distance_km:z.number().optional(),quantity:z.number().int().positive().optional(),diet:z.string(),jain_friendly:z.boolean(),spice_level:z.string(),allergens:z.array(z.string()),allergen_data_complete:z.boolean()});
const batchSchema=z.object({options:z.array(suggestionSchema).max(maxSearchPage),expiresAt:z.number(),profileKey:z.string().optional()});
const presentationSchema=batchSchema.extend({profileKey:z.string(),winnerId:z.string().optional()});
const recommendationSchema=z.object({option:suggestionSchema,profileKey:z.string(),expiresAt:z.number()});
const comparisonSchema=batchSchema.extend({options:z.array(suggestionSchema).length(2),profileKey:z.string(),winnerId:z.string().optional()});
const decisionSchema=z.object({kind:z.enum(['extend_eta','restore_price','clarify_constraint','clarify_spice','clarify_eta','clarify_cuisine','clarify_budget','clarify_change','clarify_group','change_spice','extend_eta_and_spice','change_scope']),spice:spiceSchema.optional(),eta:z.number().int().min(1).max(180).optional(),groupPeople:z.number().int().min(1).max(6).optional(),groupDietKnown:z.boolean().optional(),groupAllergiesKnown:z.boolean().optional(),groupBlocked:z.boolean().optional(),groupNeedsRestatement:z.boolean().optional(),expiresAt:z.number(),profileKey:z.string()});
export type PendingDecision=z.infer<typeof decisionSchema>;
const focusSchema=z.object({dishId:z.string(),profileKey:z.string(),expiresAt:z.number()});
const reviewChoiceSchema=z.object({dishIds:z.array(z.string()).min(2).max(maxSearchPage),profileKey:z.string(),expiresAt:z.number()});
const searchPageSchema=z.object({key:z.string(),menuOnly:z.boolean().optional(),size:z.number().int().min(1).max(maxSearchPage).optional(),shown:z.array(z.string()).max(maxSeenDishes),expiresAt:z.number()});
const memorySchema=z.object({sessionOrderIds:z.array(z.string().uuid()).max(100).optional(),searchPage:searchPageSchema.optional(),checkoutAddress:checkoutAddressSchema.optional(),originalBudget:z.number().positive().optional(),task:constraintsSchema,sticky:constraintsSchema,schemaVersion:z.literal(2).optional(),preferences:prefsSchema.optional(),searching:z.boolean().optional(),pendingAlternative:z.boolean().optional(),recommendation:focusSchema.nullable().optional(),presentation:presentationSchema.nullable().optional(),lastRecommendation:recommendationSchema.nullable().optional(),comparison:comparisonSchema.nullable().optional(),active:batchSchema.nullable().optional(),lastSuccessful:batchSchema.nullable().optional(),referenceHistory:z.array(batchSchema).max(4).optional(),decision:decisionSchema.nullable().optional(),focus:focusSchema.nullable().optional(),reviewChoice:reviewChoiceSchema.nullable().optional(),pendingAdd:batchSchema.extend({profileKey:z.string()}).nullable().optional()});
export type ConstraintMemory={schemaVersion:2;sessionOrderIds?:string[];searchPage?:z.infer<typeof searchPageSchema>;checkoutAddress?:z.infer<typeof checkoutAddressSchema>;originalBudget?:number;task:Constraints;sticky:Constraints;preferences:Preferences;searching:boolean;pendingAlternative:boolean;active:{options:GenieSuggestion[];expiresAt:number;profileKey?:string}|null;lastSuccessful?:{options:GenieSuggestion[];expiresAt:number;profileKey?:string}|null;decision?:PendingDecision|null;recommendation?:z.infer<typeof focusSchema>|null;presentation?:z.infer<typeof presentationSchema>|null;lastRecommendation?:z.infer<typeof recommendationSchema>|null;comparison?:z.infer<typeof comparisonSchema>|null;focus?:z.infer<typeof focusSchema>|null;reviewChoice?:z.infer<typeof reviewChoiceSchema>|null;pendingAdd?:{options:GenieSuggestion[];profileKey:string;expiresAt:number}|null;referenceHistory?:{options:GenieSuggestion[];expiresAt:number;profileKey?:string}[]};
export const activeOptions=(memory:ConstraintMemory,now=Date.now(),profileKey?:string)=>memory.active&&memory.active.expiresAt>now&&(!profileKey||memory.active.profileKey===profileKey)?memory.active.options:undefined;
export const historicalOptions=(memory:ConstraintMemory,now=Date.now(),profileKey?:string)=>memory.lastSuccessful&&memory.lastSuccessful.expiresAt>now&&(!profileKey||memory.lastSuccessful.profileKey===profileKey)?memory.lastSuccessful.options:undefined;
export const setOptions=(memory:ConstraintMemory,options?:GenieSuggestion[],profileKey?:string)=>{memory.focus=null;memory.recommendation=null;memory.reviewChoice=null;memory.pendingAdd=null;memory.presentation=null;memory.active=options?.length?{options,expiresAt:Date.now()+15*60_000,...(profileKey?{profileKey}:{})}:null;if(memory.active){if(profileKey)rememberPresentation(memory,options!,profileKey);memory.comparison=null;const batch={...memory.active,expiresAt:Date.now()+30*60_000};memory.lastSuccessful=batch;
 const signature=(b:typeof batch)=>b.options.map(o=>o.dish_id+':'+o.quantity).join('|');
 memory.referenceHistory=[batch,...(memory.referenceHistory??[]).filter(b=>b.expiresAt>Date.now()&&b.profileKey===profileKey&&signature(b)!==signature(batch))].slice(0,4);
}};
// Store the last actually presented, verified options independently of the
// mutable active search batch. Historical references are identity hints only;
// they never authorize a write or carry an old verification receipt forward.
export function rememberPresentation(memory:ConstraintMemory,options:GenieSuggestion[],profileKey:string,now=Date.now(),comparison=false){
 if(comparison){memory.focus=null;memory.reviewChoice=null;}
 const marked=options.filter(d=>d.recommended_reason);
 const winner=marked.length===1?marked[0]:marked.length===0&&options.length===1?options[0]:undefined;
 if(comparison){
  const active=memory.active;
  memory.recommendation=winner&&active?.profileKey===profileKey&&active.expiresAt>now&&active.options.some(d=>d.dish_id===winner.dish_id)?{dishId:winner.dish_id,profileKey,expiresAt:active.expiresAt}:null;
 }
 memory.presentation=options.length?{options,profileKey,expiresAt:now+15*60_000,...(winner?{winnerId:winner.dish_id}:{})}:null;
 if(winner)memory.lastRecommendation={option:winner,profileKey,expiresAt:now+30*60_000};
 else if(comparison)memory.lastRecommendation=null; // a new tied comparison has no unique recommendation
 return winner;
}
export function presentedOptions(memory:ConstraintMemory,profileKey:string,now=Date.now()){
 const p=memory.presentation;
 return p&&p.profileKey===profileKey&&p.expiresAt>now?p:undefined;
}
export function lastRecommendedOption(memory:ConstraintMemory,profileKey:string,now=Date.now()){
 const p=memory.lastRecommendation;
 return p&&p.profileKey===profileKey&&p.expiresAt>now?p.option:undefined;
}
// A comparison is not the entire search batch. Bind the exact pair and the
// verified winner to the same profile and a short expiry.
export function rememberComparison(memory:ConstraintMemory,options:GenieSuggestion[]|undefined,profileKey:string,now=Date.now()){
 const winner=options?.filter(d=>d.recommended_reason);
 memory.comparison=options?.length===2&&options[0].dish_id!==options[1].dish_id
  ?{options,profileKey,expiresAt:now+15*60_000,...(winner?.length===1?{winnerId:winner[0].dish_id}:{})}:null;
}
export function comparedPair(memory:ConstraintMemory,profileKey:string,now=Date.now()){
 const c=memory.comparison;
 return c&&c.profileKey===profileKey&&c.expiresAt>now?c:undefined;
}
export function comparedReplacement(memory:ConstraintMemory,profileKey:string,currentId:string,runnerUp:boolean,now=Date.now()){
 const c=comparedPair(memory,profileKey,now);
 if(!c||!c.options.some(d=>d.dish_id===currentId)||runnerUp&&c.winnerId!==currentId)return undefined;
 return c.options.find(d=>d.dish_id!==currentId);
}
export function referenceBatches(memory:ConstraintMemory,profileKey:string,now=Date.now()){
 const batches=[...(memory.referenceHistory??[]),...(memory.lastSuccessful?[memory.lastSuccessful]:[])];
 const seen=new Set<string>();return batches.filter(b=>{const key=b.options.map(o=>o.dish_id+':'+o.quantity).join('|');if(b.profileKey!==profileKey||b.expiresAt<=now||seen.has(key))return false;seen.add(key);return true}).slice(0,4).map(b=>b.options);
}
export const pendingDecision=(memory:ConstraintMemory,profileKey:string,now=Date.now())=>memory.decision&&memory.decision.profileKey===profileKey&&memory.decision.expiresAt>now?memory.decision:undefined;
export function offerDecision(memory:ConstraintMemory,profileKey:string,kind:PendingDecision['kind'],eta?:number){memory.decision={kind,eta,profileKey,expiresAt:Date.now()+5*60_000}}
export function applyDecision(memory:ConstraintMemory,decision:PendingDecision):Constraints{
 memory.decision=null;
 if((decision.kind==='extend_eta'||decision.kind==='extend_eta_and_spice')&&decision.eta)memory.task={...memory.task,max_eta_minutes:decision.eta};
 if(decision.kind==='change_scope'){delete memory.preferences.query;delete memory.preferences.cuisine;delete memory.preferences.dish_name_only;}
 if(decision.kind==='restore_price')delete memory.preferences.cheaperThan;
 if((decision.kind==='change_spice'||decision.kind==='extend_eta_and_spice')&&decision.spice)memory.preferences.spice_level=decision.spice;
 return mergeConstraints(memory.task,memory.sticky);
}
export const isPlanIntent=(s:string)=>/^(?:please\s+)?(?:plan|build|create|put together|optimi[sz]e|compare)\s+.*\b(?:meal|lunch|dinner|breakfast|meals)\b/i.test(s.trim());
const words:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6};
const count=(s:string)=>words[s]??Number(s);
export const mergeConstraints=(a:Constraints,b:Constraints):Constraints=>({
 ...(a.max_price||b.max_price?{max_price:Math.min(a.max_price??Infinity,b.max_price??Infinity)}:{}),
 ...(a.max_eta_minutes||b.max_eta_minutes?{max_eta_minutes:Math.min(a.max_eta_minutes??Infinity,b.max_eta_minutes??Infinity)}:{}),
 ...(strongerDiet(a.diet,b.diet)?{diet:strongerDiet(a.diet,b.diet)}:{}),
 ...((a.exclude_allergens?.length||b.exclude_allergens?.length)?{exclude_allergens:normalizeAllergens([...(a.exclude_allergens??[]),...(b.exclude_allergens??[])])}:{})
});
const personal=(s:string)=>extractConstraints(/\b(?:i am|i'm|im|i follow)\s+(?:a\s+)?(?:vegetarian|veg|jain|eggetarian)\b/i.test(s)?[s]:[]).diet;
export const cheaperFollowup=(s:string)=>/^(?:make it cheaper|find something cheaper|something cheaper|show cheaper options|find cheaper options|cheaper(?: options)?|anything cheaper|can you find something cheaper|(?:can|could) you find (?:me )?a cheaper alternative|find a cheaper alternative|show me something cheaper|is there (?:anything|something) (?:that costs less|cheaper)|(?:could|can) you find (?:anything|something) that costs less|(?:(?:i (?:want|need)|find|show me|suggest|give me|recommend)(?: some)? )?cheaper (?:non[ -]?veg(?:etarian)? |vegetarian |veg |jain )?(?:food|dishes|meals|options|items))[.!?]*$/i.test(s.trim().replace(/\bcheeper\b/gi,'cheaper'));
export function spiceFollowup(s:string):z.infer<typeof spiceSchema>|undefined{
 const t=s.toLowerCase().trim().replace(/[.!?]+$/,'').replace(/^(?:the )?spice(?: level)? (?:should be|set to|to|is) /,'');
 if(/^(?:actually,? )?(?:make it |something |can you make it |find something )?(?:less spicy|mild|not spicy)$/.test(t))return 'mild';
 if(/^(?:make it |something |find something )?(?:medium spicy|medium spice|medium)$/.test(t))return 'medium';
 if(/^(?:make it |something |find something )?(?:spicy|hot|more spicy)$/.test(t))return 'hot';
 if(/^(?:make it |something |find something )?(?:extra hot|very spicy)$/.test(t))return 'extra_hot';
}
// Fully anchored read-only relative heat requests. A compound action or
// restriction must be interpreted separately, never silently dropped.
export function relativeHeatFollowup(s:string){
 const t=s.toLowerCase().trim().replace(/[.!?]+$/,'');
 const match=t.match(/^(?:(?:can you|could you|please) )?(?:(?:dial|turn|tone) down (?:the )?(?:heat|spice)(?: (?:a little|a bit))?|(?:show me |find )?something less spicy)(?:[,.]?(?: but| i still want| and still want) (?:equally filling|a substantial meal|a filling meal))?$/);
 if(match)return {filling:/\b(?:filling|substantial meal)\b/.test(t)};
 if(/^(?:(?:isse|is se|thoda) )?kam (?:teekha|tikha|spicy)(?: kuch)? (?:dikhana|dikhao|dikha do|hona chahiye)$/.test(t))return {filling:false};
 return undefined;
}
export const moreFollowup=(message:string)=>/^(?:show(?: me)? |give(?: me)? )?(?:more(?: (?:dishes|items|options|choices|meals|results))?|other options|something else)[.!?]*$/i.test(searchControls(message).rest);
export function quantityFollowup(s:string){
 const text=s.trim().toLowerCase().replace(/^(?:please|can you|could you)\s+/,'').replace(/[.!?]+$/,'').replace(/,?\s+please$/,'');
 const countPattern='(\\d+|one|two|three|four|five|six)';
 const edit=new RegExp('^(?:make (?:it|that|this) (?:for )?|(?:set|change|update) (?:(?:the|my|its) )?quantity(?: of (?:that|this|the) dish)? to |(?:increase|reduce|decrease) (?:(?:the|my|its) )?quantity to )'+countPattern+'(?: (?:people|portions?))?$');
 const reference=new RegExp('^'+countPattern+' (?:portions? )?of (?:it|that|this|those|these)(?: (?:one|dish))?$');
 const basket=new RegExp('^(?:set|change|update) (?:my|the) (?:basket|cart) to '+countPattern+' portions?$');
 const m=text.match(edit)??text.match(reference)??text.match(basket);
 const n=m?count(m[1]):0;
 return Number.isInteger(n)&&n>=1&&n<=100?n:undefined;
}
// Price questions are read-only even when they specify a new quantity.
export function portionQuote(s:string){
 const match=s.match(/\b(\d+|one|two|three|four|five|six|a pair of|ek|do|teen|char|paanch|chhe)\s+(?:portions?|servings?)\b/i);
 if(!match||!(/^(?:how much|what(?:'s| is| would)|could you (?:tell|quote)|can you (?:tell|quote))\b/i.test(s.trim())&&/\b(?:cost|price|total|pay)\b/i.test(s)||/\b(?:kitn[aei]|kitne)\b/i.test(s)))return undefined;
 const roman:Record<string,number>={ek:1,do:2,teen:3,char:4,paanch:5,chhe:6,'a pair of':2};
 const n=roman[match[1].toLowerCase()]??count(match[1]);
 return Number.isInteger(n)&&n>=1&&n<=100?n:undefined;
}
export const refinementIntent=(s:string)=>cheaperFollowup(s)||Boolean(spiceFollowup(s)||relativeHeatFollowup(s))||moreFollowup(s);
const anchor=(s:string)=>!refinementIntent(s)&&!helpIntent(s)&&(isPlanIntent(s)||isDiscovery(s)&&discoveryArgs(s)!==null);
function explicitSpice(s:string){return spiceFollowup(s)??(/\b(?:extra hot|very spicy)\b/i.test(s)?'extra_hot':/\b(?:less spicy|not spicy|mild)\b/i.test(s)?'mild':/\bmedium spicy\b/i.test(s)?'medium':/\b(?:spicy|hot)\b/i.test(s)?'hot':undefined)}
function preferenceStep(previous:Preferences,message:string):Preferences{
 if(helpIntent(message))return previous;
 const parsed=prefsSchema.safeParse(discoveryArgs(message)??{});
 const next=anchor(message)?(parsed.success?parsed.data:{}):{...previous};
 const spice=explicitSpice(message);
 if(spice&&(anchor(message)||spiceFollowup(message)||/^order\b/i.test(message)))next.spice_level=spice;
 if(cheaperFollowup(message))next.sort_by='price';
 return next;
}
// Memory is durable, versioned and independent of bounded chat history. Old
// records are upgraded lazily from their retained transcript, without a DDL change.
export function rememberConstraints(stored:unknown,prior:string[],message:string):{memory:ConstraintMemory;hard:Constraints}{
 const parsed=memorySchema.safeParse(stored);
 const existing=parsed.success?parsed.data:{task:conversationConstraints(prior,''),sticky:mergeConstraints({exclude_allergens:extractConstraints(prior).exclude_allergens},{diet:prior.reduce<Constraints['diet']>((d,s)=>strongerDiet(d,personal(s)),undefined)})};
 const next=extractConstraints([message]);
 const sticky=mergeConstraints(existing.sticky,{exclude_allergens:next.exclude_allergens,diet:personal(message)});
 const task=anchor(message)?next:mergeConstraints(existing.task,next);
 // Implied ETA from discovery ("quick lunch") is also part of this task.
 const parsedImplicit=constraintsSchema.safeParse(discoveryArgs(message)??{});
 const implicit=anchor(message)&&parsedImplicit.success?parsedImplicit.data:{};
 const effectiveTask=mergeConstraints(task,implicit);
 const previous=parsed.success&&parsed.data.schemaVersion===2?parsed.data.preferences??{}:prior.reduce(preferenceStep,{});
 const preferences=preferenceStep(previous,message);
 return {memory:{schemaVersion:2,sessionOrderIds:parsed.success?parsed.data.sessionOrderIds:undefined,originalBudget:parsed.success?parsed.data.originalBudget:undefined,searchPage:parsed.success?parsed.data.searchPage:undefined,checkoutAddress:parsed.success?parsed.data.checkoutAddress:undefined,task:effectiveTask,sticky,preferences,searching:anchor(message)?isDiscovery(message):parsed.success&&Boolean(parsed.data.searching),pendingAlternative:!anchor(message)&&parsed.success&&Boolean(parsed.data.pendingAlternative),active:parsed.success&&!anchor(message)?parsed.data.active??null:null,lastSuccessful:parsed.success&&!anchor(message)?parsed.data.lastSuccessful??parsed.data.active??null:null,decision:parsed.success&&!anchor(message)?parsed.data.decision??null:null,focus:parsed.success&&!anchor(message)?parsed.data.focus??null:null,reviewChoice:parsed.success&&!anchor(message)?parsed.data.reviewChoice??null:null,pendingAdd:parsed.success&&!anchor(message)?parsed.data.pendingAdd??null:null,presentation:parsed.success&&!anchor(message)?parsed.data.presentation??null:null,lastRecommendation:parsed.success&&!anchor(message)?parsed.data.lastRecommendation??null:null,comparison:parsed.success&&!anchor(message)?parsed.data.comparison??null:null,referenceHistory:parsed.success?parsed.data.referenceHistory??(parsed.data.lastSuccessful?[parsed.data.lastSuccessful]:[]):[]},hard:mergeConstraints(effectiveTask,sticky)};
}
// Live mode loads durable state without calling discoveryArgs/preferenceStep.
 // Only the independent safety extractor can tighten constraints before planning.
export function liveConstraints(stored:unknown,prior:string[],message:string):{memory:ConstraintMemory;hard:Constraints}{
 const parsed=memorySchema.safeParse(stored);
 const existing=parsed.success?parsed.data:undefined;
 const next=extractConstraints([message]);
 const task=mergeConstraints(existing?.task??extractConstraints(prior),next);
 const originalBudget=existing?.originalBudget??prior.map(turn=>extractConstraints([turn]).max_price).find(value=>value!==undefined)??existing?.task.max_price??next.max_price;
 const sticky=mergeConstraints(existing?.sticky??{exclude_allergens:extractConstraints(prior).exclude_allergens,diet:prior.reduce<Constraints['diet']>((d,s)=>strongerDiet(d,personal(s)),undefined)}, {exclude_allergens:extractConstraints([message]).exclude_allergens,diet:personal(message)});
 const preferences={...existing?.preferences};
 // Lazily repair poisoned v0.6.x state without deleting real dish names.
 for(const field of ['query','cuisine'] as const){const clean=entityQuery(preferences[field]);if(clean)preferences[field]=clean;else delete preferences[field]}
 return {memory:{schemaVersion:2,sessionOrderIds:existing?.sessionOrderIds,searchPage:existing?.searchPage,checkoutAddress:existing?.checkoutAddress,...(originalBudget===undefined?{}:{originalBudget}),task,sticky,preferences,searching:existing?.searching??false,pendingAlternative:existing?.pendingAlternative??false,active:existing?.active??null,lastSuccessful:existing?.lastSuccessful??null,decision:existing?.decision??null,focus:existing?.focus??null,recommendation:existing?.recommendation??null,presentation:existing?.presentation??null,lastRecommendation:existing?.lastRecommendation??null,reviewChoice:existing?.reviewChoice??null,pendingAdd:existing?.pendingAdd??null,comparison:existing?.comparison??null,referenceHistory:existing?.referenceHistory??[]},hard:mergeConstraints(task,sticky)};
}
export function refinementArgs(memory:ConstraintMemory,hard:Constraints,profileBudget:number):Record<string,unknown>{
 const {cheaperThan,fasterThan,quantity,novelty_excluded,...prefs}=memory.preferences;
 const max=Math.min(profileBudget,hard.max_price??Infinity,cheaperThan===undefined?Infinity:Math.round(cheaperThan*100-1)/100);
 const eta=Math.min(hard.max_eta_minutes??Infinity,fasterThan===undefined?Infinity:Math.max(1,fasterThan-1));
 return compileSearch({...prefs,...hard,...(novelty_excluded?.length?{exclude_dish_ids:novelty_excluded}:{}),max_price:max,...(Number.isFinite(eta)?{max_eta_minutes:eta}:{}),quantity:quantity??1,limit:30});
}
export function parsePlan(message:string):MealRequest|null{
 const t=normalizeMealPhrases(message).toLowerCase().trim().replace(/\bentr[ée]e\b/g,'main course').replace(/\bsweet course\b/g,'dessert').replace(/\bveggie\b/g,'vegetarian');
 if(!isPlanIntent(t))return null;
 const people=t.match(/\bfor\s+(\d+|one|two|three|four|five|six)\s*(?:people|persons?|guests?)?\b/);
 const n=people?count(people[1]):1;
 const courses:MealCourse[]=[];
 if(/\b(?:starter|starters|appeti[sz]er|appeti[sz]ers)\b/.test(t))courses.push('starter');
 if(/\bmain(?: course)?s?\b/.test(t))courses.push('main');
 if(/\bdesserts?\b/.test(t))courses.push('dessert');
 const hard=extractConstraints([t]);
 const quantities:Partial<Record<MealCourse,number>>={};
 let invalidQuantity=false;
 const withoutCounts=t.replace(/\b(\d+|one|two|three|four|five|six)\s+(starters?|appeti[sz]ers?|main(?: courses?)?s?|desserts?)\b/g,(_,n:string,label:string)=>{
  const course:MealCourse=/^main/.test(label)?'main':/^dessert/.test(label)?'dessert':'starter';
  const quantity=count(n);if(quantities[course]!==undefined||quantity<1||quantity>6)invalidQuantity=true;
  quantities[course]=quantity;return label;
 });
 if(invalidQuantity)return null;
 // Consume only supported grammar. Unknown cuisines, quantities, dietary
 // modifiers, mixed-group restrictions and exclusions require clarification.
 let rest=withoutCounts.replace(/^(?:please\s+)?(?:plan|build|create|put together|optimi[sz]e|compare)\s+/,'')
 .replace(/\b(?:three|3)[ -]course\b/g,m=>courses.length===3?' ':m)
 .replace(/\b(?:all[ -]in|delivery included|including delivery)\b/g,' ')
 .replace(/\b(?:under|below|within|at most|up to|budget(?: of)?)\s*₹?\s*\d[\d,]*(?:\s*(?:rupees|rs\.?|inr|minutes?|mins?))?/g,' ')
 .replace(/\bin\s+\d+\s*(?:minutes?|mins?)\b/g,' ')
 .replace(/\bfor\s+(?:\d+|one|two|three|four|five|six)\s*(?:people|persons?|guests?)?\b/g,' ')
 .replace(/\b(?:no|without|avoid|exclude|excluding|allergic to)\s+[a-z ,&]+/g,m=>{const parts=m.replace(/^(?:no|without|avoid|exclude|excluding|allergic to)\s+/,'').split(/\s*(?:,|\band\b|&|\bor\b)\s*/).filter(Boolean);return parts.every(p=>extractConstraints(['no '+p.trim()]).exclude_allergens?.length&&/^(?:peanuts?|groundnuts?|milk|dairy|eggs?|gluten|soy|soya|sesame|mustard|cashews?|almonds?|tree nuts?|nuts?|shellfish|fish|prawns?|shrimp|crustaceans|wheat)$/.test(p.trim()))?' ':m})
 .replace(/\b(?:i am|i'm)\s+(?:a\s+)?(?:vegetarian|veg|jain|eggetarian)\b/g,' ')
 .replace(/\b(?:a|an|the|me|us|please|full|complete|meal|meals|meal plan|dinner|lunch|breakfast|with|including|include|and|vegetarian|veg|jain|eggetarian|spicy|mild|medium spicy|extra hot|very spicy|starter|starters|appeti[sz]ers?|main|mains|course|courses|desserts?)\b/g,' ')
 .replace(/[,.;!?\s]+/g,'');
 if(rest||!Number.isInteger(n)||n<1||n>6||/₹/.test(t)&&hard.max_price===undefined||/\b(?:minutes?|mins?)\b/.test(t)&&hard.max_eta_minutes===undefined)return null;
 const result=mealRequestSchema.safeParse({people:n,courses:courses.length?courses:['starter','main'],...(Object.keys(quantities).length?{course_quantities:quantities}:{}),...(/\b(?:extra hot|very spicy)\b/.test(t)?{spice_level:'extra_hot'}:/\bmedium spicy\b/.test(t)?{spice_level:'medium'}:/\bspicy\b/.test(t)?{spice_level:'hot'}:/\bmild\b/.test(t)?{spice_level:'mild'}:{})});
 return result.success&&(!result.data.spice_level||result.data.courses.includes('main'))?result.data:null;
}
export function planEdit(message:string,prior:MealRequest|undefined):MealRequest|null{
 if(!prior)return null;
 const t=message.toLowerCase().trim().replace(/[.!?]+$/,'').replace(/,?\s+please$/,'').replace(/^(?:actually[,]?\s+)?(?:(?:can you|could you|please)\s+)?/,'').replace(/^(make it|change (?:the )?quantity to|use)( (?:\d+|one|two|three|four|five|six) (?:starters?|appeti[sz]ers?|main(?: courses?)?s?|desserts?))(?:,? (?:and|but) keep everything else (?:the )?(?:same|unchanged))$/,'$1$2');
 const courseCount=t.match(/^(?:make it|change (?:the )?quantity to|use) (\d+|one|two|three|four|five|six) (starters?|appeti[sz]ers?|main(?: courses?)?s?|desserts?)(?: portions)?$/);
 if(courseCount){const course:MealCourse=/^main/.test(courseCount[2])?'main':/^dessert/.test(courseCount[2])?'dessert':'starter';const n=count(courseCount[1]);if(prior.courses.includes(course)&&n>=1&&n<=6)return {...prior,course_quantities:{...prior.course_quantities,[course]:n}};return null;}
 const n=t.match(/^make it (?:for )?(\d+|one|two|three|four|five|six)(?: people)?$/);
 if(n&&count(n[1])>=1&&count(n[1])<=6)return {...prior,people:count(n[1])};
 if(prior.courses.includes('main')&&/^make it (?:spicy|mild|less spicy)$/.test(t))return {...prior,spice_level:t==='make it spicy'?'hot':'mild'};
 if(prior.courses.includes('main')&&/^make the main(?: course)? (?:mild|less spicy)$/.test(t))return {...prior,spice_level:'mild'};
 // The optimizer always restricts combinations to one restaurant. Replan
 // rather than claim a stale quote is still available.
 if(/^(?:keep (?:all )?the courses (?:at|from) (?:a single|one) (?:kitchen|restaurant)|(?:can we )?get everything from (?:one|a single) restaurant)$/.test(t))return {...prior};
 if(/^(?:add (?:a )?dessert(?: to the plan)?(?: without exceeding (?:my|the) budget)?|(?:fit in|add) a (?:sweet course|dessert) if the total still works)$/.test(t))return {...prior,courses:[...new Set<MealCourse>([...prior.courses,'dessert'])]};
 return null;
}
export const planChoice=(message:string)=>message.trim().match(/^add meal plan ([1-3]) to my cart[.!]?$/i)?.[1];
export type PlanOutcome=AssistantOutcome&{plans?:MealPlan[];mealRequest?:MealRequest;mealOrigin?:MealRequest;recovery?:import('./adaptive-recovery').RecoveryFacts};
export async function runMealPlan(request:MealRequest,call:Call,lang:GenieLanguage):Promise<PlanOutcome>{
 const result=await call('plan_meal',request);
 if(!Array.isArray(result?.plans))return {text:localized(lang,'I could not calculate a meal plan. Please retry.','भोजन योजना नहीं बन सकी। फिर कोशिश करें।','ಊಟದ ಯೋಜನೆ ಸಿದ್ಧವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.')};
 const closed=closureText(result,lang);if(closed)return {text:closed,actions:['home']};
 if(result.reason==='allergen_coverage')return coverageReply(lang);
 if(result.reason==='cart_not_empty')return {text:localized(lang,'Your cart already contains food. Review it before planning a new meal; nothing was replaced.','कार्ट में खाना है। नई योजना से पहले कार्ट देखें। कुछ नहीं बदला गया।','ಕಾರ್ಟ್‌ನಲ್ಲಿ ಆಹಾರವಿದೆ. ಹೊಸ ಯೋಜನೆಗೂ ಮೊದಲು ಪರಿಶೀಲಿಸಿ. ಏನೂ ಬದಲಾಗಿಲ್ಲ.'),actions:['cart']};
 if(!result.plans.length)return {text:localized(lang,'No single restaurant can supply that complete combination within your current limits. Would you like fewer courses or fewer portions? I will not relax your diet, allergies or budget.','आपकी सीमाओं में एक रेस्तरां से पूरा संयोजन नहीं मिला। क्या कम कोर्स या कम मात्रा चाहेंगे? आहार, एलर्जी और बजट नहीं बदलूँगा।','ನಿಮ್ಮ ಮಿತಿಯಲ್ಲಿ ಒಂದೇ ರೆಸ್ಟೋರೆಂಟ್‌ನಿಂದ ಪೂರ್ಣ ಸಂಯೋಜನೆ ಸಿಗಲಿಲ್ಲ. ಕಡಿಮೆ ಕೋರ್ಸ್ ಅಥವಾ ಪ್ರಮಾಣ ಬೇಕೇ? ಆಹಾರ, ಅಲರ್ಜಿ ಮತ್ತು ಬಜೆಟ್ ಮಿತಿ ಬದಲಿಸುವುದಿಲ್ಲ.'),mealRequest:request};
 return {text:(request.course_quantities?localized(lang,'I used your requested course quantities, with one portion per person for any unspecified course. ','मैंने हर कोर्स की मांगी गई मात्रा रखी। बाकी में प्रति व्यक्ति एक हिस्सा है। ','ಕೋರಿದ ಕೋರ್ಸ್ ಪ್ರಮಾಣವನ್ನು ಬಳಸಿದ್ದೇನೆ. ಉಳಿದ ಕೋರ್ಸ್‌ಗಳಿಗೆ ಒಬ್ಬರಿಗೆ ಒಂದು ಭಾಗ. '):localized(lang,'Each course has one portion per person. ','हर कोर्स में प्रति व्यक्ति एक हिस्सा है। ','ಪ್ರತಿ ಕೋರ್ಸ್‌ಗೆ ಒಬ್ಬರಿಗೆ ಒಂದು ಭಾಗ. '))+localized(lang,'I compared complete meal combinations from single restaurants using your limits. Choose a plan to add it to your cart; nothing has been added or ordered.','आपकी सीमाओं में एक ही रेस्तरां के भोजन संयोजन की तुलना की। कार्ट में जोड़ने के लिए योजना चुनें; अभी कुछ नहीं जोड़ा या ऑर्डर किया गया।','ನಿಮ್ಮ ಮಿತಿಯೊಳಗೆ ಒಂದೇ ರೆಸ್ಟೋರೆಂಟ್‌ನ ಊಟದ ಸಂಯೋಜನೆಗಳನ್ನು ಹೋಲಿಸಿದೆ. ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಲು ಯೋಜನೆ ಆರಿಸಿ; ಏನನ್ನೂ ಸೇರಿಸಿಲ್ಲ ಅಥವಾ ಆರ್ಡರ್ ಮಾಡಿಲ್ಲ.'),plans:result.plans,mealRequest:request};
}
export function clarifyPlan(lang:GenieLanguage):PlanOutcome{return {text:localized(lang,'Tell me the number of people (1–6), courses (starter, main, dessert), total budget and shared dietary restrictions. I can plan only one restaurant per cart.','लोगों की संख्या (1–6), कोर्स, कुल बजट और साझा आहार सीमाएं बताएं। एक कार्ट में एक रेस्तरां की योजना बना सकता हूँ।','ಜನರ ಸಂಖ್ಯೆ (1–6), ಕೋರ್ಸ್‌ಗಳು, ಒಟ್ಟು ಬಜೆಟ್ ಮತ್ತು ಹಂಚಿಕೊಂಡ ಆಹಾರ ಮಿತಿಗಳನ್ನು ತಿಳಿಸಿ. ಒಂದು ಕಾರ್ಟ್‌ಗೆ ಒಂದೇ ರೆಸ್ಟೋರೆಂಟ್ ಯೋಜಿಸಬಹುದು.')}}
export async function chooseMeal(plan:MealPlan|undefined,call:Call,lang:GenieLanguage):Promise<AssistantOutcome>{
 if(!plan||Date.parse(plan.expires_at)<=Date.now())return {text:localized(lang,'That meal plan is no longer active. Ask me to plan again.','वह भोजन योजना अब सक्रिय नहीं है। फिर योजना मांगें।','ಆ ಊಟದ ಯೋಜನೆ ಸಕ್ರಿಯವಾಗಿಲ್ಲ. ಮತ್ತೆ ಯೋಜನೆ ಕೇಳಿ.')};
 const updated=await call('add_meal_to_cart',{items:plan.items.map(i=>({dish_id:i.dish_id,quantity:i.quantity})),expected_version:plan.cart_version,expected_total_paise:Math.round(plan.total*100),expected_eta_minutes:plan.eta_minutes,max_price:plan.evidence.budget,max_eta_minutes:plan.evidence.etaLimit,diet:plan.evidence.diet,exclude_allergens:plan.evidence.excluded});
 if(!Array.isArray(updated?.items))return {text:localized(lang,'The meal quote is no longer valid. Your cart was not changed by this operation. Request a fresh plan.','भोजन की कीमत या उपलब्धता बदल गई। इस क्रिया से कार्ट नहीं बदला। फिर योजना मांगें।','ಊಟದ ಬೆಲೆ ಅಥವಾ ಲಭ್ಯತೆ ಬದಲಾಗಿದೆ. ಈ ಕ್ರಿಯೆಯಿಂದ ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ. ಹೊಸ ಯೋಜನೆ ಕೇಳಿ.'),actions:['cart']};
 const preview=await call('preview_order',{});
 if(!preview?.confirmation_id)return {text:tr(lang,'I updated your cart, but could not validate a checkout preview. Please request a new preview before ordering.'),actions:['cart']};
 return {preview,text:previewReply(lang,preview.total,preview.eta_minutes,preview.items.map((i:any)=>i.quantity+' × '+i.name).join('\n'),preview.items[0]?.restaurant_name)};
}

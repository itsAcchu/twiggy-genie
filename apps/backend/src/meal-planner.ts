import {z} from 'zod';
import type {User} from '@prisma/client';
import {search,viewCart} from './commerce';
import {constraintsSchema,normalizeAllergens,unsupportedAllergens,dietAllows,DietSchema,fail,type Constraints,type Diet} from './policy';
import type {MealPlan,MealCourse,MealRequest,DecisionEvidence,GenieSuggestion} from '../../../packages/guide/assistant';
export const courseSchema=z.enum(['starter','main','dessert']);
const portionCount=z.number().int().min(1).max(6);
const quantitiesSchema=z.object({starter:portionCount.optional(),main:portionCount.optional(),dessert:portionCount.optional()}).strict();
const pinsSchema=z.object({starter:z.string().min(1).max(120).optional(),main:z.string().min(1).max(120).optional(),dessert:z.string().min(1).max(120).optional()}).strict();
const revisionSchema=z.object({course:courseSchema,previous_dish_id:z.string().min(1).max(120),pinned:pinsSchema,cheaper_than:z.number().positive().optional(),cooler_than:z.enum(['mild','medium','hot','extra_hot']).optional()}).strict();
export const mealRequestSchema=z.object({people:z.number().int().min(1).max(6),courses:z.array(courseSchema).min(1).max(3).refine(v=>new Set(v).size===v.length),spice_level:z.enum(['mild','medium','hot','extra_hot']).optional(),course_quantities:quantitiesSchema.optional()});
export const planSchema=constraintsSchema.merge(mealRequestSchema).extend({revision:revisionSchema.optional()});
export type MealRevision=z.infer<typeof revisionSchema>;
export const portions=(request:MealRequest,course:MealCourse)=>request.course_quantities?.[course]??request.people;
const heat:Record<string,number>={mild:0,medium:1,hot:2,extra_hot:3};
export function validMealShape(request:MealRequest,revision?:MealRevision){
 if(!mealRequestSchema.safeParse(request).success||Object.keys(request.course_quantities??{}).some(c=>!request.courses.includes(c as MealCourse)))return false;
 if(!revision)return true;
 if(!revisionSchema.safeParse(revision).success||!request.courses.includes(revision.course)||request.courses.length<2)return false;
 const pins=Object.entries(revision.pinned);
 return pins.length===request.courses.length-1&&pins.every(([course,id])=>course!==revision.course&&request.courses.includes(course as MealCourse)&&id!==revision.previous_dish_id)&&new Set(pins.map(([,id])=>id)).size===pins.length&&((revision.course==='dessert'&&revision.cheaper_than!==undefined&&revision.cooler_than===undefined)||(revision.course==='main'&&revision.cooler_than!==undefined&&revision.cheaper_than===undefined));
}
export const addMealSchema=constraintsSchema.extend({items:z.array(z.object({dish_id:z.string().min(1).max(120),quantity:z.number().int().min(1).max(6)})).min(1).max(3),expected_version:z.number().int().nonnegative(),expected_total_paise:z.number().int().positive(),expected_eta_minutes:z.number().int().positive().max(180)});
const starters=new Set(['bhel puri','medu vada','pani puri','sprouts chaat','veg manchurian','chilli paneer','fish fry','paneer tikka salad','quinoa salad']);
const desserts=new Set(['chocolate brownie','fruit custard','gulab jamun','peanut chikki','rasmalai']);
const mains=new Set(['aloo paratha','butter chicken','chettinad chicken','chicken kathi roll','chole bhature','crab masala','dabeli','dal makhani','egg biryani','egg fried rice','grilled chicken bowl','hyderabadi chicken biryani','idli sambar','jeera rice','kadai paneer','kung pao chicken','lemon rice','masala dosa','millet khichdi','mutton biryani','mysore masala dosa','paneer biryani','paneer butter masala','pav bhaji','prawn curry','rava upma','rogan josh','schezwan fried rice','vada pav','veg dum biryani','veg hakka noodles','veg thali (coastal)']);
export const courseOf=(name:string):MealCourse|undefined=>{const key=name.toLowerCase().replace(/ \((regular|large|combo|special)\)$/i,'').trim();return starters.has(key)?'starter':desserts.has(key)?'dessert':mains.has(key)?'main':undefined};
const strength:Record<Diet,number>={nonveg:0,eggetarian:1,veg:2,jain:3};
export const strongerDiet=(a:Diet|undefined,b:Diet|undefined):Diet|undefined=>!a?b:!b?a:strength[a]>=strength[b]?a:b;
export function evidence(user:Pick<User,'budgetPaise'|'diet'|'allergens'>,hard:Constraints,items:Pick<GenieSuggestion,'allergen_data_complete'|'diet'|'jain_friendly'|'allergens'>[],cartBudget?:number):DecisionEvidence{
 const diet=strongerDiet(user.diet,hard.diet)!;const excluded=normalizeAllergens([...user.allergens,...(hard.exclude_allergens??[])]);
 const complete=items.length>0&&items.every(i=>i.allergen_data_complete);
 const dietVerified=items.length>0&&items.every(i=>DietSchema.safeParse(i.diet).success&&dietAllows(diet,{diet:i.diet as Diet,jainFriendly:i.jain_friendly}));
 return {dietVerified,exclusionsVerified:complete&&!unsupportedAllergens(excluded).length&&items.every(i=>!normalizeAllergens(i.allergens).some(a=>excluded.includes(a))),budget:Math.min(user.budgetPaise/100,hard.max_price??Infinity,cartBudget??Infinity),...(hard.max_eta_minutes?{etaLimit:hard.max_eta_minutes}:{}),diet,excluded,catalogueAllergensChecked:complete};
}
type Row=Awaited<ReturnType<typeof search>>['results'][number];
type Candidate=Omit<MealPlan,'label'|'expires_at'|'cart_version'|'evidence'>;
const paise=(n:number)=>Math.round(n*100);
const identity=(x:Candidate)=>x.items.map(i=>i.dish_id).join(':');
const rankings=[['value',(a:Candidate,b:Candidate)=>a.total-b.total||a.eta_minutes-b.eta_minutes||b.rating-a.rating],['fastest',(a:Candidate,b:Candidate)=>a.eta_minutes-b.eta_minutes||a.total-b.total||b.rating-a.rating],['rating',(a:Candidate,b:Candidate)=>b.rating-a.rating||a.total-b.total||a.eta_minutes-b.eta_minutes]] as const;
// Exact bounded enumeration of the official city catalogue, grouped by restaurant.
// No model scores, no cross-restaurant combinations, one fee, max prep ETA.
export function optimizeMeals(rows:Row[],request:MealRequest,budget:number,revision?:MealRevision):{label:MealPlan['label'];candidate:Candidate}[]{
 if(!validMealShape(request,revision))return [];
 const groups=new Map<string,Row[]>();for(const row of rows){const g=groups.get(row.restaurant_id)??[];g.push(row);groups.set(row.restaurant_id,g)}
 const best=new Map<MealPlan['label'],Candidate>();
 for(const g of groups.values()){
  const choices=request.courses.map(course=>g.filter(r=>courseOf(r.dish.name)===course&&(!revision||(course===revision.course?r.dish.dish_id!==revision.previous_dish_id&&(revision.cheaper_than===undefined||paise(r.dish.price)<paise(revision.cheaper_than))&&(revision.cooler_than===undefined||(heat[r.dish.spice_level]??Infinity)<heat[revision.cooler_than]):r.dish.dish_id===revision.pinned[course]))&&(course!=='main'||!request.spice_level||r.dish.spice_level===request.spice_level||request.spice_level==='hot'&&r.dish.spice_level==='extra_hot')));
  if(choices.some(c=>!c.length))continue;
  const fee=paise(g[0].dish.total_price)-paise(g[0].dish.price);
  const visit=(index:number,picked:Row[],subtotal:number)=>{
   if(subtotal+fee>paise(budget))return;
   if(index<choices.length){for(const r of choices[index])visit(index+1,[...picked,r],subtotal+paise(r.dish.price)*portions(request,request.courses[index]));return}
   const candidate:Candidate={restaurant_name:g[0].name,items:picked.map((r,i)=>({...r.dish,restaurant_name:r.name,quantity:portions(request,request.courses[i]),course:request.courses[i]})),subtotal:subtotal/100,delivery_fee:fee/100,total:(subtotal+fee)/100,eta_minutes:Math.max(...picked.map(r=>r.dish.eta_minutes)),rating:picked.reduce((n,r)=>n+r.dish.rating,0)/picked.length};
   for(const [label,compare] of rankings){const old=best.get(label);if(!old||compare(candidate,old)<0||compare(candidate,old)===0&&identity(candidate)<identity(old))best.set(label,candidate)}
  };
  visit(0,[],0);
 }
 const seen=new Set<string>();return rankings.flatMap(([label])=>{const candidate=best.get(label);if(!candidate||seen.has(identity(candidate)))return [];seen.add(identity(candidate));return [{label,candidate}]});
}
export async function planMeal(user:User,request:z.infer<typeof planSchema>){
 if(!validMealShape(request,request.revision))fail('INVALID_INPUT','Course quantities or revision do not match the meal request.');
 if(request.spice_level&&!request.courses.includes('main'))fail('INVALID_INPUT','Spice preference requires a main course.');
 const cart=await viewCart(user.id);
 if(cart.items.length)return {plans:[],reason:'cart_not_empty' as const};
 const limit=Math.min(cart.budget,request.max_price??Infinity);
 // The public search tool remains limited to 30. Internally the same policy
 // evaluates the entire official 500-dish city catalogue for the optimizer.
 const result=await search(user,{...constraintsSchema.parse(request),max_price:limit,limit:500});
 if(result.coverage)return {plans:[],reason:'allergen_coverage' as const};
 const plans=optimizeMeals(result.results,request,limit,request.revision).map(({label,candidate})=>({...candidate,label,cart_version:cart.version,expires_at:new Date(Date.now()+5*60000).toISOString(),evidence:evidence(user,request,candidate.items,cart.budget)}));
 return {plans,...(!plans.length?{reason:result.availability?'city_closed' as const:'no_combination' as const}:{}),...(result.availability?{availability:result.availability}:{})};
}

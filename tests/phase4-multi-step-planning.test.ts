import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePlan,planEdit,liveConstraints} from '../apps/backend/src/intelligence';
import {normalizeMealPhrases,explicitCourseCounts} from '../apps/backend/src/meal-phrases';
import {normalizeInput} from '../apps/backend/src/input-language';
import {mealFollowup,followMeal} from '../apps/backend/src/meal-dialogue';
import {optimizeMeals,planSchema,validMealShape,type MealRevision} from '../apps/backend/src/meal-planner';
import {unsupportedExclusion} from '../apps/backend/src/genie-assistance';
import {allergenBlock} from '../packages/guide/allergen-policy';
import type {MealPlan,MealRequest} from '../packages/guide/assistant';

const req:MealRequest={people:4,courses:['starter','main','dessert'],course_quantities:{starter:2,main:4,dessert:2}};
const row=(restaurant_id:string,dish_id:string,name:string,price:number,eta_minutes=20,rating=4,spice_level='mild')=>({restaurant_id,name:restaurant_id,city:'Bengaluru',rating:4,cuisines:['Indian'],dish:{dish_id,name,price,total_price:price+20,eta_minutes,rating,diet:'veg' as const,jain_friendly:false,allergen_data_complete:true,allergens:[],spice_level,prep_time_minutes:10,cuisine:'Indian'},distance_km:1});
const rows=[row('a','starter','Medu Vada',50),row('a','main','Masala Dosa',90,25,4,'hot'),row('a','dessert','Rasmalai',60),row('b','starter-b','Bhel Puri',2),row('b','main-b','Jeera Rice',5)];
const plan=(candidate:ReturnType<typeof optimizeMeals>[number]['candidate']):MealPlan=>({...candidate,label:'value',cart_version:0,expires_at:new Date(Date.now()+60000).toISOString(),evidence:{budget:1200,diet:'veg',excluded:['peanuts'],catalogueAllergensChecked:true,dietVerified:true,exclusionsVerified:true}});
test('explicit counts, shared diet, guest allergy, budget and delivery survive normalization',()=>{
 const message='Plan dinner for four people under ₹1,200. Two starters, four main-course portions and two desserts. Everyone is vegetarian, one person has a peanut allergy, and delivery must be within 40 minutes.';
 const text=normalizeMealPhrases(normalizeInput(message).text);
 assert.deepEqual(parsePlan(text),req);
 assert.deepEqual(liveConstraints(null,[],text).hard,{max_price:1200,max_eta_minutes:40,diet:'veg',exclude_allergens:['peanuts']});
 assert.equal(unsupportedExclusion(text),false);
});
test('unsupported quantities, conflicting counts, mixed diets and compound orders are not consumed',()=>{
 for(const text of ['Plan dinner for four with 7 starters and main','Plan dinner for four with two starters and three starters','Plan dinner for four with two starters and four mains, some vegan','Plan dinner for four with two starters and four mains and place the order','Plan dinner for four with two different starters and four mains','Plan dinner for four with two starters per person and four mains']){
  assert.equal(parsePlan(text),null,text);
 }
 assert(explicitCourseCounts('Plan dinner for four with 7 starters and main'));
 assert(unsupportedExclusion(normalizeMealPhrases('Plan dinner for four with two starters. One person has an onion allergy.')));
 assert.equal(planSchema.safeParse({...req,course_quantities:{main:0}}).success,false);
 assert.equal(validMealShape({...req,courses:['main']}),false);
});
test('optimizer charges one delivery fee, respects exact counts, max ETA and inclusive budget',()=>{
 const result=optimizeMeals(rows,req,600);
 assert.equal(result.length,1);const p=result[0].candidate;
 assert.equal(p.subtotal,580);assert.equal(p.total,600);assert.equal(p.delivery_fee,20);assert.equal(p.eta_minutes,25);
 assert.deepEqual(p.items.map(i=>[i.course,i.quantity]),[['starter',2],['main',4],['dessert',2]]);
 assert.deepEqual(optimizeMeals(rows,req,599.99),[]);
 assert.deepEqual(optimizeMeals(rows.filter(r=>r.dish.dish_id!=='dessert'),req,10000),[]);
});
test('new group size changes unspecified courses only; an explicit count edit changes just that course',()=>{
 const edited=planEdit('Make it two desserts',req);
 assert.deepEqual(edited,req);
 assert.deepEqual(planEdit('Use three desserts',req),{...req,course_quantities:{starter:2,main:4,dessert:3}});
 assert.equal(planEdit('Use three desserts and order it',req),null);
 const resized=planEdit('Make it for three people',{people:4,courses:['starter','main','dessert'],course_quantities:{starter:2}})!;
 assert.deepEqual(optimizeMeals(rows,resized,1200)[0].candidate.items.map(i=>i.quantity),[2,3,3]);
});
const revision:MealRevision={course:'dessert',previous_dish_id:'dessert',pinned:{starter:'starter',main:'main'},cheaper_than:60};
test('pin-aware optimization searches alternatives hidden by global rankings and retains quantities',()=>{
 const alternatives=[...rows,row('a','replacement','Fruit Custard',50),row('a','cheap-starter','Pani Puri',10,9,5),row('a','cheap-main','Jeera Rice',10,9,5),row('b','cheap-dessert','Gulab Jamun',1,3,5)];
 const global=optimizeMeals(alternatives,req,1200);
 assert(global.every(p=>!p.candidate.items.some(i=>i.dish_id==='starter')));
 const locked=optimizeMeals(alternatives,req,1200,revision);
 assert(locked.length);
 assert.deepEqual(locked[0].candidate.items.map(i=>[i.dish_id,i.quantity]),[['starter',2],['main',4],['replacement',2]]);
 assert.equal(locked[0].candidate.total,580);
 assert.deepEqual(optimizeMeals(alternatives.filter(r=>r.dish.dish_id!=='main'),req,1200,revision),[]);
 assert.deepEqual(optimizeMeals(alternatives,req,1200,{...revision,pinned:{main:'main'}}),[]);
});
test('main-course revision accepts strictly cooler dishes without changing pinned courses',()=>{
 const choices=[...rows,row('a','medium-main','Jeera Rice',90,20,5,'medium'),row('a','hot-main','Millet Khichdi',1,1,5,'hot')];
 const result=optimizeMeals(choices,req,1200,{course:'main',previous_dish_id:'main',cooler_than:'hot',pinned:{starter:'starter',dessert:'dessert'}});
 assert(result.length);assert(result.every(p=>p.candidate.items.find(i=>i.course==='main')?.dish_id==='medium-main'));
});
test('explicit plan index resolves ambiguity and only refreshed pinned bundles are returned',async()=>{
 const before=plan(optimizeMeals(rows,req,1200)[0].candidate);
 const f=mealFollowup('Replace only the dessert with a cheaper option in meal plan 2.',req)!;
 assert.equal(f.planIndex,1);
 let calls=0;
 const result=await followMeal(f,[before,before],async(name,args)=>{
  assert.equal(name,'plan_meal');assert.deepEqual(args.revision,revision);calls++;
  const candidate=optimizeMeals([...rows,row('a','replacement','Fruit Custard',50)],req,1200,revision)[0].candidate;
  return {plans:[plan(candidate)]};
 },'en');
 assert.equal(calls,1);assert.equal(result.plans?.[0].total,580);
 assert.deepEqual(result.mealRequest,req);
 const uncertain=await followMeal(mealFollowup('Replace only the dessert with a cheaper option.',req)!,[before,before],async()=>assert.fail('ambiguous request must not search'),'en');
 assert.match(uncertain.text,/Which previous meal plan/);
});
const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('live counted meal and budget revision stay in meal mode; explicit selection revalidates without placing an order',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const res=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:1800})});
 assert(res.ok);const {token}=await res.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let conversation_id:string|undefined;
 const get=async(path:string)=>{const r=await fetch(new URL(path,base),{headers});assert(r.ok);return r.json()};
 const turn=async(message:string)=>{
  const r=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await r.text();assert(r.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);assert(!events.some(e=>e.event==='provider_attempt'),raw);
  return {raw,tools:events.filter(e=>e.event==='tool_start').map(e=>e.data),plans:events.find(e=>e.event==='meal_plans')?.data as MealPlan[]|undefined};
 };
 const counts={starter:1,main:2};
 const start=await turn('Plan dinner for two people under ₹1800 with one starter and two mains. Vegetarian. No peanuts.');
 assert.deepEqual(start.tools.map(t=>t.name),['plan_meal']);assert.deepEqual(start.tools[0].args.course_quantities,counts);assert(start.plans?.length,start.raw);
 const edit=await turn('Actually, make it ₹1700');
 assert.deepEqual(edit.tools.map(t=>t.name),['plan_meal']);assert.deepEqual(edit.tools[0].args.course_quantities,counts);assert.equal(edit.tools[0].args.max_price,1700);assert(edit.plans?.length,edit.raw);
 for(const p of edit.plans){
  assert(p.total<=1700);assert.equal(Math.round(p.total*100),Math.round(p.delivery_fee*100)+p.items.reduce((n,i)=>n+Math.round(i.price*100)*i.quantity!,0));
  assert.equal(p.items.length,2);for(const i of p.items){assert(i.course==='starter'||i.course==='main');assert.equal(i.quantity,counts[i.course]);assert.equal(i.diet,'veg');assert.equal(allergenBlock(['peanuts'],i.allergens,i.allergen_data_complete),null)}
 }
 assert.equal((await get('/api/cart')).items.length,0);
 const selected=await turn('Add meal plan 1 to my cart');
 assert.deepEqual(selected.tools.map(t=>t.name),['add_meal_to_cart','preview_order'],selected.raw);
 const cart=await get('/api/cart');assert.equal(cart.total,edit.plans[0].total);assert.equal(cart.items.reduce((n:number,i:any)=>n+i.quantity,0),3);
 assert.equal((await get('/api/orders')).length,0);
});

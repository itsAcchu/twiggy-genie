import {type MealRevision} from './meal-planner';
import {planEdit,runMealPlan,type PlanOutcome} from './intelligence';
import {localCopy} from './constraint-refinement';
import {referenceComparison} from './remembered-selection';
import {comparisonIntent} from './dish-comparison';
import type {MealCourse,MealPlan,MealRequest} from '../../../packages/guide/assistant';
import type {GenieLanguage} from '../../../packages/guide/languages';

type Call=(name:string,args:Record<string,unknown>)=>Promise<any>;
type Followup={kind:'edit'|'locked_main'|'locked_dessert'|'filling'|'explain'|'quote'|'compare'|'drop'|'recommend';request:MealRequest;limit?:number;planIndex?:number;goal?:'eta'|'price'};

// Consume the whole read-only edit. Never turn a compound order request into
// a meal quote. In particular, "keep the other courses" is not a general search.
export function mealFollowup(message:string,prior?:MealRequest):Followup|null{
 if(!prior)return null;
 const edit=planEdit(message,prior);
 if(edit)return {kind:'edit',request:edit};
 let t=message.toLowerCase().trim().replace(/[.!?]+$/,'').replace(/,?\s+please$/,'').replace(/^(?:please|can you|could you)\s+/,'');
 // Normalize only complete, constraint-preserving course edits. Named
 // restrictions are not stripped here: the dispatcher must enforce them.
 t=t.replace(/(?:,? (?:but|and) keep everything else unchanged)$/,' but keep all other courses');
 t=t.replace(/^(keep (?:the )?(?:one|two|three|four|five|six|[1-6]) (?:starters?|main(?: courses?)?s?|desserts?)(?: and (?:one|two|three|four|five|six|[1-6]) (?:starters?|main(?: courses?)?s?|desserts?))?) and (remove|drop|skip) (?:the )?(starter|main(?: course)?|dessert)$/,'$2 the $3 but $1');
 // Explicit course removal is a meal edit even when the last quote was empty.
 // Consume the entire request; any restated counts must match the retained courses.
 const removal=t.match(/^(?:remove|drop|skip) (?:the )?(starter|appeti[sz]er|main(?: course)?|dessert)(?:,? (?:but )?keep (?:the )?(?:(one|two|three|four|five|six|[1-6]) (starters?|main(?: courses?)?s?|desserts?)(?: and (one|two|three|four|five|six|[1-6]) (starters?|main(?: courses?)?s?|desserts?))?|(?:all )?(?:the )?(?:other|remaining) courses)(?: within (?:my|the) (?:original |current )?budget)?)?$/);
 if(removal){
  const course=(label:string):MealCourse=>/^main/.test(label)?'main':/^dessert/.test(label)?'dessert':'starter';
  const removed=course(removal[1]),courses=prior.courses.filter(c=>c!==removed);
  if(!prior.courses.includes(removed)||!courses.length)return null;
  const quantities={...prior.course_quantities};delete quantities[removed];
  const stated=[ [removal[2],removal[3]], [removal[4],removal[5]] ].filter(([n])=>n);
  const count=(n:string)=>Number(n)||['','one','two','three','four','five','six'].indexOf(n);
  if(stated.length&&(stated.length!==courses.length||new Set(stated.map(([,label])=>course(label))).size!==courses.length||stated.some(([n,label])=>!courses.includes(course(label))||count(n)!==(quantities[course(label)]??prior.people))))return null;
  const request={...prior,courses,course_quantities:quantities};
  if(!courses.includes('main'))delete request.spice_level;
  return {kind:'edit',request};
 }
 // A pinned-course refinement must retain the same verified dishes, not
 // treat "without changing" as an ingredient or simply replan all courses.
 const pinned=t.match(/^make (?:the )?main(?:s| courses?)? (?:milder|less spicy) without changing (?:the )?(starter|dessert)s?$/);
 if(pinned&&prior.courses.includes('main')&&prior.courses.includes(pinned[1] as MealCourse)&&prior.courses.length===2)
  return {kind:'locked_main',request:{...prior,spice_level:prior.spice_level==='extra_hot'?'hot':prior.spice_level==='hot'?'medium':'mild'}};
 const selection=t.match(/^(.*) in meal plan ([1-3])$/);
 const planIndex=selection?Number(selection[2])-1:undefined;
 if(selection)t=selection[1];
 if(prior.courses.includes('main')&&/^(?:(?:make|change) (?:the )?(?:main(?: course)?|entr[ée]e) (?:milder|less spicy)|can (?:the )?(?:main(?: course)?|entr[ée]e) be (?:milder|less spicy)) (?:while|and) (?:the )?other courses (?:stay|remain) (?:exactly )?the same$/.test(t))
  return {kind:'locked_main',planIndex,request:{...prior,spice_level:prior.spice_level==='extra_hot'?'hot':prior.spice_level==='hot'?'medium':'mild'}};
 if(prior.courses.includes('dessert')&&/^(?:switch|swap|replace|change) (?:just|only) (?:the )?(?:dessert|sweet course) (?:to|for|with) (?:a )?(?:cheaper|lower[ -]priced|less expensive) (?:one|option|dessert)$/.test(t))
  return {kind:'locked_dessert',planIndex,request:prior};
 if(selection)return null;
 if(referenceComparison(message))return {kind:'recommend',request:prior,goal:comparisonIntent(message)==='eta'?'eta':'price'};
 if(/^(?:revise|turn|make) (?:that|it|the (?:meal|plan)) (?:into |a )*(?:more substantial|more filling) (?:dinner|lunch|meal)$/.test(t))return {kind:'filling',request:prior};
 if(/^(?:walk me through|explain|tell me) how you (?:balanced|weighed|compared) (?:the )?(?:delivered bill|total price|cost|price) (?:against|and|with|versus) (?:the )?(?:wait|delivery time|eta)$/.test(t))return {kind:'explain',request:prior};
 if(/^(?:tell me|show(?: me)?|give me) (?:the |my )?(?:complete |final |detailed )?(?:meal |plan )?bill (?:with|including) delivery$/.test(t))return {kind:'quote',request:prior};
 if(/^(?:let me see|show(?: me)?|give me) (?:the |my )?(?:final |complete |detailed )?(?:meal |plan )?(?:price|cost|total) breakdown(?: including delivery)?$/.test(t))return {kind:'quote',request:prior};
 if(/^(?:let me see|show(?: me)?|give me) (?:the )?(?:itemi[sz]ed|detailed) (?:meal|plan) (?:total|bill|cost)(?: before (?:any order|ordering|checkout))?$/.test(t))return {kind:'quote',request:prior};
 if(/^(?:give me|show(?: me)?|compare) (?:the )?(?:top |best )?(?:pair of|two|2) meal (?:bundles|plans|combinations)(?: and how they differ)?$/.test(t))return {kind:'compare',request:prior};
 const drop=t.match(/^which course would you drop to keep (?:the )?(?:delivered bill|total|meal total) (?:at ₹\s*(\d[\d,]*(?:\.\d{1,2})?) or less|within (?:my|the) budget|under (?:my|the) budget)$/);
 if(drop&&prior.courses.includes('main')&&prior.courses.length>1){
  const limit=drop[1]===undefined?undefined:Number(drop[1].replaceAll(',',''));
  if(limit===undefined||limit>0&&limit<=100000)return {kind:'drop',request:prior,limit};
 }
 return null;
}
const heat:Record<string,number>={mild:0,medium:1,hot:2,extra_hot:3};
function sameOtherCourses(before:MealPlan,after:MealPlan,course:MealCourse){
 if(before.restaurant_name!==after.restaurant_name||before.items.length!==after.items.length)return false;
 return before.items.filter(i=>i.course!==course).every(i=>after.items.some(j=>j.course===i.course&&j.dish_id===i.dish_id&&j.quantity===i.quantity));
}
function lockedMatch(before:MealPlan,after:MealPlan,course:'main'|'dessert'){
 const a=before.items.find(i=>i.course===course),b=after.items.find(i=>i.course===course);
 return Boolean(a&&b&&a.dish_id!==b.dish_id&&a.quantity===b.quantity&&sameOtherCourses(before,after,course)
  &&(course==='main'?(heat[b.spice_level]??Infinity)<(heat[a.spice_level]??-1):b.price<a.price));
}
const quote=(plan:MealPlan,lang:GenieLanguage)=>[
 plan.restaurant_name,
 ...plan.items.map(i=>'- '+(i.quantity??1)+' × '+i.name+' · ₹'+((Math.round(i.price*100)*(i.quantity??1))/100)),
 localCopy(lang,'Delivery','डिलीवरी','ವಿತರಣೆ')+' · ₹'+plan.delivery_fee,
 localCopy(lang,'Total','कुल','ಒಟ್ಟು')+' · ₹'+plan.total+' · '+plan.eta_minutes+' min'
].join('\n');
export async function followMeal(f:Followup,priorPlans:MealPlan[]|undefined,call:Call,lang:GenieLanguage):Promise<PlanOutcome>{
 const copy=(en:string,hi:string,kn:string)=>localCopy(lang,en,hi,kn);
 const done=(r:PlanOutcome):PlanOutcome=>({...r,mealRequest:f.request,verifiedFallback:true});
 if(f.kind==='drop'){
  // Price each possible non-main removal without modifying the current request.
  const alternatives: {course:MealCourse;plan:MealPlan}[]=[];
  for(const course of f.request.courses.filter(c=>c!=='main')){
   const request={...f.request,courses:f.request.courses.filter(c=>c!==course)};
   if(request.course_quantities){request.course_quantities={...request.course_quantities};delete request.course_quantities[course];}
   const outcome=await runMealPlan(request,(name,args)=>call(name,{...args,...(f.limit===undefined?{}:{max_price:f.limit})}),lang);
   const cheapest=outcome.plans?.reduce((a,b)=>a.total<=b.total?a:b);
   if(cheapest)alternatives.push({course,plan:cheapest});
  }
  alternatives.sort((a,b)=>a.plan.total-b.plan.total||a.plan.eta_minutes-b.plan.eta_minutes);
  const best=alternatives[0];
  return done({text:best?copy('The lowest verified total after dropping one non-main course is this option. This is only a quote; your original course request and cart are unchanged.','एक गैर-मुख्य कोर्स हटाने पर यह सबसे कम सत्यापित कुल है। यह केवल कीमत है; मूल योजना और कार्ट नहीं बदले।','ಒಂದು ಮುಖ್ಯವಲ್ಲದ ಕೋರ್ಸ್ ತೆಗೆದಾಗ ಇದು ಕಡಿಮೆ ಪರಿಶೀಲಿತ ಒಟ್ಟು. ಇದು ಕೇವಲ ಬೆಲೆ; ಮೂಲ ಯೋಜನೆ ಮತ್ತು ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.')+'\n\n'+copy('Drop','हटाएँ','ತೆಗೆದುಹಾಕಿ')+': '+best.course+'\n'+quote(best.plan,lang):
   copy('I could not verify an eligible meal by dropping one non-main course. I will not increase the budget or change your cart. Would you like to see eligible individual dishes within the same budget and dietary restrictions?','एक गैर-मुख्य कोर्स हटाकर योग्य भोजन सत्यापित नहीं हुआ। बजट या कार्ट नहीं बदलूँगा। क्या आप उसी बजट और आहार संबंधी सीमाओं में अलग-अलग योग्य व्यंजन देखना चाहेंगे?','ಒಂದು ಮುಖ್ಯವಲ್ಲದ ಕೋರ್ಸ್ ತೆಗೆದು ಅರ್ಹ ಊಟ ಪರಿಶೀಲಿಸಲಾಗಲಿಲ್ಲ. ಬಜೆಟ್ ಅಥವಾ ಕಾರ್ಟ್ ಬದಲಿಸುವುದಿಲ್ಲ. ಇದೇ ಬಜೆಟ್ ಮತ್ತು ಆಹಾರ ನಿರ್ಬಂಧಗಳೊಳಗೆ ಅರ್ಹ ಪ್ರತ್ಯೇಕ ತಿನಿಸುಗಳನ್ನು ನೋಡಲು ಬಯಸುವಿರಾ?')});
 }
 const locked=f.kind==='locked_main'||f.kind==='locked_dessert';
 if(locked&&priorPlans&&priorPlans.length>1&&f.planIndex===undefined)return done({text:copy('Which previous meal plan should I refine? There was more than one bundle; I cannot assume which other courses to keep. Ask me to plan again to select a current bundle.','कौन सी पिछली भोजन योजना बदलूँ? एक से ज़्यादा योजनाएँ थीं। नई योजना दिखाने को कहें।','ಹಿಂದಿನ ಯಾವ ಊಟದ ಯೋಜನೆ ಬದಲಿಸಲಿ? ಒಂದಕ್ಕಿಂತ ಹೆಚ್ಚು ಯೋಜನೆಗಳಿದ್ದವು. ಹೊಸ ಯೋಜನೆ ಕೇಳಿ.')});
 const prior=locked?priorPlans?.[f.planIndex??0]:undefined;
 if(locked&&f.planIndex!==undefined&&!prior)return done({text:copy('That meal plan number is not available. Request a fresh meal plan.','वह योजना उपलब्ध नहीं है। नई योजना मांगें।','ಆ ಯೋಜನೆ ಲಭ್ಯವಿಲ್ಲ. ಹೊಸ ಯೋಜನೆ ಕೇಳಿ.')});
 const course=f.kind==='locked_main'?'main':'dessert';
 const old=prior?.items.find(i=>i.course===course);
 // A pinned revision searches the full eligible catalogue, rather than
 // filtering the three global winners after optimization.
 let revision:MealRevision|undefined;
 if(locked&&prior&&old&&prior.items.length>1){
  revision={course,previous_dish_id:old.dish_id,pinned:Object.fromEntries(prior.items.filter(i=>i.course!==course).map(i=>[i.course,i.dish_id])),...(course==='dessert'?{cheaper_than:old.price}:{cooler_than:old.spice_level as MealRevision['cooler_than']})};
 }
 // Relative heat is a ceiling, not an exact level: a medium OR mild
 // replacement of a hot dish is eligible. Preserve all pinned quantities.
 const query=revision&&course==='main'?{...f.request,spice_level:undefined}:f.request;
 const outcome=await runMealPlan(query,(name,args)=>call(name,{...args,...(revision?{revision}:{})}),lang);
 if(locked){
  if(!prior)return done({...outcome,text:copy('There was no previously verified complete bundle to preserve. I checked the revised request without relaxing your restrictions.','पहले कोई सत्यापित पूरा संयोजन नहीं था। नई मांग को आपकी सीमाओं के भीतर जांचा।','ಹಿಂದೆ ಪರಿಶೀಲಿಸಿದ ಪೂರ್ಣ ಸಂಯೋಜನೆ ಇರಲಿಲ್ಲ. ಹೊಸ ಕೋರಿಕೆಯನ್ನು ಮಿತಿಯೊಳಗೆ ಪರಿಶೀಲಿಸಿದೆ.')+'\n\n'+outcome.text});
  const plans=outcome.plans?.filter(p=>lockedMatch(prior,p,f.kind==='locked_main'?'main':'dessert'));
  if(!plans?.length)return done({text:copy('None of the returned verified bundles makes that exact change while keeping the other courses. The other courses and your limits were retained in the search. Your cart is unchanged.','सत्यापित विकल्पों में बाकी कोर्स समान रखकर यह बदलाव नहीं मिला। यह पूरी संभावित सूची नहीं है। कार्ट नहीं बदला।','ಇತರ ಕೋರ್ಸ್‌ಗಳನ್ನು ಹಾಗೆಯೇ ಇಟ್ಟು ಈ ಬದಲಾವಣೆಯ ಪರಿಶೀಲಿತ ಆಯ್ಕೆ ಸಿಗಲಿಲ್ಲ. ಇದು ಸಂಪೂರ್ಣ ಪಟ್ಟಿ ಅಲ್ಲ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.')});
  return done({...outcome,plans,text:copy('These refreshed bundles change only the requested course and retain the other dishes and quantities. Nothing was added.','इन ताज़ा योजनाओं में केवल मांगा गया कोर्स बदला है। बाकी व्यंजन और मात्रा समान हैं। कुछ नहीं जोड़ा।','ಈ ಹೊಸ ಯೋಜನೆಗಳಲ್ಲಿ ಕೋರಿದ ಕೋರ್ಸ್ ಮಾತ್ರ ಬದಲಾಗಿದೆ. ಇತರ ತಿನಿಸುಗಳು ಮತ್ತು ಪ್ರಮಾಣ ಒಂದೇ. ಏನೂ ಸೇರಿಸಿಲ್ಲ.')+'\n\n'+plans.map(p=>quote(p,lang)).join('\n\n')});
 }
 if(f.kind==='filling')return done({...outcome,text:copy('The menu does not verify portion size or how filling a dish is. I checked the requested quantities with the same restrictions.','कैटलॉग मात्रा या पेट भरने की पुष्टि नहीं करता। समान सीमाओं में मांगी गई मात्रा जांची।','ಕ್ಯಾಟಲಾಗ್ ಭಾಗದ ಗಾತ್ರ ಅಥವಾ ಹೊಟ್ಟೆ ತುಂಬುವುದನ್ನು ದೃಢಪಡಿಸುವುದಿಲ್ಲ. ಅದೇ ಮಿತಿಯಲ್ಲಿ ಕೋರಿದ ಪ್ರಮಾಣವನ್ನು ಪರಿಶೀಲಿಸಿದೆ.')+'\n\n'+outcome.text});
 if(f.kind==='recommend'&&outcome.plans?.length){
  // Value is grounded in complete delivered cost, not guessed nutrition or
  // a single dish. Only compare the bundles returned by this fresh quote.
  const fastest=f.goal==='eta';
  const best=[...outcome.plans].sort((a,b)=>fastest?(a.eta_minutes-b.eta_minutes||a.total-b.total):(a.total-b.total||a.eta_minutes-b.eta_minutes))[0];
  return done({...outcome,plans:[best],text:(fastest?copy('For your complete requested meal, I recommend the fastest estimated delivery among the verified bundles. Nothing was added.','पूरे भोजन के लिए सबसे तेज अनुमानित डिलीवरी वाला सत्यापित संयोजन सुझाता हूँ। कुछ नहीं जोड़ा।','ಪೂರ್ಣ ಊಟಕ್ಕೆ ಪರಿಶೀಲಿತ ಆಯ್ಕೆಗಳಲ್ಲಿ ಅತಿ ವೇಗದ ವಿತರಣೆಯ ಯೋಜನೆ ಸಲಹೆ. ಏನೂ ಸೇರಿಸಿಲ್ಲ.'):copy('For your complete requested meal, I recommend the lowest delivered total among the verified bundles (ETA breaks price ties). Nothing was added.','पूरे मांगे गए भोजन के लिए सत्यापित संयोजनों में सबसे कम डिलीवरी सहित कीमत की सलाह है। कुछ नहीं जोड़ा।','ಕೋರಿದ ಪೂರ್ಣ ಊಟಕ್ಕೆ ಪರಿಶೀಲಿತ ಆಯ್ಕೆಗಳಲ್ಲಿ ಅತಿ ಕಡಿಮೆ ವಿತರಣೆ ಸೇರಿಸಿದ ಬೆಲೆಯ ಯೋಜನೆ ಸಲಹೆ. ಏನೂ ಸೇರಿಸಿಲ್ಲ.'))+'\n\n'+quote(best,lang)});
 }
 if(['quote','explain','compare'].includes(f.kind)&&outcome.plans?.length){
  const plans=f.kind==='compare'?outcome.plans.slice(0,2):outcome.plans;
  return done({...outcome,plans,text:copy('Refreshed meal quotes (not cart totals). The optimizer compares complete single-restaurant bundles; delivery is charged once and the ETA is the longest course estimate.','ताज़ा भोजन कीमतें (कार्ट का कुल नहीं)। एक रेस्तरां के पूरे संयोजन की तुलना, एक डिलीवरी शुल्क और सबसे लंबा अनुमानित समय।','ಹೊಸ ಊಟದ ಬೆಲೆಗಳು (ಕಾರ್ಟ್ ಒಟ್ಟು ಅಲ್ಲ). ಒಂದೇ ರೆಸ್ಟೋರೆಂಟ್‌ನ ಪೂರ್ಣ ಸಂಯೋಜನೆ, ಒಂದು ವಿತರಣಾ ಶುಲ್ಕ ಮತ್ತು ಅತಿ ದೀರ್ಘ ಅಂದಾಜು.')+'\n\n'+plans.map(p=>quote(p,lang)).join('\n\n')+'\n\n'+outcome.text});
 }
 return done(outcome);
}

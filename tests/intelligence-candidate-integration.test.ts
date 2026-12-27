import test from 'node:test';
import assert from 'node:assert/strict';
import {liveConstraints,mergeConstraints,refinementArgs,activeOptions,setOptions} from '../apps/backend/src/intelligence';
import {applyLimitPatch,applyCandidateRefinement,candidateContextAllowed} from '../apps/backend/src/intelligence-candidate';
import type {GenieSuggestion} from '../packages/guide/assistant';

const suggestions:GenieSuggestion[]=[
 {dish_id:'phase2-synthetic-a',name:'Synthetic option A',restaurant_name:'Synthetic restaurant',price:280,total_price:320,eta_minutes:30,diet:'veg',jain_friendly:false,spice_level:'hot',allergens:[],allergen_data_complete:true},
 {dish_id:'phase2-synthetic-b',name:'Synthetic option B',restaurant_name:'Synthetic restaurant',price:320,total_price:360,eta_minutes:32,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true},
];
test('candidate patch flows through existing typed durable memory and verified search compiler without loosening account cap',()=>{
 let m=liveConstraints(null,[],'Find vegetarian food under ₹475 within 45 minutes without dairy and peanuts').memory;
 m.preferences={query:'dosa',quantity:2,cheaperThan:350,fasterThan:40};
 assert(applyLimitPatch(m,{budget:600,eta:35}));
 m=liveConstraints(JSON.parse(JSON.stringify(m)),[],'').memory;
 const hard=mergeConstraints(m.task,m.sticky),args=refinementArgs(m,hard,500);
 assert.equal(args.max_price,500);
 assert.equal(args.max_eta_minutes,35);
 assert.equal(args.diet,'veg');
 assert.deepEqual(new Set(args.exclude_allergens as string[]),new Set(['milk','peanuts']));
 assert.equal(args.quantity,2);
 assert.equal(args.query,'dosa');
 assert.equal(m.originalBudget,475);
});
test('relative comparison is compiled with strict cheaper/faster limits and unchanged allergies and diet',()=>{
 const m=liveConstraints(null,[],'Find vegetarian food under ₹600 within 60 minutes without peanuts').memory;
 assert.equal(applyCandidateRefinement(m,new Set(['cheaper','faster','lessHeat']),suggestions).kind,'applied');
 const args=refinementArgs(m,mergeConstraints(m.task,m.sticky),600);
 assert.equal(args.max_price,319.99);assert.equal(args.max_eta_minutes,29);assert.equal(args.spice_level,'mild');
 assert.equal(args.diet,'veg');assert.deepEqual(args.exclude_allergens,['peanuts']);
});
test('expired and other-profile options cannot establish the candidate context',()=>{
 const m=liveConstraints(null,[],'Find vegetarian food').memory;
 setOptions(m,suggestions,'profile-A');
 const allowed=(profile:string,now:number)=>candidateContextAllowed({searching:true,hasBoundOptions:Boolean(activeOptions(m,now,profile)?.length),pendingCheckout:false,browsingOtherCity:false,pendingDecision:false,pendingMeal:false,pendingAddress:false});
 assert.equal(allowed('profile-A',Date.now()),true);
 assert.equal(allowed('profile-B',Date.now()),false);
 assert.equal(allowed('profile-A',Date.now()+60*60_000),false);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {liveConstraints,applyDecision,refinementArgs} from '../apps/backend/src/intelligence';
import {verifiedRecall,publicSearchPreferences} from '../apps/backend/src/memory-recall';
import {adaptiveRecovery,recoveryConsent} from '../apps/backend/src/adaptive-recovery';
import {inferredCrispness,rankGoal,selectionReason} from '../apps/backend/src/conversation-goal';

test('recall distinguishes original, revised and saved budget; never attributes internal novelty IDs or default quantities to the user',()=>{
 const {memory}=liveConstraints(undefined,[],'Find vegetarian food under ₹250 without peanuts within 30 minutes');
 memory.originalBudget=250;memory.task.max_price=400;
 memory.preferences={spice_level:'hot',novelty_excluded:['PRIVATE-DISH-ID'],quantity:1};
 const hard={...memory.task,...memory.sticky,max_price:400};
 const profile={budget:1000,diet:'nonveg',allergens:[]};
 const answer=verifiedRecall(memory,hard,profile,'en');
 for(const expected of ['Original chat budget: ₹250','Current effective budget: ₹400','saved account limit ₹1000','30 minutes','hot','peanuts','none recorded','previously delivered'])assert.ok(answer.includes(expected),answer);
 assert.doesNotMatch(answer,/PRIVATE-DISH-ID|quantity|allergen.free|IDs you provided/i);
 assert.equal(verifiedRecall(memory,hard,profile,'en',true),'Original chat budget: ₹250.');
 assert.equal(publicSearchPreferences(memory.preferences).historyBasedExclusion,true);
 assert.doesNotMatch(JSON.stringify(publicSearchPreferences(memory.preferences)),/PRIVATE-DISH-ID/);
 for(const lang of ['hi','kn','hinglish'] as const)assert.doesNotMatch(verifiedRecall(memory,hard,profile,lang),/PRIVATE-DISH-ID/);
});

test('named search scope recovery preserves budget, time, diet and allergens until explicit consent',async()=>{
 const {memory,hard}=liveConstraints(undefined,[],'Find vegetarian food under ₹250 without peanuts within 30 minutes');
 memory.preferences={query:'biryani',dish_name_only:true,spice_level:'hot'};
 const original=JSON.stringify(memory.preferences),calls:Record<string,unknown>[]=[];
 const result=await adaptiveRecovery(memory,hard,1000,'profile',async(args)=>{
  calls.push(args);
  return {total_matches:1,results:[{dish:{name:'Dosa',total_price:220,eta_minutes:25,spice_level:'hot'}}]};
 });
 assert.equal(result.proposal?.kind,'change_scope');
 assert.equal(calls[0].query,undefined);assert.equal(calls[0].dish_name_only,undefined);
 assert.equal(calls[0].max_price,250);assert.equal(calls[0].max_eta_minutes,30);
 assert.deepEqual(calls[0].exclude_allergens,['peanuts']);assert.equal(calls[0].diet,'veg');
 assert.equal(JSON.stringify(memory.preferences),original);
 assert.match(recoveryConsent(memory.decision!,'en'),/search, not to order/i);
 const next=applyDecision(memory,memory.decision!);
 assert.equal(refinementArgs(memory,next,1000).query,undefined);
 assert.equal(next.max_price,250);assert.equal(next.max_eta_minutes,30);
 assert.deepEqual(next.exclude_allergens,['peanuts']);
});
test('texture inference is narrow, never guaranteed; price/rating ties explain actual ETA difference',()=>{
 const a={dish_id:'a',name:'Chettinad Chicken',rating:3.5,total_price:248,eta_minutes:27};
 const b={dish_id:'b',name:'Schezwan Fried Rice',rating:3.5,total_price:248,eta_minutes:28};
 const c={dish_id:'c',name:'Mysore Masala Dosa (Regular)',rating:3.5,total_price:248,eta_minutes:29};
 assert.equal(inferredCrispness(a.name),false);assert.equal(inferredCrispness(b.name),false);assert.equal(inferredCrispness(c.name),true);
 assert.deepEqual(rankGoal([a,b,c],'texture',new Set()).map(d=>d.dish_id),['c','a','b']);
 assert.match(selectionReason([a,b],'value'),/1 minute faster/);
 assert.match(selectionReason([a,{...b,eta_minutes:27}],'pick'),/tie/);
});

test('city change requires a new address submission and resets default coordinates',{skip:!process.env.DATABASE_URL||process.env.NODE_ENV!=='test'},async()=>{
 const {db}=await import('../apps/backend/src/db');
 const {updateProfile}=await import('../apps/backend/src/auth');
 const {randomUUID}=await import('node:crypto');
 const u=await db.user.create({data:{email:randomUUID()+'@example.test',diet:'veg',allergens:[],city:'Bengaluru',address:'Old address',latitude:12.97,longitude:77.59,budgetPaise:50000}});
 try{
  await assert.rejects(updateProfile(u.id,{city:'Pune'}),(e:any)=>e.code==='ADDRESS_CITY_CONFIRMATION_REQUIRED');
  await assert.rejects(updateProfile(u.id,{city:'Pune',address:'  '}),(e:any)=>e.code==='ADDRESS_CITY_CONFIRMATION_REQUIRED');
  await assert.rejects(updateProfile(u.id,{city:'Pune',address:'Old address'}),(e:any)=>e.code==='ADDRESS_CITY_CONFIRMATION_REQUIRED');
  assert.equal((await db.user.findUniqueOrThrow({where:{id:u.id}})).city,'Bengaluru');
  const updated=await updateProfile(u.id,{city:'Pune',address:'New Pune address'});
  assert.equal(updated.city,'Pune');assert.equal(updated.address,'New Pune address');assert.notEqual(updated.latitude,u.latitude);
 }finally{await db.user.delete({where:{id:u.id}})}
});

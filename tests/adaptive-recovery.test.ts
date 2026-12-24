import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adaptiveRecovery,recoveryConsent} from '../apps/backend/src/adaptive-recovery';
import {rememberConstraints,applyDecision,pendingDecision,refinementArgs} from '../apps/backend/src/intelligence';
import {safeNarrative} from '../apps/backend/src/llm-orchestrator';
const item=(eta:number,spice='hot',price=250)=>({dish:{name:'Vegetarian rice',total_price:price,eta_minutes:eta,spice_level:spice}});
const setup=()=>rememberConstraints(undefined,[],'Find spicy vegetarian food under ₹300 within 30 minutes without peanuts');
test('initial empty search probes ETA without silently updating requirements',async()=>{
 const r=setup(),calls:any[]=[];
 const facts=await adaptiveRecovery(r.memory,r.hard,300,'user-profile',async(args,eta)=>{calls.push({args,eta});return {results:[item(40)],total_matches:1}});
 assert.equal(facts.proposal?.kind,'extend_eta');assert.equal(facts.proposal?.eta,45);assert.equal(calls.length,1);
 assert.deepEqual(calls[0].args.exclude_allergens,['peanuts']);assert.equal(calls[0].args.diet,'veg');assert.equal(calls[0].args.max_price,300);
 assert.equal(r.hard.max_eta_minutes,30);assert.equal(r.memory.preferences.spice_level,'hot');
 const d=pendingDecision(r.memory,'user-profile')!;assert.match(recoveryConsent(d,'en'),/45 minutes.*search, not to order/);
 assert.equal(pendingDecision(r.memory,'another-profile'),undefined);assert.equal(pendingDecision(r.memory,'user-profile',Date.now()+6*60000),undefined);
 const hard=applyDecision(r.memory,d);assert.equal(hard.max_eta_minutes,45);assert.equal(hard.max_price,300);assert.deepEqual(hard.exclude_allergens,['peanuts']);
});
test('spice alternative requires consent; never relaxes diet, allergens, budget or ETA',async()=>{
 const r=setup();let n=0;
 const facts=await adaptiveRecovery(r.memory,r.hard,300,'profile',async(args)=>{n++;assert.equal(args.max_price,300);assert.equal(args.diet,'veg');assert.deepEqual(args.exclude_allergens,['peanuts']);return {results:n===2?[item(20,'mild')]:[]}});
 assert.equal(facts.proposal?.kind,'change_spice');assert.equal(r.memory.preferences.spice_level,'hot');
 const d=pendingDecision(r.memory,'profile')!;assert.equal(d.spice,'mild');const hard=applyDecision(r.memory,d);
 assert.equal(r.memory.preferences.spice_level,'mild');assert.equal(hard.max_eta_minutes,30);
});
test('bounded probes do not treat provider errors or over-budget candidates as valid',async()=>{
 const r=setup();let n=0;
 const f=await adaptiveRecovery(r.memory,r.hard,300,'profile',async(args)=>{n++;assert(Number(args.max_price)<=300);if(n===1)throw Error('network');return {results:[item(20,'mild',999)]}});
 assert(n<=4);assert.equal(f.proposal,undefined);assert.equal(f.attempts[0].matches,null);assert.equal(r.memory.decision,null);assert.equal(refinementArgs(r.memory,r.hard,300).max_eta_minutes,30);
});
test('narrator permits structural numbering while retaining numeric claim validation',()=>{
 assert(safeNarrative('1. Choose a meal.\n2. Review your cart.',{summary:'Choose a meal and review your cart.'},'en'));
 assert(!safeNarrative('1. This costs ₹999.',{summary:'A meal costs ₹300.'},'en'));
});

test('price refinement probes a longer ETA before dropping the cheaper objective',async()=>{
 const {memory}=setup();
 memory.preferences.spice_level='mild';
 memory.preferences.cheaperThan=292;
 const hard={...memory.task};
 const calls:any[]=[];
 const result=await adaptiveRecovery(memory,hard,300,'profile',async(args,eta)=>{
  calls.push({args,eta});
  return {results:[item(41,'mild',144)]};
 });
 assert.deepEqual(calls.map(x=>[x.args.max_price,x.eta]),[[291.99,45]]);
 assert.equal(result.proposal?.kind,'extend_eta');
 assert.equal(memory.task.max_eta_minutes,30);
 const accepted=applyDecision(memory,pendingDecision(memory,'profile')!);
 assert.equal(accepted.max_eta_minutes,45);
 assert.equal(refinementArgs(memory,accepted,300).max_price,291.99);
 assert.equal(accepted.diet,'veg');
 assert.deepEqual(accepted.exclude_allergens,['peanuts']);
});

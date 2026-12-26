import {test} from 'node:test';
import assert from 'node:assert/strict';
import {semanticRefinement,applySemanticRefinement} from '../apps/backend/src/semantic-refinement';
import {liveConstraints,refinementArgs} from '../apps/backend/src/intelligence';
import {resolveIntent} from '../apps/backend/src/intent-resolver';
import {applySearchPlan} from '../apps/backend/src/live-dialogue';
import {extractConstraints} from '../apps/backend/src/policy';
import {deliveryEdit,applyDeliveryEdit} from '../apps/backend/src/constraint-refinement';
import {unsupportedExclusion} from '../apps/backend/src/genie-assistance';
import type {GenieSuggestion} from '../packages/guide/assistant';
const dish=(id:string,price:number,eta:number,spice='hot'):GenieSuggestion=>({dish_id:id,name:id,restaurant_name:'Kitchen',price:price-20,total_price:price,eta_minutes:eta,spice_level:spice,diet:'veg',jain_friendly:false,allergens:[],allergen_data_complete:true});
const previous=[dish('a',280,27),dish('b',260,25)];
const state=()=>{const s=liveConstraints(null,[],'Find Jain food within ₹300 and 30 minutes, excluding dairy, wheat/gluten and peanuts.');s.memory.preferences.spice_level='hot';return s};
test('composes independent comparative goals across paraphrases',()=>{
 for(const phrase of ['Could you find something less spicy and cheaper and quicker?','Show me something lighter on the spice, easier on my wallet and arrives sooner.','Can you find a cheaper alternative?']){
  const parsed=semanticRefinement(phrase);assert(parsed,phrase);
  if(!phrase.includes('alternative'))assert.deepEqual([...parsed].sort(),['cheaper','faster','lessHeat']);
  else assert.deepEqual([...parsed],['cheaper']);
 }
 assert.deepEqual([...semanticRefinement('Something less spicy, but equally filling.')!],['lessHeat','filling']);
 assert.deepEqual([...semanticRefinement('Find something less spicy and still want a substantial meal.')!],['lessHeat','filling']);
});
test('comparison never consumes unknown qualifiers, contradictory heat, mutation or safety clauses',()=>{
 for(const phrase of ['cheaper and add it','cheaper and no peanuts','cheaper and crispy','cheaper and less spicy and more spicy','order a cheaper dish','not cheaper','cheaper or quicker','make it cheaper and cancel my order','cheaper and under ₹200'])assert.equal(semanticRefinement(phrase),undefined,phrase);
});
test('compound refinement retains budget, ETA, diet, allergens and uses strict comparison bounds',()=>{
 const s=state();const r=applySemanticRefinement(s.memory,semanticRefinement('cheaper and less spicy and faster')!,previous);
 assert.equal(r.kind,'applied');
 const args=refinementArgs(s.memory,s.hard,500);
 assert.equal(args.max_price,259.99);assert.equal(args.max_eta_minutes,24);assert.equal(args.spice_level,'medium');assert.equal(args.diet,'jain');
 assert.deepEqual(new Set(args.exclude_allergens as string[]),new Set(['milk','gluten','peanuts']));
 assert.equal(s.memory.task.max_price,300);assert.equal(s.memory.task.max_eta_minutes,30);
});
test('missing baseline or impossible bound is atomic; never silently drops other objectives',()=>{
 const s=state();const before=structuredClone(s.memory.preferences);
 assert.deepEqual(applySemanticRefinement(s.memory,semanticRefinement('less spicy and cheaper')!,undefined),{kind:'missing',field:'price'});
 assert.deepEqual(s.memory.preferences,before);
 assert.deepEqual(applySemanticRefinement(s.memory,semanticRefinement('cheaper and faster')!,[dish('a',100,1)]),{kind:'impossible',field:'eta'});
 assert.deepEqual(s.memory.preferences,before);
 s.memory.preferences.spice_level='mild';
 assert.deepEqual(applySemanticRefinement(s.memory,semanticRefinement('less spicy')!,previous),{kind:'impossible',field:'spice'});
});
test('combined currency/deadline and exclusion lists survive independent extraction',()=>{
 const c=extractConstraints(['Look for Jain food within ₹150 and 10 minutes, excluding dairy, wheat/gluten and peanuts.']);
 assert.equal(c.max_price,150);assert.equal(c.max_eta_minutes,10);assert.equal(c.diet,'jain');
 assert.deepEqual(new Set(c.exclude_allergens),new Set(['milk','gluten','peanuts']));
 assert.deepEqual(extractConstraints(['They only eat vegetarian food and skip anything with peanuts.']).exclude_allergens,['peanuts']);
 assert.equal(unsupportedExclusion('Find food without dairy/gluten/peanuts'),false);
 assert.equal(unsupportedExclusion('Find food with no peanuts, no dairy'),false);
 assert.equal(unsupportedExclusion('Find food with no peanuts, no ajwain'),true);
 for(const phrase of ['Find food without dairy/gluten/ajwain','Find food excluding peanuts, onions','Find food without coconut','Skip anything with ajwain'])assert.equal(unsupportedExclusion(phrase),true,phrase);
});
test('an explicit search-again ETA edit updates only time, retaining dietary and allergy memory',()=>{
 const s=state();const eta=deliveryEdit('Search again with a 45-minute delivery limit');assert.equal(eta,45);
 applyDeliveryEdit(s.memory,eta!);
 assert.equal(s.memory.task.max_eta_minutes,45);assert.equal(s.memory.task.max_price,300);
 assert.equal(s.memory.task.diet,'jain');assert.deepEqual(new Set(s.memory.task.exclude_allergens),new Set(['milk','gluten','peanuts']));
 assert.equal(deliveryEdit('Search again with a 45-minute delivery limit and add it'),undefined);
});
test('model projection retains both explicit spice and cheaper flags while discarding mutation',()=>{
 const plan=resolveIntent({action:'replace',spice:'hot',refs:['invented']},{explicitSearchEdit:false,namedDishRequest:false,categorySearch:false,emptyCart:true,searching:true,explicitSpice:'mild',cheaper:true});
 assert.deepEqual(plan,{action:'search',spice:'mild',cheaper:true});
 const s=state();applySearchPlan(s.memory,{action:'search',spice:'mild',cheaper:true},'Find a cheaper and mild option',previous);
 assert.equal(s.memory.preferences.spice_level,'mild');assert.equal(s.memory.preferences.cheaperThan,260);
});
const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('live-mode compound follow-up uses verified read-only search with no provider or order',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const res=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:900})});
 assert(res.ok);const {token}=await res.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let conversation_id:string|undefined;
 async function turn(message:string){
  const r=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await r.text();
  assert(r.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);
  assert(!events.some(e=>e.event==='provider_attempt'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(!tools.some(t=>['add_to_cart','replace_cart_item','place_order','remove_from_cart'].includes(t.name)),raw);
  return {raw,tools,suggestions:events.find(e=>e.event==='suggestions')?.data as GenieSuggestion[]|undefined};
 }
 const start=await turn('Give me three cheapest vegetarian choices below ₹900.');
 assert(start.suggestions?.length,start.raw);
 const refined=await turn('Could you find something more affordable and quicker?');
 const query=refined.tools.find(t=>t.name==='search_restaurants')?.args;assert(query,refined.raw);
 assert(query.max_price<Math.min(...start.suggestions!.map(d=>d.total_price)),refined.raw);
 assert(query.max_eta_minutes<Math.min(...start.suggestions!.map(d=>d.eta_minutes)),refined.raw);
 const cart=await fetch(new URL('/api/cart',base),{headers});assert(cart.ok);assert.equal((await cart.json()).items.length,0);
});

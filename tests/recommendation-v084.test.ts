import {test} from 'node:test';
import assert from 'node:assert/strict';
import {conversationGoal,applyConversationGoal,rankGoal,similarFaster,selectionReason,baseDish} from '../apps/backend/src/conversation-goal';
import {liveConstraints,refinementArgs} from '../apps/backend/src/intelligence';
import {compareDishes} from '../apps/backend/src/dish-comparison';
import type {GenieSuggestion} from '../packages/guide/assistant';
const dish=(dish_id:string,name:string,total_price:number,eta_minutes:number,rating:number,diet='veg',spice_level='medium'):GenieSuggestion=>({dish_id,name,total_price,eta_minutes,rating,diet,spice_level,restaurant_name:'Sample',restaurant_id:'r',price:total_price-20,jain_friendly:false,allergens:[],allergen_data_complete:true});
const vada=dish('a','Vada Pav',112,65,4.9),dabeli=dish('b','Dabeli (Large)',135,45,4.8),roll=dish('c','Chicken Kathi Roll',156,40,4.9,'nonveg');
test('reported value ranking accounts for actual ETA instead of treating a 65 minute delivery as quick',async()=>{
 const rows=[vada,dabeli,roll];
 const ranked=rankGoal(rows,'value',new Set());
 assert.equal(ranked[0].dish_id,'b');
 assert.match(selectionReason(ranked,'value'),/45 minutes/);
 const {memory,hard}=liveConstraints(undefined,[],'Find food under ₹200');
 const out=await compareDishes('compare','value',rows,memory,hard,async(name,args)=>{
  assert.equal(name,'search_restaurants');assert.equal(args.max_price,200);
  return {results:rows.filter(d=>d.dish_id===args.dish_id).map(d=>({dish:d,restaurant_id:'r',name:'Sample'}))};
 },'en');
 assert.equal(out.suggestions?.find(d=>d.recommended_reason)?.dish_id,'b');
 assert.match(out.text,/45 vs 65 minutes|45 vs 40 minutes/);
 assert.doesNotMatch(out.text,/quick ETA|quick delivery|fast delivery/i);
});
test('similar faster uses referenced dish family, same diet and strict ETA; unrelated fast food is not a match',()=>{
 const same=dish('d','Vada Pav (Special)',140,35,4.5),slow=dish('e','Samosa',100,65,4.9),rice=dish('f','Jeera Rice',100,19,4.9),wrongDiet=dish('g','Vada Pav',100,19,4.9,'nonveg');
 assert.deepEqual(similarFaster([vada,roll,dabeli,same,slow,rice,wrongDiet],vada).map(d=>d.dish_id),['d','b']);
 assert.equal(conversationGoal('Is there anything similar but with faster delivery?')?.kind,'similar_faster');
 assert.equal(conversationGoal('Find something similar but faster delivery and add it'),undefined);
 const {memory,hard}=liveConstraints(undefined,[],'Find vegetarian food without peanuts under ₹300 within 30 minutes');
 memory.preferences={query:'vada pav',spice_level:'hot',min_price:100,cheaperThan:250,fasterThan:26};
 applyConversationGoal(memory,{kind:'similar_faster'});
 const args=refinementArgs(memory,hard,1000);
 assert.equal(args.query,undefined);assert.equal(args.max_eta_minutes,25);assert.equal(args.max_price,249.99);
 assert.equal(args.min_price,100);assert.equal(args.spice_level,'hot');assert.deepEqual(args.exclude_allergens,['peanuts']);assert.equal(args.diet,'veg');
});
test('affordable texture prefers cheaper likely-crisp dishes; novelty avoids delivered variants and prioritizes fresh suggestions',()=>{
 const expensive=dish('d','Samosa',350,19,5),cheap=dish('e','Dosa',130,30,3),rice=dish('f','Jeera Rice',100,19,5);
 const goal=conversationGoal('I want something crispy, spicy and affordable.')!;
 assert.equal(goal.affordable,true);
 assert.deepEqual(rankGoal([expensive,cheap,rice],'texture',new Set(),goal.affordable).map(d=>d.dish_id),['e','d','f']);
 assert.equal(rankGoal([expensive,cheap,rice],'affordable',new Set())[0].dish_id,'f');
 assert.deepEqual(rankGoal([vada,dabeli,roll],'novelty',new Set([baseDish(vada.name)]),false,new Set([baseDish(dabeli.name)])).map(d=>d.dish_id),['c','b']);
});
const base=process.env.GENIE_ROUTER_TEST_BASE_URL;
test('live catalogue value, recommendation and faster similar follow-up never mutate cart and never return unrelated dishes',{skip:!base},async()=>{
 const res=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Pune',diet:'veg',allergens:['peanuts'],budget:500})});
 assert(res.ok,await res.clone().text());
 const {token}=await res.json(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 let conversation_id:string|undefined;
 async function turn(message:string){
  const response=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id})});
  const raw=await response.text();assert(response.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(block=>{const e=block.match(/^event: (.+)$/m),d=block.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;
  const calls=events.filter(e=>e.event==='tool_start').map(e=>e.data);
  assert(calls.every(c=>c.name==='search_restaurants'),raw);
  return {raw,calls,options:(events.find(e=>e.event==='suggestions')?.data??[]) as GenieSuggestion[],text:events.filter(e=>e.event==='text').map(e=>e.data.delta).join('')};
 }
 const value=await turn('Find me something worth the money, not just the cheapest.');
 assert(value.options.length>=2,value.raw);assert.equal(value.calls.length,3);
 assert(value.options.every(d=>d.total_price<=500&&!d.allergens.includes('peanut')),value.raw);
 const pick=value.options.find(d=>d.recommended_reason)!;assert(pick,value.raw);
 const answer=await turn('Which one would you personally recommend and why?');
 assert(!answer.options.length,answer.raw);assert.match(answer.text,/I recommend|tie on/);assert.doesNotMatch(answer.text,/quick ETA|quick delivery/i);
 const anchor=value.options.find(d=>answer.text.includes('I recommend **'+d.name+'**'))??pick;
 const suggested=await turn('Is there anything similar but with faster delivery?');
 assert(suggested.calls.every(c=>c.args.max_eta_minutes<anchor.eta_minutes),suggested.raw);
 if(suggested.options.length)assert.equal(similarFaster(suggested.options,anchor).length,suggested.options.length);
 else assert.match(suggested.text,/No similar dish/);
 assert.equal((await fetch(base+'/api/cart',{headers}).then(r=>r.json())).items.length,0);
 assert.equal((await fetch(base+'/api/orders',{headers}).then(r=>r.json())).length,0);
});

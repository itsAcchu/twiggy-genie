import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runDiscovery,useVerifiedDiscoveryReply} from '../apps/backend/src/genie-assistance';
const row={name:'Test restaurant',restaurant_id:'R1',dish:{dish_id:'D1',name:'Rice',diet:'veg',rating:4.5,price:100,total_price:220,eta_minutes:20,spice_level:'mild',allergens:[],allergen_data_complete:true,jain_friendly:false}};
test('compact discovery uses verified receipts only; natural and comparison replies retain narration',async()=>{
 const outcome=await runDiscovery('Find food',async()=>({results:[row],total_matches:1}),'en',{quantity:2});
 assert.equal(outcome.suggestions?.[0].quantity,2);
 assert.match(outcome.text,/2 portions/);
 assert(useVerifiedDiscoveryReply('compact',outcome));
 assert(!useVerifiedDiscoveryReply('natural',outcome));
 assert(!useVerifiedDiscoveryReply('compact',{...outcome,comparedDishes:outcome.suggestions}));
 assert(!useVerifiedDiscoveryReply('compact',{text:'Which dish?'}));
 for(const lang of ['hi','kn','hinglish'] as const){
  const local=await runDiscovery('Find food',async()=>({results:[row],total_matches:1}),lang,{quantity:2});
  assert.match(local.text,/2/);
  assert.equal(local.suggestions?.[0].total_price,220);
 }
});
test('positive MCP count with no usable rows is inconclusive, not permission to relax constraints',async()=>{
 const outcome=await runDiscovery('Find food',async()=>({results:[row],total_matches:1}),'en',{dish_diet:'nonveg'});
 assert.equal(outcome.noMatches,undefined);
 assert.equal(outcome.replyFacts?.inconclusiveSearch,true);
 assert.match(outcome.text,/filters and cart are unchanged/);
 assert(!outcome.suggestions?.length);
});
const liveBase=process.env.GENIE_COMPACT_TEST_BASE_URL;
test('compact live mode returns grounded cards with zero inference calls',{skip:!liveBase},async()=>{
 const r=await fetch(liveBase+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Pune',diet:'veg',allergens:['peanuts'],budget:500})});
 assert(r.ok);const {token}=await r.json();
 const chat=await fetch(liveBase+'/api/chat',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({message:'Find vegetarian food under ₹500 within 40 minutes.',response_language:'en'})});
 assert(chat.ok);const raw=await chat.text();
 const events=raw.split('\n\n').flatMap(block=>{const e=block.match(/^event: (.+)$/m),d=block.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
 const cards=events.find(e=>e.event==='suggestions')?.data;
 assert(cards?.length,raw);
 assert(cards.every((d:any)=>d.total_price<=500&&d.eta_minutes<=40&&!d.allergens.some((a:string)=>/^peanuts?$/i.test(a))),raw);
 assert.equal(events.find(e=>e.event==='reply_mode')?.data.mode,'verified_template',raw);
 assert(!events.some(e=>e.event==='provider_attempt'),raw);
 assert.equal(events.find(e=>e.event==='usage')?.data.totalTokens,0,raw);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {conversationConstraints,discoveryArgs,isDiscovery,guideReply,runDiscovery} from '../apps/backend/src/genie-assistance';
import {closureText} from '../apps/backend/src/availability';
import {search} from '../apps/backend/src/commerce';

test('common casual cravings are deterministic read-only discovery, named order requests remain transactional',()=>{
 for(const q of ['I want spicy food','I am hungry','I feel like eating chicken','Get me something cheap','Suggest something for dinner','Vegetarian food under ₹300, no peanuts'])assert(isDiscovery(q),q);
 assert.deepEqual(discoveryArgs('I want spicy food'),{spice_level:'hot',limit:12});
 assert.deepEqual(discoveryArgs('I feel like eating chicken'),{query:'chicken',limit:12});
 assert.deepEqual(discoveryArgs('Get me something cheap'),{sort_by:'price',limit:12});
 assert.deepEqual(discoveryArgs('Vegetarian food under ₹300, no peanuts'),{diet:'veg',max_price:300,exclude_allergens:['peanuts'],limit:12});
 assert.equal(isDiscovery('I want prawn curry'),false);
 assert.equal(isDiscovery('order something spicy under 300'),false);
 assert(guideReply('Hi, how are you?','en'));
});
test('fresh discovery replaces meal-specific budget/diet/time but retains allergy and personal diet restrictions; edits retain latest limits',()=>{
 const first='Suggest vegetarian food under ₹300 in 25 minutes without peanuts';
 const second='Now show non-veg dishes under ₹500';
 assert.deepEqual(conversationConstraints([first],second),{max_price:500,exclude_allergens:['peanuts']});
 assert.deepEqual(conversationConstraints([first,second],'Add the first one'),{max_price:500,exclude_allergens:['peanuts']});
 assert.deepEqual(conversationConstraints([first,second,'Add the first one'],'make it two'),{max_price:500,exclude_allergens:['peanuts']});
 assert.equal(conversationConstraints(['I am vegetarian',first],second).diet,'veg');
 assert.equal(conversationConstraints(['I am Jain',first],second).diet,'jain');
 assert.equal(conversationConstraints([first],'show my cart').max_price,300);
});
test('verified city closure is explained in all languages and never emits orderable cards',async()=>{
 const data={results:[],total_matches:0,availability:{reason:'city_closed',next_opening_ist:'10:00'}};
 for(const lang of ['en','hi','kn','hinglish'] as const){
  const r=await runDiscovery('Which hotel is near me?',async()=>data,lang);
  assert.match(r.text,/10:00 IST/);assert.deepEqual(r.actions,['home']);assert(!r.suggestions);assert(!r.preview);
 }
 assert.equal(closureText({availability:{reason:'unverified',next_opening_ist:'10:00'}},'en'),null);
});

const base=process.env.TEST_BASE_URL;
test('official Bengaluru catalogue reports real closing hours and still returns no orderable dishes', {skip:!base},async()=>{
 const oldEnv=process.env.NODE_ENV,oldTime=process.env.TWIGGY_TEST_CATALOG_TIME;
 process.env.NODE_ENV='test';process.env.TWIGGY_TEST_CATALOG_TIME='2026-12-21T18:30:00Z';
 try{
  const result=await search({city:'Bengaluru',diet:'nonveg',allergens:[],budgetPaise:50000,latitude:12.97,longitude:77.59},{limit:12});
  assert.deepEqual(result.results,[]);assert.deepEqual(result.availability,{reason:'city_closed',next_opening_ist:'10:00'});
 }finally{if(oldEnv===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=oldEnv;if(oldTime===undefined)delete process.env.TWIGGY_TEST_CATALOG_TIME;else process.env.TWIGGY_TEST_CATALOG_TIME=oldTime}
});
test('live MCP chat switches meal requests, preserves allergies, handles spicy craving and never orders on browse', {skip:!base},async()=>{
 const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'nonveg',allergens:['milk'],city:'Bengaluru',budget:500})});
 assert(r.ok);const {token}=await r.json();const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let conversation_id:string|undefined;
 const turn=async(message:string)=>{
  const response=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id})});assert(response.ok);
  const raw=await response.text();const events=raw.split('\n\n').flatMap(x=>{const e=x.split('\n').find(l=>l.startsWith('event: ')),d=x.split('\n').find(l=>l.startsWith('data: '));return e&&d?[{event:e.slice(7),data:JSON.parse(d.slice(6))}]:[]});
  assert(!events.some(e=>e.event==='error'),raw);
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;
  return {events,raw,suggestions:events.find(e=>e.event==='suggestions')?.data,search:events.find(e=>e.event==='tool_start'&&e.data.name==='search_restaurants')?.data.args};
 };
 const veg=await turn('Suggest vegetarian food under ₹300 without peanuts');assert(veg.suggestions?.length);assert(veg.suggestions.every((d:any)=>d.diet==='veg'&&d.total_price<=300));
 const nonveg=await turn('Now show non-veg dishes under ₹500');assert(nonveg.suggestions?.length,nonveg.raw);assert.equal(nonveg.search.max_price,500);assert.equal(nonveg.search.diet,undefined);assert(nonveg.search.exclude_allergens.includes('peanuts'));
 assert(nonveg.suggestions.every((d:any)=>d.diet==='nonveg'&&d.total_price<=500&&!d.allergens.includes('milk')&&!d.allergens.includes('peanuts')));
 const spicy=await turn('I want spicy food');assert(spicy.suggestions?.length,spicy.raw);assert.equal(spicy.search.spice_level,'hot');
 assert(spicy.suggestions.every((d:any)=>['hot','extra_hot'].includes(d.spice_level)));
 const cheap=await turn('Get me something cheap');assert(cheap.suggestions?.length);assert.equal(cheap.search.sort_by,'price');assert(cheap.suggestions.every((d:any,i:number)=>!i||d.total_price>=cheap.suggestions[i-1].total_price));
 for(const x of [veg,nonveg,spicy,cheap]){assert(!x.events.some(e=>e.event==='preview'||e.event==='tool_start'&&e.data.name!=='search_restaurants'))}
 const cart=await fetch(base+'/api/cart',{headers}).then(r=>r.json());assert.equal(cart.items.length,0);
 const orders=await fetch(base+'/api/orders',{headers}).then(r=>r.json());assert.equal(orders.length,0);
 const usual=await turn('What is my usual order?');assert.match(usual.raw,/delivered-order history/);assert(!usual.suggestions);
});

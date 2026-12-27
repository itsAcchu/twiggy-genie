import assert from 'node:assert/strict';
import test from 'node:test';
import {rememberedSelection} from '../apps/backend/src/remembered-selection';
import {liveConstraints,setOptions} from '../apps/backend/src/intelligence';
import {menuBrowseCount,reviewOptions,pendingReview,resolveReview} from '../apps/backend/src/dialogue-router';
import {addChoice,runDiscovery} from '../apps/backend/src/genie-assistance';
import {contextual,surpriseDiscovery} from '../apps/backend/src/contextual';
import {safeNarrative} from '../apps/backend/src/llm-orchestrator';
import type {GenieSuggestion} from '../packages/guide/assistant';
import type {User} from '@prisma/client';

const profile='friend-profile';
const dish=(id:string,name:string,restaurant_id='r1',restaurant_name='Royal Darbar 61'):GenieSuggestion=>({dish_id:id,name,restaurant_id,restaurant_name,price:114,total_price:134,eta_minutes:25,diet:'veg',jain_friendly:false,spice_level:'mild',allergens:[],allergen_data_complete:true,rating:4.9});
const a=dish('a','Dabeli (Large)'),b=dish('b','Rasmalai (Large)'),c=dish('c','Gulab Jamun'),d=dish('d','Pav Bhaji (Large)'),e=dish('e','Pav Bhaji (Special)','r2','Urban Junction 109');
const opts=[a,b,c,d,e];
const memory=()=>{const m=liveConstraints(undefined,[],'Find veg food under ₹500. No peanuts.').memory;setOptions(m,opts,profile);return m};
const receipt=(items:GenieSuggestion[],total=items.length)=>({results:items.map(d=>({name:d.restaurant_name,restaurant_id:d.restaurant_id,dish:d})),total_matches:total});

test('casual single-item cart commands resolve exact ordinals and restaurant-qualified names',()=>{
 const m=memory();
 for(const q of ['now add 4th item in to the cart','Now add the fourth item in my cart','okay now add item 4 into the basket','Pav Bhaji (Large) Royal Darbar 61 add this item in to the cart','Add Pav Bhaji (Large) from Royal Darbar 61 to cart','Add Pav Bhaji from Royal Darbar 61 into my cart']){
  const r=rememberedSelection(q,m,profile);
  assert(r?.kind==='matched'&&!r.reviewOnly,q);assert.equal(r.option.dish_id,'d',q);
 }
 for(const q of ['now add 4th item and confirm','now add 4th item in to the cart?','Do not add 4th item in to the cart','If I add 4th item in to the cart','add Pav Bhaji from Unknown Restaurant','Pav Bhaji (Large) Royal Darbar 61 add this item and checkout','add all dishes']){
  assert.notEqual(rememberedSelection(q,m,profile)?.kind,'matched',q);
 }
 assert.notEqual(rememberedSelection('now add 4th item in to the cart',m,'other')?.kind,'matched');
 assert.notEqual(rememberedSelection('now add 4th item in to the cart',m,profile,Date.now()+3600000)?.kind,'matched');
 assert.equal(rememberedSelection('add Pav Bhaji to cart',m,profile)?.kind,'clarify');
});

test('a numbered review retains exact focus for pronouns and repeated base name without changing the list',async()=>{
 const m=memory();
 const r=resolveReview('Pav Bhaji',opts,[]);assert(r?.ambiguous);
 await reviewOptions(r,m,{},profile,async()=>{throw Error('ambiguous review must not search')},'en');
 assert.equal(rememberedSelection('ok that’s fine add the item into cart',m,profile)?.kind,'clarify');
 const choice=pendingReview(m,profile,'1');assert(choice);assert.equal(choice.options[0].dish_id,'d');
 await reviewOptions(choice,m,{},profile,async()=>receipt([d]),'en');
 for(const q of ["ok that's fine add the item into cart",'Sure, sounds good, add the selected dish into my cart','add Pav Bhaji to cart']){
  const selected=rememberedSelection(q,m,profile);assert(selected?.kind==='matched',q);assert.equal(selected.option.dish_id,'d',q);
 }
 const other=rememberedSelection('Add Pav Bhaji (Special) to cart',m,profile);assert(other?.kind==='matched');assert.equal(other.option.dish_id,'e');
 assert.equal(rememberedSelection('yes',m,profile),undefined);
 setOptions(m,[e,d],profile);assert.equal(rememberedSelection('add Pav Bhaji to cart',m,profile)?.kind,'clarify');
});
test('numbered add clarification is scoped, explicit, and expires',()=>{
 const m=memory();m.pendingAdd={options:[d,e],profileKey:profile,expiresAt:Date.now()+10000};
 const r=rememberedSelection('2',m,profile);assert(r?.kind==='matched'&&r.confirmQuote);assert.equal(r.option.dish_id,'e');
 assert.equal(rememberedSelection('2',m,'other'),undefined);assert.equal(rememberedSelection('2',m,profile,Date.now()+20000),undefined);
 assert.equal(rememberedSelection('yes',m,profile),undefined);
});
test('complete menu intent yields bounded paginated verified results, not mutation',async()=>{
 for(const q of ["what's in the menu?",'what dishes are on the menu','give me the complete dishes in the menu','show me all available dishes','list the full menu']){
  const count=menuBrowseCount(q);assert(count,q);
  const items=Array.from({length:count},(_,i)=>dish(String(i),`Dish ${i}`));
  const result=await runDiscovery(q,async(name,args)=>{assert.equal(name,'search_restaurants');assert.equal(args.limit,count);assert.equal(args.max_price,200);assert.equal(args.diet,'veg');return receipt(items,400)},'en',{max_price:200,diet:'veg'},{count});
  assert.equal(result.suggestions?.length,count);assert.match(result.text,new RegExp('Showing '+count+' of 400'));assert.match(result.text,/show more/i);
  assert(!result.preview);
 }
 for(const q of ['give me all dishes and add one','show me the full menu without peanuts','list all dishes under 200','do not show the full menu'])assert.equal(menuBrowseCount(q),undefined,q);
});
test('a cross-restaurant selection explains the conflict without writing or replacing the cart',async()=>{
 const calls:string[]=[];
 const out=await addChoice(d.dish_id,async(name)=>{calls.push(name);return {version:1,items:[{dish_id:'medu',restaurant_id:'other',restaurant_name:'Sweet Corner 85'}]}},'en',1,undefined,d);
 assert.deepEqual(calls,['view_cart']);assert.match(out.text,/Pav Bhaji/);assert.match(out.text,/Sweet Corner 85/);assert.match(out.text,/cart is unchanged/i);assert(!out.preview);
 const normal:string[]=[];
 await addChoice(d.dish_id,async(name)=>{normal.push(name);return name==='view_cart'?{version:1,items:[{dish_id:'medu',restaurant_id:'r1'}]}:name==='add_to_cart'?{items:[d]}:{confirmation_id:'preview',items:[{name:d.name,quantity:1,price:d.price}],total:d.total_price,eta_minutes:d.eta_minutes}},'en',1,undefined,d);
 assert.deepEqual(normal,['view_cart','add_to_cart','preview_order']);
});
test('filling mild recommendations prioritize meal-like names, not dessert, and preserve category',async()=>{
 const user={id:'u',city:'Bengaluru'} as User;
 const rows=[b,c,d,dish('rice','Dal Rice')];const out=await contextual(user,'Give me something filling, not too spicy',async(name,args)=>{assert.equal(name,'search_restaurants');assert.equal(args.spice_level,'mild');return receipt(rows)},'en');
 assert.deepEqual(out?.suggestions?.map(d=>d.dish_id),['rice','d']); // meal-like name ranks ahead of the remaining savoury option
 assert.match(out!.text,/does not verify how filling/i);
 const empty=await contextual(user,'Give me something filling, not too spicy',async()=>receipt([b,c]),'en');
 assert(!empty?.suggestions?.length);assert.match(empty!.text,/not recommended a dessert/i);
});
test('surprise retains active spice and explicit dish category without relaxing or repeating',async()=>{
 const fresh={...dish('fresh','Dal Rice'),spice_level:'mild'};
 const out=await surpriseDiscovery([d.name],[],[{id:d.dish_id,name:d.name},{id:fresh.dish_id,name:fresh.name}],'lunch',async(name,args)=>{assert.equal(name,'search_restaurants');assert.equal(args.spice_level,'mild');assert.equal(args.dish_diet,'veg');assert.deepEqual(args.exclude_dish_ids,['d']);return receipt([fresh])},'en',{spice_level:'mild',dish_diet:'veg'});
 assert.deepEqual(out.suggestions?.map(d=>d.dish_id),['fresh']);
});
test('narration cannot invent a meat-only search constraint from a permissive profile',()=>{
 const facts={transaction:'none',reviewedDishes:[{name:d.name,totalIncludingDelivery:d.total_price}],profile:{diet:'nonveg'}};
 assert(!safeNarrative('Pav Bhaji (Large) is ₹134 including delivery. Your current search constraint is non-veg.',facts,'en'));
 assert(safeNarrative('Pav Bhaji (Large) costs ₹134 including delivery.',facts,'en'));
});

const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated chat: full menu pagination, casual ordinal add and restaurant-qualified conflict without checkout',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');
 const signup=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'nonveg',allergens:[],city:'Bengaluru',budget:500})});
 assert(signup.ok);const {token}=await signup.json();assert(token);
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};let conversation_id:string|undefined;
 const turn=async(message:string)=>{
  const response=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});
  const raw=await response.text();assert(response.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;assert(conversation_id);
  assert(!events.some(e=>e.event==='provider_attempt'),raw);
  const names=events.filter(e=>e.event==='tool_start').map(e=>e.data.name);
  assert(!names.includes('place_order'),raw);
  return {raw,names,suggestions:(events.find(e=>e.event==='suggestions')?.data??[]) as GenieSuggestion[],preview:events.find(e=>e.event==='preview')?.data};
 };
 const first=await turn("what's in the menu?");assert.equal(first.suggestions.length,10,first.raw);assert.deepEqual(first.names,['search_restaurants']);
 const full=await turn('give me the complete dishes in the menu');assert.equal(full.suggestions.length,20,full.raw);assert.deepEqual(full.names,['search_restaurants']);
 const more=await turn('show more');assert(more.suggestions.length,more.raw);assert(!more.suggestions.some(d=>full.suggestions.some(f=>f.dish_id===d.dish_id)),more.raw);
 const expected=more.suggestions[3];assert(expected,more.raw);
 const added=await turn('now add 4th item in to the cart');assert(added.names.includes('add_to_cart'),added.raw);assert(added.preview,added.raw);assert.equal(added.preview.items[0].dish_id,expected.dish_id,added.raw);
 const fresh=await turn('give me the complete dishes in the menu');
 const other=fresh.suggestions.find(d=>d.restaurant_id!==expected.restaurant_id&& !/\b(?:or|and|two|three|place)\b/i.test(d.name+' '+d.restaurant_name));
 assert(other,fresh.raw);
 const conflict=await turn(other.name+' '+other.restaurant_name+' add this item in to the cart');
 assert(conflict.names.includes('view_cart'),conflict.raw);
 assert(!conflict.names.some(n=>['add_to_cart','remove_from_cart','replace_cart_item','preview_order'].includes(n)),conflict.raw);
 assert.match(conflict.raw,/cart is unchanged/i);
 const cart=await fetch(new URL('/api/cart',base),{headers});assert(cart.ok);const value=await cart.json();assert.equal(value.items.length,1);assert.equal(value.items[0].dish_id,expected.dish_id);
 const orders=await fetch(new URL('/api/orders',base),{headers});assert(orders.ok);assert.equal((await orders.json()).length,0);
});

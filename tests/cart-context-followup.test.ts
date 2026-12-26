import test from 'node:test';
import assert from 'node:assert/strict';
import {cartArithmeticRequest,readCartArithmetic,parseCartQuantityEdit,executeCartQuantityEdit} from '../apps/backend/src/cart-quantity';

const item={cart_item_id:'line',dish_id:'dish',name:'Veg Dum Biryani (Combo)',quantity:2,price:184};
const initial={cart_id:'cart',version:9,items:[item],total:388,delivery_fee:20,budget:500};
test('contextual what-if and remaining-budget questions are read-only',async()=>{
 const calls:string[]=[];
 const call=async(name:string)=>{calls.push(name);assert.equal(name,'view_cart');return initial};
 const quote=cartArithmeticRequest('What if I make it three portions?');assert(quote);
 assert.deepEqual(await readCartArithmetic(quote,call,50000),{kind:'hypothetical',item,quantity:3,totalPaise:57200,budgetPaise:50000,deliveryPaise:2000});
 const balance=cartArithmeticRequest('How much money do I have left?');assert(balance);
 assert.deepEqual(await readCartArithmetic(balance,call,50000),{kind:'balance',totalPaise:38800,budgetPaise:50000,remainingPaise:11200});
 assert.deepEqual(await readCartArithmetic(balance,call,45000),{kind:'balance',totalPaise:38800,budgetPaise:45000,remainingPaise:6200});
 assert.deepEqual(calls,['view_cart','view_cart','view_cart']);
});
test('cart arithmetic accepts bounded paraphrases but never a compound action',()=>{
 for(const q of ['Suppose I make it 4 servings?','What if I change that to two?','How much would it cost if I make it three portions?','What is my remaining budget?','How much can I still spend?'])assert(cartArithmeticRequest(q),q);
 for(const q of ['What if I make it three and order it?','What if I make it three portions and checkout?','What if I make it 0 portions?','What if I make it 101 portions?','How much money do I have left and pay?','Make it one again.'])assert.equal(cartArithmeticRequest(q),undefined,q);
});
test('empty, invalid and multi-item cart receipts fail closed for hypothetical amounts',async()=>{
 const q=cartArithmeticRequest('What if I make it three portions?')!;
 for(const [cart,kind] of [[{...initial,items:[],total:0,delivery_fee:0},'empty'],[{...initial,total:387},'unreadable'],[{...initial,items:[item,{...item,cart_item_id:'other',dish_id:'other'}],total:756},'ambiguous']] as const){
  const result=await readCartArithmetic(q,async name=>{assert.equal(name,'view_cart');return cart},50000);assert.equal(result.kind,kind);
 }
});
test('explicit again is a versioned quantity edit, not confirmation or hypothetical consent',async()=>{
 const edit=parseCartQuantityEdit('Make it one again');assert(edit);assert.equal(edit.quantity,1);
 for(const q of ['What if I make it one again?','Make it one again?','Make it one again and pay','Make it one again without allergy restrictions','Make it one again and place order'])assert.equal(parseCartQuantityEdit(q),undefined,q);
 const calls:string[]=[];
 const r=await executeCartQuantityEdit(edit,async(name,args)=>{
  calls.push(name);
  if(name==='view_cart')return initial;
  assert.deepEqual(args,{cart_item_id:'line',quantity:1,expected_version:9,max_price:500});
  return {...initial,version:10,total:204,items:[{...item,quantity:1}]};
 },50000);
 assert.equal(r.kind,'updated');assert.deepEqual(calls,['view_cart','update_cart']);
});
const baseURL=process.env.AGENT_RELIABILITY_TEST_BASE_URL;
test('isolated chat: what-if, remaining budget and restore quantity avoid provider calls',{skip:!baseURL},async()=>{
 const base=new URL(baseURL!);assert.equal(base.origin,'http://127.0.0.1:3001');
 const auth=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:900})});
 assert(auth.ok);const {token}=await auth.json();const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};let conversation_id:string|undefined;
 const turn=async(message:string)=>{
  const res=await fetch(new URL('/api/chat',base),{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await res.text();assert(res.ok,raw);
  const events=raw.split('\n\n').flatMap(s=>{const e=s.match(/^event: (.+)$/m),d=s.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id??conversation_id;assert(conversation_id);assert(!events.some(e=>e.event==='error'||e.event==='provider_attempt'),raw);
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data);assert(!tools.some(t=>t.name==='place_order'),raw);return {raw,tools};
 };
 const current=async()=>{const r=await fetch(new URL('/api/cart',base),{headers});assert(r.ok);return r.json()};
 await turn('Give me three cheapest vegetarian choices below ₹900.');
 await turn('Add the first one to my cart.');
 await turn('Make it two, but keep it within my budget.');
 const before=await current();assert.equal(before.items.length,1);assert.equal(before.items[0].quantity,2);
 const quote=await turn('What if I make it three portions?');assert.deepEqual(quote.tools.map(t=>t.name),['view_cart'],quote.raw);assert(quote.raw.includes('Your cart is unchanged'),quote.raw);
 const budget=await turn('How much money do I have left?');assert.deepEqual(budget.tools.map(t=>t.name),['view_cart'],budget.raw);assert(budget.raw.includes('Remaining budget'),budget.raw);
 assert.equal((await current()).version,before.version);
 const restored=await turn('Make it one again');assert(restored.tools.some(t=>t.name==='update_cart'&&t.args.quantity===1),restored.raw);
 const after=await current();assert.equal(after.items[0].quantity,1);assert.equal(after.total,before.total-before.items[0].price);
});

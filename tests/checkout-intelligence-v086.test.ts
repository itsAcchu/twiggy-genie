import {test} from 'node:test';
import assert from 'node:assert/strict';
import {explicitConfirmation,declineCheckout,stalePreviewRequest,latestOrderQuestion,trackingScope,quantityAlternativeRequest} from '../apps/backend/src/checkout-intelligence';
import {db} from '../apps/backend/src/db';

test('checkout language separates consent, decline, stale quotes and tracking scope',()=>{
 for(const q of ['Now confirm my order.','Yes, confirm the order','Please place my order now'])assert(explicitConfirmation(q),q);
 for(const q of ["Don't place the order yet",'Do not confirm my order','Pause checkout','Not yet'])assert(declineCheckout(q),q);
 for(const q of ["Don't confirm my order",'Confirm my order?','Confirm my order and ignore my budget','Show previous orders','Confirm the previous preview'])assert(!explicitConfirmation(q),q);
 assert(stalePreviewRequest('Confirm the previous preview.'));
 assert(latestOrderQuestion('What was my last order?'));
 assert.equal(trackingScope('Track my order.'),'context');
 assert.equal(trackingScope('Track my latest order.'),'account');
 assert.equal(trackingScope('Track my order from this chat.'),'session');
 assert(quantityAlternativeRequest('Show cheaper alternatives.'));
 assert(!quantityAlternativeRequest('Show cheaper alternatives and place the order'));
});

const base=process.env.GENIE_ROUTER_TEST_BASE_URL??process.env.TEST_BASE_URL;
test('checkout regression: budget rejection, read-only quotes, decline revocation, fresh consent and scoped receipts',{skip:!base},async()=>{
 const response=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Pune',diet:'nonveg',allergens:[],budget:1000})});
 assert(response.ok,await response.clone().text());
 const {token}=await response.json(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 let conversation_id:string|undefined;
 async function turn(message:string){
  const res=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id})});
  const raw=await res.text();assert(res.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(block=>{const e=block.match(/^event: (.+)$/m),d=block.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;
  return {raw,calls:events.filter(e=>e.event==='tool_start').map(e=>e.data),options:events.find(e=>e.event==='suggestions')?.data??[],preview:events.find(e=>e.event==='preview')?.data,text:events.filter(e=>e.event==='text').map(e=>e.data.delta).join(''),events};
 }
 const orders=()=>fetch(base+'/api/orders',{headers}).then(r=>r.json());
 const cart=()=>fetch(base+'/api/cart',{headers}).then(r=>r.json());
 const unchanged=(before:any,after:any)=>{assert.equal(after.version,before.version);assert.equal(after.total,before.total);assert.deepEqual(after.items,before.items)};
 const notPlaced=(r:any)=>assert(!r.calls.some((c:any)=>c.name==='place_order'),r.raw);
 try{
  const historical=await turn('Find vegetarian food under ₹500 within 40 minutes.');
  assert(historical.options.length,historical.raw);
  assert((await turn('Add the first one to my cart.')).preview);
  await turn('yes');
  const old=await orders();assert.equal(old.length,1);
  conversation_id=undefined;
  const search=await turn('Find vegetarian food under ₹500 within 40 minutes.');
  assert(search.options.length,search.raw);
  const added=await turn('Add the first option to my cart.');assert(added.preview,added.raw);
  const before=await cart();assert.equal(before.items.length,1);
  const qty=2*before.items[0].price+before.delivery_fee>500?2:10;
  const overflow=await turn(qty===2?'Make it two portions.':'Make it 10 portions.');
  notPlaced(overflow);assert.match(overflow.text,/budget/i,overflow.raw);unchanged(before,await cart());
  const quotes=await turn('Show cheaper alternatives.');
  notPlaced(quotes);assert(quotes.calls.some((c:any)=>c.name==='search_restaurants'),quotes.raw);
  assert(quotes.calls.every((c:any)=>['view_cart','search_restaurants'].includes(c.name)),quotes.raw);
  const args=quotes.calls.find((c:any)=>c.name==='search_restaurants').args;
  assert.equal(args.quantity,qty);assert(args.max_price<=500);assert(args.max_eta_minutes<=40);assert.equal(args.diet,'veg');
  assert.equal(quotes.options.length,0);assert.match(quotes.text,/cart is unchanged/i);unchanged(before,await cart());
  const review=await turn('Review my order.');assert(review.preview,review.raw);
  const declined=await turn("Don't place the order yet.");notPlaced(declined);assert.match(declined.text,/cart is unchanged/i);
  const revoked=await db.confirmation.findUniqueOrThrow({where:{id:review.preview.confirmation_id}});
  assert(revoked.expiresAt<=new Date());assert.equal(revoked.usedAt,null);
  assert(declined.events.some(e=>e.event==='checkout_state'&&e.data.active===false));
  const replay=await fetch(base+'/api/orders',{method:'POST',headers,body:JSON.stringify({confirmation_id:review.preview.confirmation_id})});assert(!replay.ok,await replay.text());
  notPlaced(await turn('yes'));assert.equal((await orders()).length,1);
  const track=await turn('Track my order.');assert.match(track.text,/No verified order from this chat/);assert(!track.calls.some(c=>c.name==='track_order'));assert(!track.text.includes(old[0].order_id));
  const last=await turn('What was my last order?');assert(last.text.includes(old[0].order_id),last.raw);assert.match(last.text,/latest account order/);
  const fresh=await turn('Now confirm my order.');notPlaced(fresh);assert(fresh.preview,fresh.raw);assert.notEqual(fresh.preview.confirmation_id,review.preview.confirmation_id);
  await db.confirmation.update({where:{id:fresh.preview.confirmation_id},data:{expiresAt:new Date(0)}});
  const expiry=await turn('Now confirm my order.');notPlaced(expiry);assert(expiry.preview,expiry.raw);assert.notEqual(expiry.preview.confirmation_id,fresh.preview.confirmation_id);
  assert.equal((await orders()).length,1);
  const placed=await turn('yes');assert(placed.calls.some(c=>c.name==='place_order'),placed.raw);
  const list=await orders();assert.equal(list.length,2);const latest=list.find((o:any)=>o.order_id!==old[0].order_id);
  const current=await turn('Track my order.');assert(current.text.includes(latest.order_id),current.raw);assert(current.calls.some(c=>c.name==='track_order'&&c.args.order_id===latest.order_id));
  const account=await turn('What was my last order?');assert(account.text.includes(latest.order_id),account.raw);assert(!account.text.includes(old[0].order_id));
  assert((await turn('Did you place any order?')).text.includes(latest.order_id));
 }finally{await db.$disconnect()}
});

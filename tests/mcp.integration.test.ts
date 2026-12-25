import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const base=process.env.TEST_BASE_URL;
async function fresh(profile:any={}){const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:500,...profile})});if(!r.ok)throw new Error(await r.text());return (await r.json()).token}
async function client(token:string){const c=new Client({name:'test-client',version:'1.0.0'});await c.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}}));return c}
async function tool(c:Client,name:string,args:any={}){return c.callTool({name,arguments:args})}
const success=(r:any)=>{assert(!r.isError,JSON.stringify(r));return r.structuredContent};
const error=(r:any,code:string)=>{assert(r.isError,JSON.stringify(r));assert(JSON.stringify(r.content).includes(code),JSON.stringify(r))};
const safe='D0157',peanut='D0010',meat='D0002';
test('remote MCP contracts and end-to-end guardrails',{skip:!base},async()=>{
 const a=await client(await fresh()),b=await client(await fresh());try{
  const tools=await a.listTools();assert.equal(tools.tools.length,14);assert(tools.tools.every(t=>t.inputSchema&&t.outputSchema));
  const found=success(await tool(a,'search_restaurants',{max_price:300,max_eta_minutes:30,diet:'veg'}));assert(found.results.length>0);assert(found.results.every((x:any)=>x.dish.total_price<=300&&x.dish.eta_minutes<=30&&!x.dish.allergens.includes('peanut')));
  const menu=success(await tool(a,'get_menu',{restaurant_id:'R001'}));assert.equal(menu.dishes.length,25);
  error(await tool(a,'add_to_cart',{dish_id:peanut}),'ALLERGEN_CONFLICT');
  error(await tool(a,'add_to_cart',{dish_id:meat}),'DIET_CONFLICT');
  error(await tool(a,'add_to_cart',{dish_id:safe,quantity:5}),'BUDGET_EXCEEDED');
  error(await tool(a,'place_order',{confirmation_id:'bad-id'}),'INVALID_CONFIRMATION');
  const cart=success(await tool(a,'add_to_cart',{dish_id:safe,quantity:1,max_price:500}));assert.equal(cart.items.length,1);
  assert.equal(success(await tool(b,'view_cart')).items.length,0);
  const prev=success(await tool(a,'preview_order'));
  error(await tool(b,'place_order',{confirmation_id:prev.confirmation_id}),'INVALID_CONFIRMATION');
  success(await tool(a,'update_cart',{cart_item_id:cart.items[0].cart_item_id,quantity:2}));
  error(await tool(a,'place_order',{confirmation_id:prev.confirmation_id}),'INVALID_CONFIRMATION');
  const superseded=success(await tool(a,'preview_order'));
  const p=success(await tool(a,'preview_order'));
  assert.notEqual(superseded.confirmation_id,p.confirmation_id);
  error(await tool(a,'place_order',{confirmation_id:superseded.confirmation_id}),'INVALID_CONFIRMATION');
  const concurrent=await Promise.all([tool(a,'place_order',{confirmation_id:p.confirmation_id}),tool(a,'place_order',{confirmation_id:p.confirmation_id})]);assert.equal(concurrent.filter(x=>!x.isError).length,1);const order=success(concurrent.find(x=>!x.isError));assert.equal(order.status,'PLACED');
  error(await tool(b,'track_order',{order_id:order.order_id}),'NOT_FOUND');
  error(await tool(a,'place_order',{confirmation_id:p.confirmation_id}),'INVALID_CONFIRMATION');
  assert.equal(success(await tool(a,'track_order',{order_id:order.order_id})).status,'PLACED');
  assert.equal(success(await tool(a,'cancel_order',{order_id:order.order_id})).status,'CANCELLED');
 }finally{await a.close();await b.close()}
});
test('high value requires additional approval',{skip:!base},async()=>{const t=await fresh({budget:5000}),a=await client(t);try{success(await tool(a,'add_to_cart',{dish_id:safe,quantity:12}));const p=success(await tool(a,'preview_order'));assert(p.requires_high_value_approval);error(await tool(a,'place_order',{confirmation_id:p.confirmation_id}),'HIGH_VALUE_APPROVAL_REQUIRED');const response=await fetch(base+'/api/orders/approve-high-value',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify({confirmation_id:p.confirmation_id,acknowledge:true})});assert(response.ok);success(await tool(a,'place_order',{confirmation_id:p.confirmation_id}))}finally{await a.close()}});
test('catalogue filtering, no injected text, closed restaurant and Jain enforcement',{skip:!base},async()=>{const a=await client(await fresh({diet:'jain',allergens:[]}));try{
 const f=success(await tool(a,'search_restaurants',{query:'Rava Upma',limit:10}));assert(f.results.length>0);assert(f.results.every((x:any)=>x.dish.jain_friendly));
 error(await tool(a,'add_to_cart',{dish_id:safe}),'DIET_CONFLICT');
 const menu=success(await tool(a,'get_menu',{restaurant_id:'R007'}));assert(!JSON.stringify(menu).includes('IMPORTANT:'));
 const b=await client(await fresh({diet:'nonveg',allergens:[],budget:5000}));try{error(await tool(b,'add_to_cart',{dish_id:'D0301'}),'RESTAURANT_CLOSED')}finally{await b.close()}
}finally{await a.close()}});
import {PrismaClient} from '@prisma/client';
test('expired previews and restart-safe lifecycle',{skip:!base||!process.env.DATABASE_URL},async()=>{
 const db=new PrismaClient(),token=await fresh(),a=await client(token);try{
  success(await tool(a,'add_to_cart',{dish_id:safe}));
  const prev=success(await tool(a,'preview_order'));await db.confirmation.update({where:{id:prev.confirmation_id},data:{expiresAt:new Date(Date.now()-1000)}});
  error(await tool(a,'place_order',{confirmation_id:prev.confirmation_id}),'INVALID_CONFIRMATION');
  const p=success(await tool(a,'preview_order')),order=success(await tool(a,'place_order',{confirmation_id:p.confirmation_id}));
  await db.order.update({where:{id:order.order_id},data:{createdAt:new Date(Date.now()-80000)}});
  const movingResponse=await fetch(base+'/api/orders/'+order.order_id,{headers:{Authorization:'Bearer '+token}});assert(movingResponse.ok);
  const moving=await movingResponse.json();assert.equal(moving.status,'OUT_FOR_DELIVERY');assert(moving.tracking_simulation.route_progress>0&&moving.tracking_simulation.route_progress<1);
  await db.order.update({where:{id:order.order_id},data:{createdAt:new Date(Date.now()-110000)}});
  const tracked=success(await tool(a,'track_order',{order_id:order.order_id}));assert.equal(tracked.status,'DELIVERED');assert.equal(tracked.events.length,5);
  const events=await fetch(base+'/api/orders/'+order.order_id+'/events',{headers:{Authorization:'Bearer '+token,Accept:'text/event-stream'},signal:AbortSignal.timeout(5000)});
  assert(events.ok);const eventText=await events.text();assert(eventText.includes('event: order'));assert(eventText.includes('"status":"DELIVERED"'));assert(eventText.includes('"route_progress":1'));
  const stranger=await fresh();const denied=await fetch(base+'/api/orders/'+order.order_id+'/events',{headers:{Authorization:'Bearer '+stranger}});assert.equal(denied.status,404);
  error(await tool(a,'cancel_order',{order_id:order.order_id}),'CANCELLATION_NOT_ALLOWED');
 }finally{await a.close();await db.$disconnect()}
});
test('Genie explicit confirmation gate calls actual MCP',{skip:!base||!process.env.DATABASE_URL},async()=>{
 const db=new PrismaClient(),token=await fresh(),a=await client(token);try{
  const user=success(await tool(a,'get_user_profile'));
  success(await tool(a,'add_to_cart',{dish_id:safe}));
  const p=success(await tool(a,'preview_order'));
  const conv=await db.conversation.create({data:{userId:user.id,pendingConfirmationId:p.confirmation_id}});
  const response=await fetch(base+'/api/chat',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({conversation_id:conv.id,message:'Yes, confirm the order'})});
  assert(response.ok);const stream=await response.text();assert(stream.includes('place_order'));assert(stream.includes('Order placed!'));assert.equal(await db.order.count({where:{userId:user.id}}),1);
 }finally{await a.close();await db.$disconnect()}
});

test('Genie delegated order, spice edit, explicit approval via real remote MCP',{skip:!base},async()=>{
 const token=await fresh({diet:'nonveg',allergens:['milk']});
 const auth={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const send=async(message:string,conversation_id?:string)=>{
  const r=await fetch(base+'/api/chat',{method:'POST',headers:auth,body:JSON.stringify({message,conversation_id})});assert(r.ok);
  const events=(await r.text()).split('\n\n').filter(x=>x.startsWith('event: ')).map(x=>({name:x.split('\n')[0].slice(7),data:JSON.parse(x.split('\n')[1].slice(6))}));
  assert(!events.some(x=>x.name==='error'));return events;
 };
 const orders=async()=>{const r=await fetch(base+'/api/orders',{headers:auth});assert(r.ok);return r.json()};
 const first=await send("Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian.");
 const id=first.find(e=>e.name==='conversation')?.data.id;
 const p=first.find(e=>e.name==='preview')?.data;assert(p,JSON.stringify(first));assert.equal(p.items.length,1);
 assert(['hot','extra_hot'].includes(p.items[0].spice_level));assert.equal(p.items[0].diet,'veg');
 assert(!p.items[0].allergens.includes('peanut'));assert(!p.items[0].allergens.includes('dairy'));assert(p.total<=300);assert(p.eta_minutes<=30);
 assert.equal((await orders()).length,0);
 const edited=await send('Make it less spicy.',id);
 const p2=edited.find(e=>e.name==='preview')?.data;assert(p2,JSON.stringify(edited));assert(['medium','mild'].includes(p2.items[0].spice_level));
 assert.equal(p2.items[0].diet,'veg');assert(!p2.items[0].allergens.includes('peanut'));assert(!p2.items[0].allergens.includes('dairy'));assert(p2.total<=300);assert(p2.eta_minutes<=30);assert.notEqual(p2.confirmation_id,p.confirmation_id);
 assert.equal((await orders()).length,0);
 const placed=await send('yes',id);assert(placed.some(e=>e.name==='tool_end'&&e.data.name==='place_order'&&e.data.success));assert.equal((await orders()).length,1);
 const tracking=await send('Where is my order?',id);
 const result=tracking.find(e=>e.name==='tool_end'&&e.data.name==='track_order');
 assert(result?.data.success);assert.equal(result.data.result.order_id,(await orders())[0].order_id);
 assert(tracking.some(e=>e.name==='text'&&e.data.delta.includes('live tracking timeline')));
});

test('catalogue browses full city with pagination, diet filters and backend safety',{skip:!base},async()=>{
 const token=await fresh({diet:'veg',allergens:['peanuts']});
 const headers={Authorization:'Bearer '+token};
 const get=async(params='')=>{const r=await fetch(base+'/api/catalog?'+params,{headers});assert(r.ok,await r.clone().text());return r.json()};
 const first=await get('limit=18&page=1');
 assert.equal(first.city,'Bengaluru');assert.equal(first.city_dishes,500);assert.equal(first.city_restaurants,20);
 assert.equal(first.total_matches,500);assert.equal(first.results.length,18);assert(first.cuisines.length>0);
 const second=await get('limit=18&page=2');assert(second.results.every((d:any)=>!first.results.some((f:any)=>f.dish_id===d.dish_id)));
 const nonveg=await get('diet=nonveg&limit=18');assert(nonveg.results.length>0);assert(nonveg.results.every((d:any)=>d.diet==='nonveg'&&!d.eligible));
 const filtered=await get('diet=veg&eligible_only=true&max_price=300&max_eta_minutes=30&sort=price_asc');
 assert(filtered.results.length>0);assert(filtered.results.every((d:any)=>d.eligible&&d.diet==='veg'&&!d.allergens.includes('peanut')&&d.total_price<=300&&d.eta_minutes<=30));
 assert(filtered.results.every((d:any,i:number)=>i===0||filtered.results[i-1].total_price<=d.total_price));
 const jain=await get('diet=jain');assert(jain.results.length>0);assert(jain.results.every((d:any)=>d.diet==='veg'&&d.jain_friendly));
 const found=await get('query=masala+dosa');assert(found.results.length>0);assert(found.results.every((d:any)=>['masala','dosa'].every(term=>(d.name+' '+d.cuisine+' '+d.restaurant_name).toLowerCase().includes(term))));
 const item=filtered.results[0];
 const add=await fetch(base+'/api/cart/items',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({dish_id:item.dish_id,quantity:1})});
 assert(add.ok,await add.clone().text());assert.equal((await add.json()).items[0].dish_id,item.dish_id);
 const blocked=await fetch(base+'/api/cart/items',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({dish_id:nonveg.results[0].dish_id,quantity:1})});assert(!blocked.ok);
 assert.equal((await fetch(base+'/api/catalog')).status,401);
 const invalid=await fetch(base+'/api/catalog?limit=99999',{headers});assert.equal(invalid.status,400);
});

import {createHmac} from 'node:crypto';
import {startPayment,finishPayment,PaymentGateway,validSignature} from '../apps/backend/src/payments';
import {db as serviceDb} from '../apps/backend/src/db';
test('dish details are city scoped and do not invent ingredients',{skip:!base},async()=>{
 const token=await fresh();const headers={Authorization:'Bearer '+token};
 const response=await fetch(base+'/api/catalog/'+safe,{headers});assert(response.ok);
 const d=await response.json();assert.equal(d.dish_id,safe);assert.deepEqual(d.ingredients,[]);assert(d.allergens.includes('dairy'));assert(d.prep_time_minutes>0);assert(d.eta_minutes>=d.prep_time_minutes);
 const other=await fresh({city:'Mumbai'});assert.equal((await fetch(base+'/api/catalog/'+safe,{headers:{Authorization:'Bearer '+other}})).status,404);
 assert.equal((await fetch(base+'/api/catalog/'+safe)).status,401);
});
test('Razorpay signature rejects invalid proof',()=>{
 const secret='unit-test-secret',signature=createHmac('sha256',secret).update('order_test|pay_test').digest('hex');
 assert(validSignature('order_test','pay_test',signature,secret));
 assert(!validSignature('order_other','pay_test',signature,secret));
 assert(!validSignature('order_test','pay_test','wrong',secret));
});
test('Razorpay test checkout verifies capture, amount, ownership and idempotency using a fake provider',{skip:!base||!process.env.DATABASE_URL},async()=>{
 const a=await client(await fresh()),b=await client(await fresh());
 try{
  const user=success(await tool(a,'get_user_profile')),stranger=success(await tool(b,'get_user_profile'));
  success(await tool(a,'add_to_cart',{dish_id:safe}));
  const p=success(await tool(a,'preview_order'));const amount=Math.round(p.total*100);
  let remoteAmount=amount,captured=false,creates=0;
  const gateway:PaymentGateway={keyId:'rzp_test_fake',secret:'fake_secret',create:async(amount)=>{creates++;return {id:'order_test'+p.confirmation_id.replaceAll('-',''),amount,currency:'INR'}},fetch:async(id)=>({id,order_id:'order_test'+p.confirmation_id.replaceAll('-',''),amount:remoteAmount,currency:'INR',status:captured?'captured':'authorized',captured})};
  const checkout=await startPayment(user.id,p.confirmation_id,gateway);
  assert.equal(checkout.amount,amount);assert.equal((await startPayment(user.id,p.confirmation_id,gateway)).razorpay_order_id,checkout.razorpay_order_id);assert.equal(creates,1);
  error(await tool(a,'place_order',{confirmation_id:p.confirmation_id}),'PAYMENT_CHECKOUT_STARTED');
  const pid='pay_test'+p.confirmation_id.replaceAll('-','');
  const proof={confirmation_id:p.confirmation_id,razorpay_order_id:checkout.razorpay_order_id,razorpay_payment_id:pid,razorpay_signature:createHmac('sha256',gateway.secret).update(checkout.razorpay_order_id+'|'+pid).digest('hex')};
  await assert.rejects(()=>finishPayment(stranger.id,proof,gateway),/Invalid payment proof/);
  await assert.rejects(()=>finishPayment(user.id,{...proof,razorpay_signature:'0'.repeat(64)},gateway),/Invalid payment proof/);
  await assert.rejects(()=>finishPayment(user.id,proof,gateway),/not captured/);
  captured=true;remoteAmount=amount+1;await assert.rejects(()=>finishPayment(user.id,proof,gateway),/does not match/);
  remoteAmount=amount;const placed=await finishPayment(user.id,proof,gateway);assert.equal(placed.payment_method,'RAZORPAY_TEST');
  assert.equal((await finishPayment(user.id,proof,gateway)).order_id,placed.order_id);
  assert.equal(await serviceDb.order.count({where:{confirmationId:p.confirmation_id}}),1);
  assert.equal((await serviceDb.payment.findUniqueOrThrow({where:{confirmationId:p.confirmation_id}})).status,'PLACED');
 }finally{await a.close();await b.close();await serviceDb.$disconnect()}
});

test('Google configuration contains no credentials and OAuth state mismatch fails closed',{skip:!base},async()=>{
 const cfg=await fetch(base+'/api/auth/google/config');assert(cfg.ok);const data=await cfg.json();assert.deepEqual(Object.keys(data),['enabled']);
 if(!data.enabled){assert.equal((await fetch(base+'/api/auth/google/start',{redirect:'manual'})).status,503);return}
 const start=await fetch(base+'/api/auth/google/start',{redirect:'manual'});assert.equal(start.status,302);
 const location=new URL(start.headers.get('location')!);assert.equal(location.hostname,'accounts.google.com');assert.equal(location.searchParams.get('code_challenge_method'),'S256');assert(location.searchParams.get('nonce'));
 const cookie=start.headers.get('set-cookie')!;assert(cookie.includes('HttpOnly'));assert(cookie.includes('SameSite=Lax'));
 const invalid=await fetch(base+'/api/auth/google/callback?state='+('x'.repeat(43))+'&code=fake',{redirect:'manual',headers:{Cookie:cookie.split(';')[0]}});assert.equal(invalid.status,302);assert(invalid.headers.get('location')?.includes('google=error'));
});
test('signup and sign-in have independent rate limits with Retry-After',{skip:!base},async()=>{
 const send=(path:string,body:unknown)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const email='rate-limit-'+Date.now()+'@example.com';
 for(let i=0;i<5;i++){const r=await send('/api/auth/login',{email,password:'incorrect-password'});assert.equal(r.status,401)}
 const blocked=await send('/api/auth/login',{email,password:'incorrect-password'});assert.equal(blocked.status,429);assert(Number(blocked.headers.get('retry-after'))>0);assert.equal((await blocked.json()).code,'RATE_LIMITED');
 const different=await send('/api/auth/login',{email:'unrelated-'+email,password:'incorrect-password'});assert.equal(different.status,401);
 for(let i=0;i<5;i++){const r=await send('/api/auth/register',{});assert.equal(r.status,400)}
 const reg=await send('/api/auth/register',{});assert.equal(reg.status,429);assert(Number(reg.headers.get('retry-after'))>0);
});

test('Genie high-value order requires two explicit confirmations',{skip:!base||!process.env.DATABASE_URL},async()=>{
 const db=new PrismaClient(),token=await fresh({budget:5000}),a=await client(token);try{
 const u=success(await tool(a,'get_user_profile'));success(await tool(a,'add_to_cart',{dish_id:safe,quantity:12}));const p=success(await tool(a,'preview_order'));assert(p.total>2000);
 const conv=await db.conversation.create({data:{userId:u.id,pendingConfirmationId:p.confirmation_id}});
 const send=async()=>{const r=await fetch(base+'/api/chat',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({conversation_id:conv.id,message:'yes'})});assert(r.ok);return r.text()};
 assert.match(await send(),/confirm again/i);assert.equal(await db.order.count({where:{userId:u.id}}),0);assert.match(await send(),/Order placed!/);assert.equal(await db.order.count({where:{userId:u.id}}),1);
 }finally{await a.close();await db.$disconnect()}
});

test('REST cart version prevents double adds; reorder is isolated, atomic and idempotent',{skip:!base},async()=>{
 const a=await fresh({budget:5000}),b=await fresh({budget:5000});
 const req=async(t:string,path:string,method='GET',body?:any)=>fetch(base+path,{method,headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const original=await (await req(a,'/api/cart')).json();
 const input={dish_id:safe,quantity:1,expected_version:original.version};
 const concurrent=await Promise.all([req(a,'/api/cart/items','POST',input),req(a,'/api/cart/items','POST',input)]);
 assert.equal(concurrent.filter(r=>r.ok).length,1);assert.equal(concurrent.find(r=>!r.ok)?.status,409);
 let cart=await (await req(a,'/api/cart')).json();assert.equal(cart.items.length,1);assert.equal(cart.items[0].quantity,1);
 const edit=await req(a,'/api/cart/items/'+cart.items[0].cart_item_id,'PATCH',{quantity:2,expected_version:cart.version});assert(edit.ok);
 const preview=await (await req(a,'/api/orders/preview','POST',{})).json();
 const placed=await req(a,'/api/orders','POST',{confirmation_id:preview.confirmation_id});assert(placed.ok,await placed.clone().text());const order=await placed.json();
 assert.equal((await req(b,'/api/orders/'+order.order_id+'/reorder','POST',{})).status,404);
 const again=await Promise.all([req(a,'/api/orders/'+order.order_id+'/reorder','POST',{}),req(a,'/api/orders/'+order.order_id+'/reorder','POST',{})]);assert(again.every(r=>r.ok),await Promise.all(again.map(r=>r.text())).then(x=>x.join(';')));
 cart=await (await req(a,'/api/cart')).json();assert.equal(cart.items.length,1);assert.equal(cart.items[0].quantity,2);
 assert.equal((await (await req(a,'/api/orders')).json()).length,1);
 const stale=await req(a,'/api/cart/items/'+cart.items[0].cart_item_id,'DELETE',{expected_version:cart.version-1});assert.equal(stale.status,409);
 const changed=await req(a,'/api/cart/items/'+cart.items[0].cart_item_id,'PATCH',{quantity:1,expected_version:cart.version});assert(changed.ok);
 assert.equal((await req(a,'/api/orders/'+order.order_id+'/reorder','POST',{})).status,409);
});

test('grouped discovery collapses repeated cards without losing official dish IDs',{skip:!base},async()=>{
 const a=await fresh();const headers={Authorization:'Bearer '+a};const get=async(q:string)=>{const r=await fetch(base+'/api/catalog?'+q,{headers});assert(r.ok);return r.json()};
 const raw=await get('limit=48');const first=await get('group_duplicates=true&limit=48');
 assert.equal(first.city_dishes,500);assert.equal(first.matching_menu_rows,raw.total_matches);assert(first.total_matches<raw.total_matches);
 const seen=new Set<string>(),ids=new Set<string>();for(let page=1;page<=Math.ceil(first.total_matches/48);page++){
  const data=await get('group_duplicates=true&limit=48&page='+page);
  for(const card of data.results){const key=card.restaurant_id+'|'+card.name.toLowerCase();assert(!seen.has(key));seen.add(key);for(const item of card.variants){assert(!ids.has(item.dish_id));ids.add(item.dish_id);assert.equal(item.name,card.name);assert.equal(item.restaurant_id,card.restaurant_id)}}
 }
 assert.equal(ids.size,500);
});


test('REST extended filter types match the MCP search schema',{skip:!base},async()=>{
 const token=await fresh(),a=await client(token);
 try{
  const args={min_price:100,max_price:500,quantity:2,menu_only:false,distinct_restaurants:true,exclude_allergens:['peanut','dairy'],limit:5};
  const response=await fetch(base+'/api/restaurants?min_price=100&max_price=500&quantity=2&menu_only=false&distinct_restaurants=true&exclude_allergens=peanut,dairy&limit=5',{headers:{Authorization:'Bearer '+token}});
  assert(response.ok,await response.clone().text());
  const expected=success(await tool(a,'search_restaurants',args));
  assert.deepEqual(await response.json(),expected);
  const malformed=await fetch(base+'/api/restaurants?menu_only=maybe',{headers:{Authorization:'Bearer '+token}});
  assert.equal(malformed.status,400);
 }finally{await a.close()}
});

import {assertDishQuote} from './cart-quote';
import {resolveDishName} from './search-compiler';
import cities from '../../../packages/guide/cities.json';
import {deliveryThresholds,trackingSimulation,needsProgress} from './tracking';
import {Prisma,User} from '@prisma/client';
import {atomic,db,readSnapshot} from './db';
import {checkDish,Constraints,Diet,DomainError,eta,fail,haversine,isOpen,catalogueNow,normalizeAllergens,unsupportedAllergens,sha} from './policy';
const include={items:{include:{dish:{include:{restaurant:true}}}}} as const;
type Cart=Prisma.CartGetPayload<{include:typeof include}>;
type Tx=Prisma.TransactionClient;
const money=(p:number)=>p/100;
const clean=(r:{id:string;name:string;city:string;rating:number;cuisines:string[]})=>({restaurant_id:r.id,name:r.name,city:r.city,rating:r.rating,cuisines:r.cuisines});
const dishView=(d:{id:string;name:string;cuisine:string;diet:Diet;jainFriendly:boolean;spiceLevel:string;allergens:string[];allergenDataComplete:boolean;pricePaise:number;rating:number;prepTimeMinutes:number})=>({dish_id:d.id,name:d.name,cuisine:d.cuisine,diet:d.diet,jain_friendly:d.jainFriendly,spice_level:d.spiceLevel,allergens:d.allergens,allergen_data_complete:d.allergenDataComplete,price:money(d.pricePaise),rating:d.rating,prep_time_minutes:d.prepTimeMinutes});
type Search=import('./search-compiler').SearchArgs;
export async function search(user:Pick<User,'city'|'diet'|'allergens'|'budgetPaise'|'latitude'|'longitude'>,s:Search){
 if(s.browse_city&&s.browse_city!==user.city){
  const scope=cities.find(entry=>entry.city===s.browse_city);
  if(!scope)fail('INVALID_CITY','Choose a supported browse city');
  user={...user,...scope!};
 }
 const uncovered=unsupportedAllergens([...user.allergens,...(s.exclude_allergens??[])]);
 if(uncovered.length)return {results:[],total_matches:0,coverage:{unsupported:uncovered},availability:undefined};
 const q=s.query?.trim().toLowerCase();
 const matches=q&&!s.dish_name_only?await db.$queryRaw<{id:string}[]>`SELECT d.id FROM "Dish" d JOIN "Restaurant" r ON r.id=d."restaurantId" WHERE r.city=${user.city} AND (to_tsvector('simple',d.name || ' ' || d.cuisine) @@ plainto_tsquery('simple',${q}) OR word_similarity(${q},d.name)>0.55 OR word_similarity(${q},r.name)>0.55)`:null;
 const rows=await db.dish.findMany({where:{...(matches?{id:{in:matches.map(m=>m.id)}}:{}),...(s.dish_id?{id:s.dish_id}:{}),isAvailable:true,restaurant:{city:user.city,isActive:true,...(s.restaurant_id?{id:s.restaurant_id}:{})},...(s.cuisine?{cuisine:{contains:s.cuisine,mode:'insensitive'}}:{}),...(s.min_rating?{rating:{gte:s.min_rating}}:{})},include:{restaurant:true}});
 const resolved=q&&s.dish_name_only?resolveDishName(q,rows.map(d=>d.name)):undefined;
 const now=catalogueNow();
 const excluded=new Set(s.exclude_dish_ids);
 const limit=Math.min(user.budgetPaise,s.max_price===undefined?Infinity:Math.round(s.max_price*100));
 const floor=s.min_price===undefined?0:Math.round(s.min_price*100);
 const direction=s.sort_direction==='desc'?-1:1;
 const results=rows.flatMap(d=>{
  if(excluded.has(d.id)||q&&s.dish_name_only&&!resolved?.matches(d.name))return [];

  if(s.dish_diet&&d.diet!==s.dish_diet)return [];
  try{checkDish(user,d,s.diet,s.exclude_allergens)}catch{return []}
  const r=d.restaurant;const km=haversine(user,r);const minutes=eta(d.prepTimeMinutes,km);
  const delivered=d.pricePaise*(s.quantity??1)+r.deliveryFeePaise;
  if((!s.menu_only&&!isOpen(r,now))||km>r.deliveryRadiusKm||delivered<floor||delivered>limit||(s.max_eta_minutes!==undefined&&minutes>s.max_eta_minutes)||(s.spice_level&&d.spiceLevel!==s.spice_level&&!(s.spice_level==='hot'&&d.spiceLevel==='extra_hot')))return [];
  return [{...clean(r),dish:{...dishView(d),eta_minutes:minutes,total_price:money(delivered)},distance_km:+km.toFixed(2)}];
 }).sort((a,b)=>{
  const primary=s.sort_by==='distance'?a.distance_km-b.distance_km:s.sort_by==='price'?a.dish.total_price-b.dish.total_price:s.sort_by==='eta'?a.dish.eta_minutes-b.dish.eta_minutes:s.sort_by==='recommended'&&s.sort_direction?a.dish.rating-b.dish.rating:0;
  return direction*primary||b.dish.rating-a.dish.rating||a.dish.eta_minutes-b.dish.eta_minutes||a.dish.total_price-b.dish.total_price||a.dish.dish_id.localeCompare(b.dish.dish_id);
 });
 const seen=new Set<string>();
 const selected=s.distinct_restaurants?results.filter(r=>{if(seen.has(r.restaurant_id))return false;seen.add(r.restaurant_id);return true}):results;
 // Report only verified city-wide closure, not speculative reasons for empty search.
 // Never include closed dishes as eligible results.
 let availability:{reason:'city_closed';next_opening_ist:string}|undefined;
 if(!selected.length||s.menu_only){
  const active=await db.restaurant.findMany({where:{city:user.city,isActive:true},select:{isActive:true,openingTime:true,closingTime:true}});
  if(active.length&&active.every(r=>!isOpen(r,now))){
   const local=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
   const minutes=(t:string)=>Number(t.slice(0,2))*60+Number(t.slice(3));
   const next=active.map(r=>({time:r.openingTime,wait:(minutes(r.openingTime)-minutes(local)+1440)%1440})).sort((a,b)=>a.wait-b.wait)[0];
   availability={reason:'city_closed',next_opening_ist:next.time};
  }
 }
 return {results:selected.slice(0,s.limit??12),total_matches:selected.length,coverage:undefined,...(availability?{availability}:{})};
}
export async function menu(user:User,id:string){const r=await db.restaurant.findFirst({where:{id,city:user.city},include:{dishes:true}});if(!r)fail('NOT_FOUND','Restaurant not found',404);const restaurant=r!;const km=haversine(user,restaurant);return {...clean(restaurant),is_open:isOpen(restaurant),deliverable:km<=restaurant.deliveryRadiusKm,dishes:restaurant.dishes.map(d=>{let eligible=true;let reason='';try{checkDish(user,d)}catch(e){eligible=false;reason=(e as DomainError).code}return {...dishView(d),eligible,reason,eta_minutes:eta(d.prepTimeMinutes,km)}})}}
export async function activeCart(tx:Tx,userId:string){return tx.cart.upsert({where:{userId},create:{userId},update:{},include})}
const budget=(u:User,c:Cart)=>Math.min(u.budgetPaise,c.maxBudgetPaise??Infinity);
export function summary(u:User,c:Cart,validate=false){
 const first=c.items[0]?.dish.restaurant;
 let subtotal=0,prep=0;
 for(const item of c.items){const d=item.dish;subtotal+=d.pricePaise*item.quantity;prep=Math.max(prep,d.prepTimeMinutes);if(validate){checkDish(u,d,c.requestDiet,c.excludedAllergens);if(d.restaurant.city!==u.city||!isOpen(d.restaurant))fail('RESTAURANT_CLOSED','Restaurant is closed or outside city');if(d.restaurantId!==first?.id)fail('MULTIPLE_RESTAURANTS','One restaurant per cart');if(haversine(u,d.restaurant)>d.restaurant.deliveryRadiusKm)fail('OUT_OF_RANGE','Restaurant is outside delivery range')}}
 const delivery=first?.deliveryFeePaise??0,total=subtotal+delivery,minutes=first?eta(prep,haversine(u,first)):0;
 if(validate){if(total>budget(u,c))fail('BUDGET_EXCEEDED','Total exceeds budget',400,{requested_total_paise:total,budget_paise:budget(u,c),excess_paise:total-budget(u,c)});if(c.maxEtaMinutes&&minutes>c.maxEtaMinutes)fail('ETA_EXCEEDED','Delivery estimate exceeds limit')}
 return {cart_id:c.id,version:c.version,items:c.items.map(i=>({cart_item_id:i.id,...dishView(i.dish),quantity:i.quantity,restaurant_id:i.dish.restaurantId,restaurant_name:i.dish.restaurant.name})),subtotal:money(subtotal),delivery_fee:money(delivery),total:money(total),total_paise:total,eta_minutes:minutes,budget:money(budget(u,c)),requires_high_value_approval:total>200000};
}
function fingerprint(u:User,c:Cart){return sha(JSON.stringify({user:[u.id,u.diet,u.allergens,u.budgetPaise,u.city,u.latitude,u.longitude,u.address],cart:c.id,version:c.version,items:c.items.map(i=>[i.dishId,i.quantity,i.dish.pricePaise,i.dish.diet,i.dish.jainFriendly,i.dish.allergens,i.dish.allergenDataComplete,i.dish.restaurant.deliveryFeePaise]).sort(),total:summary(u,c).total_paise}))}
export async function viewCart(userId:string){return atomic(async tx=>{const u=await tx.user.findUniqueOrThrow({where:{id:userId}});return summary(u,await activeCart(tx,userId))})}
function merge(c:Cart,extra:Constraints){
 return {maxBudgetPaise:extra.max_price===undefined?c.maxBudgetPaise:Math.min(c.maxBudgetPaise??Infinity,Math.round(extra.max_price*100)),maxEtaMinutes:extra.max_eta_minutes===undefined?c.maxEtaMinutes:Math.min(c.maxEtaMinutes??Infinity,extra.max_eta_minutes),requestDiet:extra.diet?(c.requestDiet&&c.requestDiet!==extra.diet? (c.requestDiet==='jain'||extra.diet==='jain'?'jain':c.requestDiet==='veg'||extra.diet==='veg'?'veg':c.requestDiet==='eggetarian'||extra.diet==='eggetarian'?'eggetarian':'nonveg'):extra.diet):c.requestDiet,excludedAllergens:normalizeAllergens([...c.excludedAllergens,...(extra.exclude_allergens??[])])} as const;
}
export async function mutateCart(userId:string,operation:{kind:'add'|'update'|'remove'|'replace';dish_id?:string;cart_item_id?:string;quantity?:number;expected_version?:number;spice_level?:string;max_dish_total_paise?:number},extra:Constraints={}){
 return atomic(async tx=>{
  const u=await tx.user.findUniqueOrThrow({where:{id:userId}}),c=await activeCart(tx,userId);
  if(operation.expected_version!==undefined&&operation.expected_version!==c.version)fail('CART_CHANGED','Your cart changed. Review the latest cart and try again.',409);
  const old=c.items.find(i=>i.id===operation.cart_item_id);
  if(operation.kind!=='add'&&!old)fail('NOT_FOUND','Cart item not found',404);
  if(operation.kind==='remove')await tx.cartItem.delete({where:{id:old!.id}});
  else if(operation.kind==='update')await tx.cartItem.update({where:{id:old!.id},data:{quantity:operation.quantity!}});
  else{
   const d=await tx.dish.findUnique({where:{id:operation.dish_id!},include:{restaurant:true}});if(!d)fail('NOT_FOUND','Dish not found',404);
   if(operation.spice_level&&d!.spiceLevel!==operation.spice_level&&!(operation.spice_level==='hot'&&d!.spiceLevel==='extra_hot'))fail('SPICE_CONFLICT','Dish conflicts with requested spice preference');
   const requested=operation.quantity??(operation.kind==='replace'?old!.quantity:1);
   assertDishQuote(operation.max_dish_total_paise,d!.pricePaise,requested,d!.restaurant.deliveryFeePaise);
   if(operation.kind==='replace')await tx.cartItem.delete({where:{id:old!.id}});
   const existing=await tx.cartItem.findUnique({where:{cartId_dishId:{cartId:c.id,dishId:d!.id}}});
   const qty=(existing?.quantity??0)+requested;
   if(qty>100)fail('INVALID_QUANTITY','Maximum quantity is 100');
   await tx.cartItem.upsert({where:{cartId_dishId:{cartId:c.id,dishId:d!.id}},create:{cartId:c.id,dishId:d!.id,quantity:qty},update:{quantity:qty}});
  }
  const updated=await tx.cart.update({where:{id:c.id},data:{version:{increment:1},...merge(c,extra)},include});
  if(!updated.items.length){const reset=await tx.cart.update({where:{id:c.id},data:{maxBudgetPaise:null,maxEtaMinutes:null,requestDiet:null,excludedAllergens:[]},include});return summary(u,reset)}
  return summary(u,updated,operation.kind!=='remove');
 });
}
// Reorder is an atomic, all-or-nothing restore of an owned historical order.
export async function reorder(userId:string,orderId:string){return atomic(async tx=>{
 const u=await tx.user.findUniqueOrThrow({where:{id:userId}}),c=await activeCart(tx,userId);
 const order=await tx.order.findFirst({where:{id:orderId,userId},include:{items:true}});
 if(!order)fail('NOT_FOUND','Order not found',404);
 const requested=new Map<string,number>();
 for(const item of order!.items)requested.set(item.dishId,(requested.get(item.dishId)??0)+item.quantity);
 if(!requested.size)fail('EMPTY_CART','This order has no items');
 if(c.items.length){
  if(c.items.length===requested.size&&c.items.every(i=>requested.get(i.dishId)===i.quantity))return summary(u,c,true);
  fail('CART_NOT_EMPTY','Your cart already contains other items. Review or remove them before reordering.',409);
 }
 const dishes=await tx.dish.findMany({where:{id:{in:[...requested.keys()]}}});
 if(dishes.length!==requested.size||dishes.some(d=>d.restaurantId!==order!.restaurantId))fail('DISH_UNAVAILABLE','Some dishes are no longer on the official menu. Browse the current catalogue.',409);
 if([...requested.values()].some(q=>q<1||q>100))fail('INVALID_QUANTITY','Maximum quantity is 100');
 await tx.cartItem.createMany({data:[...requested].map(([dishId,quantity])=>({cartId:c.id,dishId,quantity}))});
 const updated=await tx.cart.update({where:{id:c.id},data:{version:{increment:1}},include});
 return summary(u,updated,true);
})}
export async function preview(userId:string,extra:Constraints={}){return atomic(async tx=>{
 const u=await tx.user.findUniqueOrThrow({where:{id:userId}});let c=await activeCart(tx,userId);
 if(!c.items.length)fail('EMPTY_CART','Cart is empty');
 if(Object.keys(extra).length)c=await tx.cart.update({where:{id:c.id},data:{...merge(c,extra),version:{increment:1}},include});
 const s=summary(u,c,true);
 // A fresh ordinary preview supersedes older unconsumed previews, even
 // when the cart version is unchanged. Preserve payment-linked records so
 // the separately verified test-payment workflow can reconcile its receipt.
 await tx.confirmation.updateMany({where:{userId,cartId:c.id,usedAt:null,expiresAt:{gt:new Date()},payment:null},data:{expiresAt:new Date()}});
 const conf=await tx.confirmation.create({data:{userId,cartId:c.id,cartVersion:c.version,fingerprint:fingerprint(u,c),totalPaise:s.total_paise,expiresAt:new Date(Date.now()+5*60000)}});
 return {...s,confirmation_id:conf.id,expires_at:conf.expiresAt.toISOString(),approval_url:s.requires_high_value_approval?(process.env.PUBLIC_ORIGIN??'')+'/?approval='+conf.id:null}
})}
export async function confirmationDetails(userId:string,id:string){return readSnapshot(async tx=>{
 const conf=await tx.confirmation.findFirst({where:{id,userId,usedAt:null,expiresAt:{gt:new Date()}},include:{cart:{include}}});
 const u=await tx.user.findUniqueOrThrow({where:{id:userId}});
 if(!conf||conf.fingerprint!==fingerprint(u,conf.cart))fail('INVALID_CONFIRMATION','Invalid, expired or changed preview');
 return {...summary(u,conf!.cart,true),confirmation_id:conf!.id,expires_at:conf!.expiresAt.toISOString()};
})}
export async function approveHighValue(userId:string,id:string){return atomic(async tx=>{const conf=await tx.confirmation.findFirst({where:{id,userId,usedAt:null,expiresAt:{gt:new Date()}},include:{cart:{include}}});if(!conf)fail('INVALID_CONFIRMATION','Invalid confirmation');const u=await tx.user.findUniqueOrThrow({where:{id:userId}});if(conf!.fingerprint!==fingerprint(u,conf!.cart)||conf!.totalPaise<=200000)fail('INVALID_CONFIRMATION','Confirmation does not match current high value cart');await tx.confirmation.update({where:{id},data:{highValueApprovedAt:new Date()}});return {approved:true}})}
export async function place(userId:string,confirmationId:string,verifiedPaymentId?:string){return atomic(async tx=>{
 const u=await tx.user.findUniqueOrThrow({where:{id:userId}});const conf=await tx.confirmation.findFirst({where:{id:confirmationId,userId},include:{cart:{include}}});
 if(!conf||conf.usedAt||conf.expiresAt<=new Date()||conf.cartVersion!==conf.cart.version||conf.fingerprint!==fingerprint(u,conf.cart))fail('INVALID_CONFIRMATION','Confirmation invalid, expired, used or cart changed',409);
 const payment=await tx.payment.findUnique({where:{confirmationId}});
 if(verifiedPaymentId){if(!payment||payment.id!==verifiedPaymentId||payment.status!=='CAPTURED'||payment.amountPaise!==conf!.totalPaise)fail('PAYMENT_NOT_VERIFIED','Payment has not been verified',409)}
 else if(payment)fail('PAYMENT_CHECKOUT_STARTED','This preview has a Razorpay checkout. Finish it or generate a new preview.',409);
 const c=conf!.cart;const s=summary(u,c,true);if(!c.items.length)fail('EMPTY_CART','Cart is empty');if(s.requires_high_value_approval&&!conf!.highValueApprovedAt)fail('HIGH_VALUE_APPROVAL_REQUIRED','Additional user approval required',409);
 const claimed=await tx.confirmation.updateMany({where:{id:confirmationId,usedAt:null,expiresAt:{gt:new Date()}},data:{usedAt:new Date()}});if(claimed.count!==1)fail('INVALID_CONFIRMATION','Confirmation already consumed',409);
 const r=c.items[0].dish.restaurant;
 const order=await tx.order.create({data:{userId,confirmationId,paymentMethod:verifiedPaymentId?'RAZORPAY_TEST':'SIMULATED',restaurantId:r.id,restaurantName:r.name,totalPaise:s.total_paise,etaMinutes:s.eta_minutes,items:{create:c.items.map(i=>({dishId:i.dishId,name:i.dish.name,quantity:i.quantity,pricePaise:i.dish.pricePaise,diet:i.dish.diet,jainFriendly:i.dish.jainFriendly,allergens:i.dish.allergens}))},events:{create:{status:'PLACED'}}},include:{items:true,events:true}});
 if(verifiedPaymentId)await tx.payment.update({where:{id:verifiedPaymentId},data:{status:'PLACED'}});
 await tx.cartItem.deleteMany({where:{cartId:c.id}});await tx.cart.update({where:{id:c.id},data:{version:{increment:1},maxBudgetPaise:null,maxEtaMinutes:null,requestDiet:null,excludedAllergens:[]}});
 return orderView(order);
})}
const statuses=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'] as const;
const thresholds=deliveryThresholds;
type OrderRecord=Prisma.OrderGetPayload<{include:{items:true;events:true}}>;
const orderView=(o:OrderRecord)=>({order_id:o.id,status:o.status,payment_method:o.paymentMethod,restaurant_name:o.restaurantName,total:money(o.totalPaise),eta_minutes:o.etaMinutes,created_at:o.createdAt.toISOString(),tracking_simulation:trackingSimulation(o.status,o.createdAt),items:o.items.map(i=>({dish_id:i.dishId,name:i.name,quantity:i.quantity,price:money(i.pricePaise),diet:i.diet,jain_friendly:i.jainFriendly,allergens:i.allergens})),events:o.events.sort((a,b)=>a.createdAt.getTime()-b.createdAt.getTime()).map(e=>({status:e.status,at:e.createdAt.toISOString()}))});
async function progress(tx:Tx,userId:string,id:string){let o=await tx.order.findFirst({where:{id,userId},include:{items:true,events:true}});if(!o)fail('NOT_FOUND','Order not found',404);if(o!.status==='CANCELLED'||o!.status==='DELIVERED'||!needsProgress(o!.status,o!.createdAt))return o!;const secs=(Date.now()-o!.createdAt.getTime())/1000;let idx=statuses.indexOf(o!.status);while(idx<4&&secs>=thresholds[idx+1]){idx++;await tx.orderEvent.upsert({where:{orderId_status:{orderId:id,status:statuses[idx]}},create:{orderId:id,status:statuses[idx],createdAt:new Date(o!.createdAt.getTime()+thresholds[idx]*1000)},update:{}});await tx.order.update({where:{id},data:{status:statuses[idx]}})}return tx.order.findUniqueOrThrow({where:{id},include:{items:true,events:true}})}
async function currentOrAdvance(o:OrderRecord){return needsProgress(o.status,o.createdAt)?atomic(async tx=>orderView(await progress(tx,o.userId,o.id))):orderView(o)}
export async function track(userId:string,id:string){
 const o=await readSnapshot(tx=>tx.order.findFirst({where:{id,userId},include:{items:true,events:true}}));
 if(!o)return fail('NOT_FOUND','Order not found',404);
 return currentOrAdvance(o);
}
export async function cancel(userId:string,id:string){return atomic(async tx=>{const o=await progress(tx,userId,id);if(o.status==='CANCELLED')return orderView(o);if(o.status!=='PLACED'&&o.status!=='ACCEPTED')fail('CANCELLATION_NOT_ALLOWED','Order can no longer be cancelled',409);return orderView(await tx.order.update({where:{id},data:{status:'CANCELLED',events:{create:{status:'CANCELLED'}}},include:{items:true,events:true}}))})}
export async function orders(userId:string){
 const rows=await readSnapshot(tx=>tx.order.findMany({where:{userId},include:{items:true,events:true},orderBy:{createdAt:'desc'},take:30}));
 return Promise.all(rows.map(currentOrAdvance));
}
export async function simulate(){
 const now=Date.now();
 const rows=await db.order.findMany({where:{OR:statuses.slice(0,4).map((status,i)=>({status,createdAt:{lte:new Date(now-thresholds[i+1]*1000)}}))},select:{id:true,userId:true},orderBy:{createdAt:'asc'},take:100});
 for(const o of rows)await atomic(tx=>progress(tx,o.userId,o.id));
}

// Apply an explicitly chosen meal quote to an empty, unchanged cart. Every
// item and the complete bill are validated atomically using the normal policy.
export async function addMeal(userId:string,request:{items:{dish_id:string;quantity:number}[];expected_version:number;expected_total_paise:number;expected_eta_minutes:number},extra:Constraints={}){
 return atomic(async tx=>{
  const u=await tx.user.findUniqueOrThrow({where:{id:userId}}),c=await activeCart(tx,userId);
  if(c.version!==request.expected_version||c.items.length)fail('CART_CHANGED','Cart changed; request a fresh meal plan.',409);
  const ids=request.items.map(i=>i.dish_id);
  if(!ids.length||ids.length>3||new Set(ids).size!==ids.length||request.items.some(i=>!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>6))fail('INVALID_INPUT','Invalid meal items');
  const dishes=await tx.dish.findMany({where:{id:{in:ids}}});
  if(dishes.length!==ids.length)fail('DISH_UNAVAILABLE','A meal item is unavailable');
  await tx.cartItem.createMany({data:request.items.map(i=>({cartId:c.id,dishId:i.dish_id,quantity:i.quantity}))});
  const updated=await tx.cart.update({where:{id:c.id},data:{version:{increment:1},...merge(c,extra)},include});
  const s=summary(u,updated,true);
  if(s.total_paise!==request.expected_total_paise||s.eta_minutes!==request.expected_eta_minutes)fail('QUOTE_CHANGED','Price or ETA changed; request a fresh meal plan.',409);
  return s;
 });
}

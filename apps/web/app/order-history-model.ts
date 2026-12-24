export const orderStages=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'] as const;
export type HistoryOrder={order_id:string;status:string;created_at:string;restaurant_name:string;total:number;items?:{dish_id:string;name:string;quantity:number;price:number}[];events?:{status:string;at:string}[];tracking_simulation?:{observed_at:string}};
export type OrderFilter='all'|'active'|'delivered'|'cancelled';
export type OrderSort='newest'|'oldest'|'highest';
export const isActiveOrder=(status:string)=>!['DELIVERED','CANCELLED'].includes(status);
export const canCancelOrder=(status:string)=>['PLACED','ACCEPTED'].includes(status);
export const labelOrder=(status:string)=>status.toLowerCase().replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
export const orderDate=(value:string)=>new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'});
// A poll or delayed stream snapshot cannot roll back observed progress.
export function newerOrder<T extends HistoryOrder>(previous:T,incoming:T):T{
 if(previous.order_id!==incoming.order_id)return incoming;
 if(!isActiveOrder(previous.status)&&previous.status!==incoming.status)return previous;
 if(incoming.status==='CANCELLED')return incoming;
 const rank=(status:string)=>orderStages.indexOf(status as typeof orderStages[number]);
 if(rank(incoming.status)<rank(previous.status))return previous;
 if(incoming.status===previous.status){
  const observed=(o:T)=>Date.parse(o.tracking_simulation?.observed_at??o.events?.at(-1)?.at??o.created_at);
  if(observed(previous)>observed(incoming))return previous;
 }
 return incoming;
}
export function uniqueOrders<T extends HistoryOrder>(orders:T[],tracked?:T|null):T[]{
 const map=new Map<string,T>();for(const o of orders){const prior=map.get(o.order_id);map.set(o.order_id,prior?newerOrder(prior,o):o)}
 if(tracked&&map.has(tracked.order_id))map.set(tracked.order_id,newerOrder(map.get(tracked.order_id)!,tracked));
 return [...map.values()];
}
export function selectOrders<T extends HistoryOrder>(orders:T[],filter:OrderFilter,query:string,sort:OrderSort):T[]{
 const terms=query.trim().toLowerCase().replace(/^#/,'').split(/\s+/).filter(Boolean);
 return orders.filter(o=>{
  if(filter!=='all'&&(filter==='active'?!isActiveOrder(o.status):o.status!==filter.toUpperCase()))return false;
  const hay=[o.order_id,o.restaurant_name,...(o.items??[]).map(i=>i.name)].join(' ').toLowerCase();
  return terms.every(t=>hay.includes(t));
 }).sort((a,b)=>sort==='highest'?b.total-a.total||Date.parse(b.created_at)-Date.parse(a.created_at):sort==='oldest'?Date.parse(a.created_at)-Date.parse(b.created_at):Date.parse(b.created_at)-Date.parse(a.created_at));
}
export function orderBill(order:HistoryOrder){
 const subtotal=Math.round((order.items??[]).reduce((sum,i)=>sum+i.quantity*i.price,0)*100)/100;
 return {subtotal,other:Math.round((order.total-subtotal)*100)/100,total:order.total,portions:(order.items??[]).reduce((sum,i)=>sum+i.quantity,0)};
}

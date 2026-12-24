import {Prisma,User} from '@prisma/client';
import {atomic} from './db';
import {activeCart,summary,search} from './commerce';
import {checkDish,fail,haversine,isOpen} from './policy';
const include={items:{include:{user:true}},owner:true} as const;
type Group=Prisma.GroupCartGetPayload<{include:typeof include}>;
type Tx=Prisma.TransactionClient;
async function load(tx:Tx,id:string,actor:User){
 const group=await tx.groupCart.findUnique({where:{id},include});
 if(!group||group.city!==actor.city||group.expiresAt<=new Date())fail('GROUP_NOT_FOUND','Invite is invalid, expired or outside your city',404);
 return group!;
}
function open(g:Group){if(g.importedAt)fail('GROUP_CLOSED','This shared cart has already been transferred to checkout',409)}
async function state(tx:Tx,g:Group,actor:User,validate=false){
 const dishes=await tx.dish.findMany({where:{id:{in:g.items.map(i=>i.dishId)}},include:{restaurant:true}}),map=new Map(dishes.map(d=>[d.id,d]));
 let subtotal=0,fee=0,restaurantId:string|undefined;const personal=new Map<string,number>();const quantities=new Map<string,number>();
 const items=g.items.map(i=>{
  const d=map.get(i.dishId);if(!d){if(validate)fail('DISH_UNAVAILABLE','A contributed dish is no longer available');return {contribution_id:i.id,dish_id:i.dishId,name:'Unavailable item',quantity:i.quantity,own:i.userId===actor.id,price:0,restaurant_name:''}}
  if(validate){checkDish(g.owner,d);checkDish(i.user,d);if(i.user.city!==g.city||g.owner.city!==g.city||d.restaurant.city!==g.city||!isOpen(d.restaurant)||haversine(g.owner,d.restaurant)>d.restaurant.deliveryRadiusKm)fail('RESTAURANT_CLOSED','Restaurant is unavailable for the group host');if(restaurantId&&restaurantId!==d.restaurantId)fail('MULTIPLE_RESTAURANTS','Choose dishes from one restaurant');}
  restaurantId=d.restaurantId;fee=d.restaurant.deliveryFeePaise;subtotal+=d.pricePaise*i.quantity;personal.set(i.userId,(personal.get(i.userId)??0)+d.pricePaise*i.quantity);quantities.set(d.id,(quantities.get(d.id)??0)+i.quantity);
  if(validate&&(personal.get(i.userId)!>i.user.budgetPaise||quantities.get(d.id)!>100))fail('BUDGET_EXCEEDED','Participant budget or quantity limit exceeded');
  return {contribution_id:i.id,dish_id:d.id,name:d.name,quantity:i.quantity,own:i.userId===actor.id,price:d.pricePaise/100,restaurant_name:d.restaurant.name};
 });
 if(validate&&subtotal+fee>g.owner.budgetPaise)fail('BUDGET_EXCEEDED','Group total exceeds host budget');
 return {id:g.id,owner:g.ownerId===actor.id,closed:!!g.importedAt,city:g.city,expires_at:g.expiresAt,restaurant_id:restaurantId,items,contributors:new Set(g.items.map(i=>i.userId)).size,subtotal:subtotal/100,own_subtotal:(personal.get(actor.id)??0)/100,...(g.ownerId===actor.id?{host_budget:g.owner.budgetPaise/100}:{}),total:(subtotal+fee)/100,delivery_fee:fee/100};
}
export async function createGroup(actor:User){return atomic(async tx=>{if(await tx.groupCart.count({where:{ownerId:actor.id,importedAt:null,expiresAt:{gt:new Date()}}})>=5)fail('GROUP_LIMIT','You already have five active shared carts',429);const g=await tx.groupCart.create({data:{ownerId:actor.id,city:actor.city,expiresAt:new Date(Date.now()+86400000)},include});return state(tx,g,actor)})}
export async function getGroup(actor:User,id:string){return atomic(async tx=>state(tx,await load(tx,id,actor),actor))}
export async function groupSearch(actor:User,id:string,query?:string){
 // Browse against the host's delivery location and both dietary profiles.
 // Search is advisory; contribution and transfer still validate in transactions.
 const {g,view}=await atomic(async tx=>{const g=await load(tx,id,actor);return {g,view:await state(tx,g,actor)}});
 if(view.closed)return {results:[],total_matches:0,reason:'group_closed' as const};
 if(g.owner.city!==g.city)return {results:[],total_matches:0,reason:'host_location_changed' as const};
 const hostRemaining=g.owner.budgetPaise-Math.round(view.total*100);
 const ownRemaining=actor.budgetPaise-Math.round(view.own_subtotal*100);
 if(hostRemaining<=0||ownRemaining<=0)return {results:[],total_matches:0,reason:'budget_exhausted' as const};
 // Existing restaurant fee is already included in group total. Search uses
 // an inclusive one-dish price, so add the paid-once fee back to the limit.
 const found=await search(g.owner,{query,restaurant_id:view.restaurant_id,diet:actor.diet,exclude_allergens:actor.allergens,max_price:(hostRemaining+Math.round(view.delivery_fee*100))/100,limit:500});
 const eligible=found.results.filter(r=>Math.round(r.dish.price*100)<=ownRemaining);
 return {...found,results:eligible.slice(0,30),total_matches:eligible.length};
}
export async function contribute(actor:User,id:string,dishId:string,quantity:number){return atomic(async tx=>{const g=await load(tx,id,actor);open(g);const key={groupId_userId_dishId:{groupId:id,userId:actor.id,dishId}};if(quantity===0)await tx.groupCartItem.deleteMany({where:{groupId:id,userId:actor.id,dishId}});else{if(!await tx.dish.findUnique({where:{id:dishId}}))fail('NOT_FOUND','Dish not found');if(g.items.length>=100&&!g.items.some(i=>i.userId===actor.id&&i.dishId===dishId))fail('GROUP_LIMIT','Group has too many items');await tx.groupCartItem.upsert({where:key,create:{groupId:id,userId:actor.id,dishId,quantity},update:{quantity}})}return state(tx,await load(tx,id,actor),actor,quantity>0)})}
export async function importGroup(actor:User,id:string){return atomic(async tx=>{const g=await load(tx,id,actor);if(g.ownerId!==actor.id)fail('FORBIDDEN','Only host can transfer group cart',403);open(g);await state(tx,g,actor,true);if(!g.items.length)fail('EMPTY_CART','Group cart is empty');const u=await tx.user.findUniqueOrThrow({where:{id:actor.id}}),c=await activeCart(tx,u.id);if(c.items.length)fail('CART_NOT_EMPTY','Clear your personal cart before transferring the group',409);const items=new Map<string,number>();for(const i of g.items)items.set(i.dishId,(items.get(i.dishId)??0)+i.quantity);await tx.cartItem.createMany({data:[...items].map(([dishId,quantity])=>({cartId:c.id,dishId,quantity}))});await tx.cart.update({where:{id:c.id},data:{version:{increment:1}}});const checked=summary(u,await activeCart(tx,u.id),true);await tx.groupCart.update({where:{id},data:{importedAt:new Date()}});return checked})}

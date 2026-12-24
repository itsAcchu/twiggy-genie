import {z} from 'zod';
import {User,Prisma} from '@prisma/client';
import {db} from './db';
import {checkDish,DomainError,eta,haversine,isOpen,fail,catalogueNow} from './policy';

export const catalogQuery=z.object({
 query:z.string().trim().max(120).optional(),
 diet:z.enum(['all','veg','nonveg','eggetarian','jain']).default('all'),
 cuisine:z.string().max(80).optional(),
 spice_level:z.enum(['mild','medium','hot','extra_hot']).optional(),
 max_price:z.coerce.number().positive().max(100000).optional(),
 max_eta_minutes:z.coerce.number().int().positive().max(180).optional(),
 min_rating:z.coerce.number().min(0).max(5).optional(),
 eligible_only:z.enum(['true','false']).default('false'),
 group_duplicates:z.enum(['true','false']).default('false'),
 sort:z.enum(['recommended','price_asc','price_desc','eta','rating']).default('recommended'),
 page:z.coerce.number().int().min(1).max(1000).default(1),
 limit:z.coerce.number().int().min(1).max(48).default(18),
});
type Query=z.infer<typeof catalogQuery>;

type DishWithRestaurant=Prisma.DishGetPayload<{include:{restaurant:true}}>;
function catalogRow(user:User,d:DishWithRestaurant,meta:{km:number;open:boolean}){
 const r=d.restaurant;
 const total=(d.pricePaise+r.deliveryFeePaise)/100;
  let reason:string|null=null,reason_detail:string|null=null;
  try{checkDish(user,d)}catch(e){if(!(e instanceof DomainError))throw e;reason=e.code;if(e.code==='ALLERGEN_CONFLICT')reason_detail=e.message}
  if(!reason&&!meta.open)reason='RESTAURANT_CLOSED';
  if(!reason&&meta.km>r.deliveryRadiusKm)reason='OUT_OF_RANGE';
  if(!reason&&Math.round(total*100)>user.budgetPaise)reason='BUDGET_EXCEEDED';
  return {dish_id:d.id,name:d.name,cuisine:d.cuisine,diet:d.diet,jain_friendly:d.jainFriendly,spice_level:d.spiceLevel,
   allergens:d.allergens,allergen_data_complete:d.allergenDataComplete,price:d.pricePaise/100,
   rating:d.rating,eta_minutes:eta(d.prepTimeMinutes,meta.km),delivery_fee:r.deliveryFeePaise/100,total_price:total,
   restaurant_id:r.id,restaurant_name:r.name,eligible:reason===null,reason,reason_detail};
}
export async function dishDetails(user:User,id:string){
 const d=await db.dish.findFirst({where:{id,restaurant:{city:user.city}},include:{restaurant:true}});
 if(!d)return fail('NOT_FOUND','Dish not found',404);
 const r=d.restaurant,meta={km:haversine(user,r),open:isOpen(r)};
 return {...catalogRow(user,d,meta),ingredients:d.ingredients,prep_time_minutes:d.prepTimeMinutes,restaurant_locality:r.locality,restaurant_rating:r.rating,is_open:meta.open,distance_km:+meta.km.toFixed(2)};
}
// Browsing is separate from ordering: all local dishes are visible, but only
// eligible ones can be added. The commerce transaction revalidates every add.
export async function browseCatalog(user:User,q:Query){
 const rows=await db.dish.findMany({where:{restaurant:{city:user.city}},include:{restaurant:true}});
 const cuisineOptions=[...new Set(rows.map(d=>d.cuisine))].sort();
 const now=catalogueNow();
 const restaurantMeta=new Map<string,{km:number;open:boolean}>();
 const data=rows.map(d=>{
  const r=d.restaurant;
  let meta=restaurantMeta.get(r.id);if(!meta){meta={km:haversine(user,r),open:isOpen(r,now)};restaurantMeta.set(r.id,meta)}
  return catalogRow(user,d,meta);
 });
 const terms=(q.query??'').toLowerCase().split(/\s+/).filter(Boolean);
 const results=data.filter(d=>
  terms.every(t=>(d.name+' '+d.cuisine+' '+d.restaurant_name).toLowerCase().includes(t))&&
  (q.diet==='all'||(q.diet==='jain'?d.diet==='veg'&&d.jain_friendly:d.diet===q.diet))&&
  (!q.cuisine||d.cuisine===q.cuisine)&&(!q.spice_level||d.spice_level===q.spice_level)&&
  (q.max_price===undefined||d.total_price<=q.max_price)&&(q.max_eta_minutes===undefined||d.eta_minutes<=q.max_eta_minutes)&&
  (q.min_rating===undefined||d.rating>=q.min_rating)&&(q.eligible_only!=='true'||d.eligible));
 results.sort((a,b)=>{
  const by=q.sort==='price_asc'?a.total_price-b.total_price:q.sort==='price_desc'?b.total_price-a.total_price:q.sort==='eta'?a.eta_minutes-b.eta_minutes:q.sort==='rating'?b.rating-a.rating:Number(b.eligible)-Number(a.eligible)||b.rating-a.rating||a.eta_minutes-b.eta_minutes;
  return by||a.dish_id.localeCompare(b.dish_id);
 });
 // Retain each official ID but collapse same-name/same-restaurant cards before pagination.
 const groups=new Map<string,typeof results>();
 if(q.group_duplicates==='true')for(const row of results){const key=row.restaurant_id+'\0'+row.name.toLowerCase().trim();const items=groups.get(key);if(items)items.push(row);else groups.set(key,[row])}
 const cards=q.group_duplicates==='true'?[...groups.values()].map(variants=>({...variants[0],variants})):results;
 return {city:user.city,city_dishes:data.length,city_restaurants:restaurantMeta.size,cuisines:cuisineOptions,total_matches:cards.length,matching_menu_rows:results.length,page:q.page,limit:q.limit,
  results:cards.slice((q.page-1)*q.limit,q.page*q.limit)};
}

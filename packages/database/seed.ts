import {PrismaClient,Diet} from '@prisma/client';
import {normalizeOfficial} from '../../datasets/scripts/normalize.mjs';
const db=new PrismaClient();
async function main(){
 const {restaurants,dishes}=normalizeOfficial();
 const restaurantData=restaurants.map((r:any)=>({id:r.id,name:r.name,city:r.city,locality:r.locality,latitude:r.latitude,longitude:r.longitude,cuisines:r.cuisines,rating:r.rating,ratingCount:r.rating_count,openingTime:r.opening_time,closingTime:r.closing_time,deliveryRadiusKm:r.delivery_radius_km,deliveryFeePaise:r.delivery_fee_paise,isActive:r.is_active,description:r.description}));
 const dishData=dishes.map((d:any)=>({id:d.id,restaurantId:d.restaurant_id,name:d.name,description:d.description,cuisine:d.cuisine,diet:d.diet as Diet,jainFriendly:d.jain_friendly,spiceLevel:d.spice_level,ingredients:d.ingredients,allergens:d.allergens,allergenDataComplete:d.allergen_data_complete,pricePaise:d.price_paise,prepTimeMinutes:d.prep_time_minutes,rating:d.rating,isAvailable:d.is_available}));
 const rids=restaurantData.map((r:any)=>r.id) as string[],dids=dishData.map((d:any)=>d.id) as string[];
 await db.$transaction(async tx=>{
  const legacy=await tx.cartItem.findMany({where:{dishId:{notIn:dids}},select:{cartId:true}});
  const affected=[...new Set(legacy.map(i=>i.cartId))];
  if(affected.length){
   // Orders contain immutable item snapshots and do not reference catalogue rows.
   // Remove only obsolete live-cart entries; invalidate affected checkout previews.
   await tx.cartItem.deleteMany({where:{dishId:{notIn:dids}}});
   const carts=await tx.cart.findMany({where:{id:{in:affected}},include:{_count:{select:{items:true}}}});
   for(const c of carts)await tx.cart.update({where:{id:c.id},data:{version:{increment:1},...(c._count.items===0?{maxBudgetPaise:null,maxEtaMinutes:null,requestDiet:null,excludedAllergens:[]}: {})}});
   await tx.conversation.updateMany({where:{userId:{in:carts.map(c=>c.userId)}},data:{pendingConfirmationId:null,highValueFirstApproved:false}});
  }
  await tx.dish.deleteMany({where:{id:{notIn:dids}}});
  await tx.restaurant.deleteMany({where:{id:{notIn:rids}}});
  // Idempotent bulk inserts; FORCE_SEED updates existing rows if a revised data mapping is deployed.
  await tx.restaurant.createMany({data:restaurantData,skipDuplicates:true});
  await tx.dish.createMany({data:dishData,skipDuplicates:true});
  if(process.env.FORCE_SEED==='1'){
   for(const data of restaurantData)await tx.restaurant.update({where:{id:data.id},data});
   for(const data of dishData)await tx.dish.update({where:{id:data.id},data});
  }
 },{timeout:120000});
 console.log('Seeded official catalogue:',await db.restaurant.count(),'restaurants',await db.dish.count(),'dishes');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.$disconnect());

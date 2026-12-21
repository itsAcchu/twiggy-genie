// Run only against a disposable database after migrations and initial seed.
import {PrismaClient} from '@prisma/client';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const db=new PrismaClient();
async function main(){
 const key='legacy-'+randomUUID(),email=key+'@eval.invalid';
 const user=await db.user.create({data:{email,diet:'veg',allergens:[],city:'Bengaluru',address:'test',latitude:12.97,longitude:77.59,budgetPaise:50000,isEval:true}});
 try{
 const r=await db.restaurant.create({data:{id:key,name:'Legacy fixture',city:'Bengaluru',locality:'test',latitude:12.97,longitude:77.59,cuisines:['test'],rating:4,ratingCount:1,openingTime:'00:00',closingTime:'00:00',deliveryRadiusKm:10,deliveryFeePaise:2000,isActive:true,description:'legacy test'}});
 const d=await db.dish.create({data:{id:key,restaurantId:r.id,name:'Legacy dish',description:'test',cuisine:'test',diet:'veg',jainFriendly:false,spiceLevel:'mild',ingredients:[],allergens:[],allergenDataComplete:true,pricePaise:10000,prepTimeMinutes:10,rating:4,isAvailable:true}});
 const cart=await db.cart.create({data:{userId:user.id,version:1,maxBudgetPaise:50000,items:{create:{dishId:d.id,quantity:1}}}});
 const old=await db.confirmation.create({data:{userId:user.id,cartId:cart.id,cartVersion:1,fingerprint:'test',totalPaise:12000,expiresAt:new Date(Date.now()+300000),usedAt:new Date()}});
 const pending=await db.confirmation.create({data:{userId:user.id,cartId:cart.id,cartVersion:1,fingerprint:'test',totalPaise:12000,expiresAt:new Date(Date.now()+300000)}});
 await db.conversation.create({data:{userId:user.id,pendingConfirmationId:pending.id}});
 const order=await db.order.create({data:{userId:user.id,confirmationId:old.id,restaurantId:r.id,restaurantName:r.name,totalPaise:12000,etaMinutes:15,items:{create:{dishId:d.id,name:d.name,quantity:1,pricePaise:10000,diet:'veg',jainFriendly:false,allergens:[]}},events:{create:{status:'PLACED'}}}});
 for(let n=0;n<2;n++){
 const seed=spawnSync(process.execPath,['--import','tsx','packages/database/seed.ts'],{encoding:'utf8'});assert.equal(seed.status,0,seed.stderr);assert.equal(await db.restaurant.count(),120);assert.equal(await db.dish.count(),3000);
 }
 const after=await db.cart.findUniqueOrThrow({where:{id:cart.id},include:{items:true}});assert.equal(after.items.length,0);assert.equal(after.version,2);assert.equal(after.maxBudgetPaise,null);
 assert.equal((await db.conversation.findFirstOrThrow({where:{userId:user.id}})).pendingConfirmationId,null);
 assert.equal((await db.confirmation.findUniqueOrThrow({where:{id:pending.id}})).cartVersion,1);
 assert.equal((await db.order.findUniqueOrThrow({where:{id:order.id},include:{items:true}})).items[0].dishId,key);
 assert(await db.user.findUnique({where:{id:user.id}}));assert(await db.dish.findUnique({where:{id:'D0001'}}));assert.equal(await db.dish.findUnique({where:{id:key}}),null);
 console.log('PASS: legacy catalogue removed, affected cart cleared and invalidated, user and historical order preserved, repeat seed idempotent');
 }finally{await db.order.deleteMany({where:{userId:user.id}});await db.user.delete({where:{id:user.id}});await db.dish.deleteMany({where:{id:key}});await db.restaurant.deleteMany({where:{id:key}})}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.$disconnect());

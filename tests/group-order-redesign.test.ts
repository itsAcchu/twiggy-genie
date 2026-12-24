import test from 'node:test';
import assert from 'node:assert/strict';
import {parseGroupInvite,groupPortions} from '../packages/guide/group-order';
import {normalizeAllergens} from '../apps/backend/src/policy';
const testId='c119070e-8e9a-470a-b372-446c6c4ce3a8';
test('private group invite parser accepts link or ID without navigating to external URLs',()=>{
 assert.equal(parseGroupInvite(testId.toUpperCase()),testId);
 assert.equal(parseGroupInvite('https://example.invalid/?group='+testId),testId);
 assert.equal(parseGroupInvite('/?group='+testId),testId);
 assert.equal(parseGroupInvite('https://example.invalid/?group=malformed'),null);
 assert.equal(parseGroupInvite('javascript:alert(1)?group='+testId),null);
 assert.equal(parseGroupInvite(''),null);
});
test('group portion totals distinguish own contributions from friends',()=>{
 const base={id:testId,owner:true,closed:false,city:'Bengaluru',expires_at:'2026-12-23T00:00:00Z',total:320,subtotal:300,own_subtotal:100,contributors:2,delivery_fee:20};
 const item={dish_id:'D1',name:'Food',price:100,restaurant_name:'Restaurant'};
 assert.deepEqual(groupPortions({...base,items:[{...item,contribution_id:'a',quantity:1,own:true},{...item,contribution_id:'b',quantity:2,own:false}]}),{all:3,own:1});
});
const base=process.env.TEST_BASE_URL;
test('shared menu respects both profiles, host budget and stable anonymous contribution rows',{skip:!base},async()=>{
 async function token(profile:object){const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Bengaluru',budget:1000,diet:'veg',allergens:[],...profile})});assert(r.ok);return (await r.json()).token as string}
 async function req(path:string,t:string,body?:object){const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()}}
 const host=await token({allergens:['dairy'],budget:1000}),guest=await token({diet:'nonveg',allergens:['peanuts'],budget:500});
 const created=(await req('/api/groups',host,{})).data,path='/api/groups/'+created.id;
 assert.equal(created.contributors,0);assert.equal(created.host_budget,1000);assert.equal(created.subtotal,0);
 const publicView=(await req(path,guest)).data;assert.equal(publicView.owner,false);assert.equal(publicView.host_budget,undefined);
 const found=(await req(path+'/search',guest)).data;assert(found.results.length>0);
 for(const r of found.results){assert.equal(r.dish.diet,'veg');assert(r.dish.allergen_data_complete);assert(!normalizeAllergens(r.dish.allergens).some(x=>x==='peanuts'||x==='milk'));assert(r.dish.price<=500);assert(r.dish.total_price<=1000)}
 const dish=found.results[0].dish.dish_id;const contribution=await req(path+'/items',guest,{dish_id:dish,quantity:1});assert.equal(contribution.status,201);assert.equal(contribution.data.contributors,1);assert.equal(contribution.data.own_subtotal,found.results[0].dish.price);
 const id=contribution.data.items[0].contribution_id,hostView=(await req(path,host)).data;assert.equal(hostView.items[0].contribution_id,id);assert.equal(hostView.items[0].own,false);assert.equal(hostView.own_subtotal,0);assert.equal(hostView.total,hostView.subtotal+hostView.delivery_fee);
 const next=(await req(path+'/search',guest)).data;for(const r of next.results){assert.equal(r.restaurant_id,hostView.restaurant_id);assert(r.dish.price<=500-contribution.data.own_subtotal);assert(r.dish.price<=1000-hostView.total)}
 assert.equal((await req('/api/cart',guest)).data.items.length,0);
 assert.equal((await req(path+'/import',guest,{})).status,403);
 assert.equal((await req(path+'/import',host,{})).status,201);
 const finished=(await req(path,guest)).data;assert.equal(finished.closed,true);assert.equal((await req(path+'/items',guest,{dish_id:dish,quantity:0})).status,409);
 assert.equal((await req('/api/orders',host)).data.length,0);assert.equal((await req('/api/orders',guest)).data.length,0);
});

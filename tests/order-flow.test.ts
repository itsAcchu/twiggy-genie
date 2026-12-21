import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simpleOrderIntent,runSimpleOrder} from '../apps/backend/src/order-flow';

const prompt="Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian.";
test('delegated intent only accepts recognized constraints',()=>{
 assert.deepEqual(simpleOrderIntent(prompt),{kind:'select',spice:'hot'});
 assert.equal(simpleOrderIntent('Order something spicy without coconut'),null);
 assert.equal(simpleOrderIntent('Order something spicy Chinese'),null);
 assert.equal(simpleOrderIntent('Order something spicy under ₹0'),null);
 assert.deepEqual(simpleOrderIntent('Make it two'),{kind:'quantity',quantity:2});
});
function fixture(existing=false){
 const calls:{name:string;args:Record<string,unknown>}[]=[];
 const dish={dish_id:'hot',name:'Hot dish',quantity:1,spice_level:'extra_hot',price:100,restaurant_name:'Kitchen',cart_item_id:'item'};
 let cart={items:existing?[dish]:[] as typeof dish[],budget:300,total:existing?120:0,eta_minutes:20};
 const call=async(name:string,args:Record<string,unknown>)=>{
  calls.push({name,args});
  if(name==='view_cart')return cart;
  if(name==='search_restaurants')return {results:[{dish:{dish_id:args.spice_level==='hot'?'hot':'medium',spice_level:args.spice_level==='hot'?'extra_hot':'medium',price:100,total_price:120}}]};
  if(name==='add_to_cart'||name==='replace_cart_item'){
   cart={...cart,items:[{...dish,dish_id:String(args.dish_id),spice_level:args.dish_id==='hot'?'extra_hot':'medium'}],total:120};return cart;
  }
  if(name==='update_cart'){cart={...cart,items:[{...cart.items[0],quantity:Number(args.quantity)}],total:220};return cart}
  if(name==='preview_order')return {...cart,confirmation_id:'preview'};
  throw Error('Unexpected tool '+name);
 };
 return {calls,call};
}
test('delegated ordering adds one item and previews, never places',async()=>{
 const f=fixture();const result=await runSimpleOrder(prompt,undefined,f.call);
 assert.equal(result?.preview?.confirmation_id,'preview');assert.match(result!.text,/₹120/);
 assert.deepEqual(f.calls.map(c=>c.name),['view_cart','search_restaurants','add_to_cart','preview_order']);
});
test('less spicy replaces existing item and previews; quantity edit preserves item',async()=>{
 const f=fixture(true);const result=await runSimpleOrder('Make it less spicy',prompt,f.call);
 assert.equal(result?.preview?.items[0].spice_level,'medium');
 assert.deepEqual(f.calls.map(c=>c.name),['view_cart','search_restaurants','replace_cart_item','preview_order']);
 const change=await runSimpleOrder('Make it two','Make it less spicy',f.call);
 assert.equal(change?.preview?.items[0].quantity,2);
});
test('empty cart recovery only follows a delegated spicy order',async()=>{
 const f=fixture();const result=await runSimpleOrder('Make it less spicy',prompt,f.call);
 assert.equal(result?.preview?.items[0].spice_level,'medium');
 const g=fixture();const question=await runSimpleOrder('Make it less spicy',undefined,g.call);
 assert.equal(question?.preview,undefined);assert.deepEqual(g.calls.map(x=>x.name),['view_cart']);
});
test('no match and failed mutation never issue a preview',async()=>{
 const f=fixture();for(const failed of ['search_restaurants','add_to_cart']){
  const result=await runSimpleOrder(prompt,undefined,(name,args)=>name===failed?Promise.resolve({error:true}):f.call(name,args));
  assert.equal(result?.preview,undefined);
 }
 assert(!f.calls.some(x=>x.name==='preview_order'));
});

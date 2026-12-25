import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogSelection,runCatalogRequest} from '../apps/backend/src/catalog-order';
test('structured order parser recognizes explicit quantity, category and name',()=>{
 assert.deepEqual(catalogSelection('chicken biryani for two'),{query:'chicken biryani',nameMatch:'chicken biryani',quantity:2});
 assert.deepEqual(catalogSelection('Chinese food, I am allergic to soy'),{quantity:1,cuisine:'chinese'});
 assert.equal(catalogSelection('Swap the paneer for something less spicy'),null);
 assert.equal(catalogSelection('order something with coconut'),null);
});
test('ambiguity does not mutate; fuzzy search cannot substitute a different dish',async()=>{
 const calls:string[]=[];
 const call=async(name:string,args:any)=>{calls.push(name);if(name==='view_cart')return {items:[],budget:500};if(name==='search_restaurants')return {results:[{name:'Kitchen',dish:{name:'Vegetable Biryani',dish_id:'D0001',price:100,total_price:120}}]};throw Error('unexpected mutation')};
 const ambiguous=await runCatalogRequest('something nice',call);assert.match(ambiguous!.text,/\?/);assert.equal(calls.length,0);
 const named=await runCatalogRequest('chicken biryani for two',call);assert.match(named!.text,/safe alternative/);assert.deepEqual(calls,['view_cart','search_restaurants','search_restaurants']);
});

test('unavailable exact chicken biryani offers same-quantity eligible alternatives without mutation',async()=>{
 const calls:string[]=[];
 const result=await runCatalogRequest('chicken biryani for two',async(name,args)=>{
  calls.push(name);
  if(name==='view_cart')return {items:[],budget:500};
  if(name==='search_restaurants'&&args.query==='chicken biryani')return {results:[]};
  if(name==='search_restaurants'){assert.equal(args.quantity,2);assert.equal(args.dish_name_only,true);return {results:[{name:'Kitchen',dish:{name:'Chicken Kathi Roll',dish_id:'D1',diet:'nonveg',price:180,total_price:380,eta_minutes:25,allergens:[],allergen_data_complete:true,jain_friendly:false,spice_level:'mild'}},{name:'Kitchen',dish:{name:'Chicken Curry',dish_id:'D2',diet:'nonveg',price:260,total_price:540}}]};}
  throw Error('unexpected mutation');
 });
 assert(result&&'suggestions' in result);assert.equal(result.suggestions?.length,1);assert.equal(result.suggestions?.[0].quantity,2);assert.equal(result.suggestions?.[0].total_price,380);assert.deepEqual(calls,['view_cart','search_restaurants','search_restaurants']);assert.match(result.text,/Nothing has been added/);
});

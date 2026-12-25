import {test} from 'node:test';
import assert from 'node:assert/strict';
import {structuredCatalogueIntent,namedAllergyConflict} from '../apps/backend/src/structured-catalogue';
import {runCatalogRequest} from '../apps/backend/src/catalog-order';
import {extractConstraints} from '../apps/backend/src/policy';

test('complete meal, cuisine and quantity requests resolve without a provider',()=>{
 assert.deepEqual(structuredCatalogueIntent('Get me a Jain dinner'),{action:'order',args:{quantity:1}});
 assert.deepEqual(structuredCatalogueIntent('Two chicken biryanis'),{action:'order',args:{query:'chicken biryani',dish_name_only:true,quantity:2},name:'chicken biryani'});
 assert.deepEqual(structuredCatalogueIntent('Chinese cuisine without soy under ₹250'),{action:'search',args:{cuisine:'chinese',quantity:1}});
 assert.deepEqual(extractConstraints(['Chinese cuisine without soy under ₹250']),{max_price:250,exclude_allergens:['soy']});
 assert.equal(structuredCatalogueIntent('a vegetarian lunch without dairy under 300')?.action,'search');
 assert.equal(structuredCatalogueIntent('order from Kitchen 12, whatever they recommend')?.action,'order');
 assert.equal(structuredCatalogueIntent('I want masala dosa')?.action,'search');
});
test('questions, conditionals and contextual actions stay on dialogue path',()=>{
 for(const text of ['order chicken biryani?','do not order chicken biryani','not chicken biryani for two','order chicken biryani if possible','find chicken biryani for two','recommend chicken biryani for two','order chicken biryani then cancel it','swap the paneer for something less spicy','something nice','get me food','order lunch','get me nonveg food','get me eggetarian food','make it two','order chicken biryani with extra sauce']){
  assert.equal(structuredCatalogueIntent(text),null,text);
 }
});
test('named allergen contradictions are extra refusal, never permission to add',()=>{
 for(const [text,exclusions] of [['I want shrimp curry',['shellfish']],['Egg noodles please',['egg']],['order paneer tikka',['dairy']],['order peanut chutney',['peanuts']]] as const){
  const request=structuredCatalogueIntent(text);assert(request,text);assert(namedAllergyConflict(request,[...exclusions]),text);
 }
 assert(!namedAllergyConflict(structuredCatalogueIntent('Chinese food')!,['soy']));
 assert(!namedAllergyConflict(structuredCatalogueIntent('Chicken biryani for two')!,['peanuts']));
});
test('named quantity uses authoritative quote and only prepares a preview',async()=>{
 const calls:string[]=[];
 const result=await runCatalogRequest('Two chicken biryanis',async(name,args)=>{
  calls.push(name);
  switch(name){
   case 'view_cart':return {items:[],budget:400};
   case 'search_restaurants':
    assert.equal(args.quantity,2);assert.equal(args.max_price,400);assert.equal(args.dish_name_only,true);
    return {results:[{name:'Kitchen',dish:{name:'Chicken Biryani',dish_id:'D1',price:180,total_price:380}}]};
   case 'add_to_cart':assert.deepEqual(args,{dish_id:'D1',quantity:2});return {items:[{name:'Chicken Biryani',quantity:2}]};
   case 'preview_order':return {confirmation_id:'test-preview',total:380,eta_minutes:30,items:[{name:'Chicken Biryani',quantity:2}]};
   default:throw Error('Unexpected tool: '+name);
  }
 });
 assert(result&&'preview' in result&&result.preview?.confirmation_id==='test-preview');
 assert.deepEqual(calls,['view_cart','search_restaurants','add_to_cart','preview_order']);
});
test('quantity budget failure and existing cart cannot authorize a write',async()=>{
 for(const items of [[],[{dish_id:'existing',quantity:1}]]){
  const calls:string[]=[];
  const result=await runCatalogRequest('order 10 paneer biryanis',async(name,args)=>{
   calls.push(name);
   if(name==='view_cart')return {items,budget:400};
   if(name==='search_restaurants'){assert.equal(args.quantity,10);assert.equal(args.max_price,400);return {results:[]};}
   throw Error('Unexpected write: '+name);
  });
  assert(result);assert.match(result.text,items.length?/keep them or replace them/i:/could not find/i);
  assert(calls.every(n=>n==='view_cart'||n==='search_restaurants'));
 }
});

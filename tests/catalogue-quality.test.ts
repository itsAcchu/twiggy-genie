import test from 'node:test';
import assert from 'node:assert/strict';
import {auditCatalogue} from '../apps/backend/src/catalog-quality';
import {checkDish,DomainError,unsupportedAllergens,catalogueAllergenCoverage} from '../apps/backend/src/policy';
const dish={diet:'veg' as const,jainFriendly:true,allergens:[],allergenDataComplete:true,isAvailable:true};
test('official catalogue integrity and known limitations remain visible without changing IDs',()=>{
 const q=auditCatalogue();assert(q.source_integrity);assert.equal(q.files.length,6);assert.equal(q.restaurants,120);assert.equal(q.dishes,3000);assert.equal(q.intents,40);assert.equal(q.duplicate_ids,0);assert.equal(q.orphan_dishes,0);assert.equal(q.missing_values,0);assert.equal(q.empty_allergen_lists,875);assert.equal(q.fish_without_label,93);assert.equal(q.injection_records,8);assert.equal(q.exact_duplicate_rows,2);assert.equal(q.cities.filter(c=>c.biryani===0).length,3);
});
test('only declared categories are supported; missing tags never authorize unsupported exclusions',()=>{
 assert.equal(catalogueAllergenCoverage.length,7);
 assert.deepEqual(unsupportedAllergens(['dairy','peanut','shellfish','fish','sesame','mustard','coconut']),['coconut','fish','mustard','sesame']);
 for(const allergen of ['fish','sesame','mustard','coconut','unknown ingredient']){
  assert.throws(()=>checkDish({diet:'veg',allergens:[allergen]},dish),(e:unknown)=>e instanceof DomainError&&e.code==='ALLERGEN_CONFLICT');
  assert.throws(()=>checkDish({diet:'veg',allergens:[]},dish,undefined,[allergen]),(e:unknown)=>e instanceof DomainError&&e.code==='ALLERGEN_CONFLICT');
 }
 assert.doesNotThrow(()=>checkDish({diet:'veg',allergens:['peanuts']},dish));
 assert.throws(()=>checkDish({diet:'veg',allergens:['milk']},{...dish,allergens:['dairy']}));
 assert.throws(()=>checkDish({diet:'jain',allergens:[]},{...dish,jainFriendly:false}));
});
const base=process.env.TEST_BASE_URL;
test('authenticated catalogue audit verifies seeded official fields and contains no raw descriptions',{skip:!base},async()=>{
 assert.equal((await fetch(base+'/api/intelligence/catalogue-quality')).status,401);
 const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Bengaluru',diet:'veg',allergens:['fish'],budget:500})});assert(r.ok);
 const {token}=await r.json(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const res=await fetch(base+'/api/intelligence/catalogue-quality',{headers});assert(res.ok);assert.equal(res.headers.get('cache-control'),'no-store');const q=await res.json();assert(q.source_integrity);assert(q.seed.verified,JSON.stringify(q.seed));assert(!JSON.stringify(q).includes('221B Baker Street'));
 const search=await fetch(base+'/api/restaurants',{headers}).then(r=>r.json());assert.equal(search.results.length,0);assert.deepEqual(search.coverage.unsupported,['fish']);
 const menu=await fetch(base+'/api/restaurants/R001/menu',{headers}).then(r=>r.json());assert(menu.dishes.every((d:any)=>!d.eligible));assert(!('description' in menu));
 const add=await fetch(base+'/api/cart/items',{method:'POST',headers,body:JSON.stringify({dish_id:'D0157',quantity:1})});assert.equal(add.status,400);assert.match(await add.text(),/ALLERGEN_CONFLICT/);
 assert.equal((await fetch(base+'/api/cart',{headers}).then(r=>r.json())).items.length,0);
});

import {unsupportedExclusion,isDiscovery,discoveryArgs} from '../apps/backend/src/genie-assistance';
import {extractConstraints} from '../apps/backend/src/policy';
test('explicit uncovered ingredient and partial exclusion lists are not silently dropped',()=>{
 assert(unsupportedExclusion('Order food without peanuts and ajwain'));
 assert(!unsupportedExclusion('Order food without peanuts and milk'));
 assert.deepEqual(extractConstraints(['Find food without peanuts and coconut']).exclude_allergens,['coconut','peanuts']);
 assert(isDiscovery("I'm hungry. Find something spicy"));
 assert.equal(discoveryArgs("I'm hungry. Find something spicy")?.spice_level,'hot');
});

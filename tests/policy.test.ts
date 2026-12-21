import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkDish,dietAllows,eta,haversine,isOpen,normalizeAllergens,DomainError} from '../apps/backend/src/policy';
const safe={diet:'veg' as const,jainFriendly:true,allergens:[],allergenDataComplete:true,isAvailable:true};
test('diet hierarchy',()=>{assert(dietAllows('veg',safe));assert(dietAllows('jain',safe));assert(!dietAllows('veg',{diet:'eggetarian',jainFriendly:false}));assert(!dietAllows('jain',{diet:'veg',jainFriendly:false}));assert(!dietAllows('eggetarian',{diet:'nonveg',jainFriendly:false}))});
test('allergen aliases',()=>assert.deepEqual(normalizeAllergens(['Groundnut','peanut','Dairy','EGG']),['eggs','milk','peanuts']));
test('allergen collision rejects',()=>assert.throws(()=>checkDish({diet:'veg',allergens:['peanut']},{...safe,allergens:['peanuts']}),(e:any)=>e.code==='ALLERGEN_CONFLICT'));
test('incomplete allergen data fails closed',()=>assert.throws(()=>checkDish({diet:'veg',allergens:['milk']},{...safe,allergenDataComplete:false}),(e:any)=>e.code==='ALLERGEN_CONFLICT'));
test('request restrictions tighten profile',()=>assert.throws(()=>checkDish({diet:'nonveg',allergens:[]},{...safe,diet:'nonveg'},'veg'),(e:any)=>e.code==='DIET_CONFLICT'));
test('opening hours and midnight',()=>{assert(isOpen({isActive:true,openingTime:'21:00',closingTime:'03:00'},new Date('2026-12-21T18:30:00Z')));assert(!isOpen({isActive:false,openingTime:'00:00',closingTime:'00:00'}));assert(!isOpen({isActive:true,openingTime:'09:00',closingTime:'22:00'},new Date('2026-12-21T01:00:00Z')))});
test('ETA uses distance',()=>{const a={latitude:12.97,longitude:77.59};assert.equal(haversine(a,a),0);assert(eta(10,5)>eta(10,0))});
import {extractConstraints} from '../apps/backend/src/policy';
test('common explicit constraint extraction',()=>assert.deepEqual(extractConstraints(['Order spicy veg under ₹300 within 30 minutes, no peanuts']),{max_price:300,max_eta_minutes:30,diet:'veg',exclude_allergens:['peanuts']}));

test('official allergen aliases are enforced in either spelling',()=>{for(const [profile,label] of [['peanuts','peanut'],['tree_nuts','tree_nut'],['milk','dairy'],['eggs','egg'],['shellfish','shellfish'],['prawns','shellfish']])assert.throws(()=>checkDish({diet:'veg',allergens:[profile]},{...safe,allergens:[label]}),(e:any)=>e.code==='ALLERGEN_CONFLICT')});

test('compound request allergens and official labels',()=>assert.deepEqual(extractConstraints(['Order food without peanuts and milk, no shellfish, gluten free']).exclude_allergens,['crustaceans','gluten','milk','peanuts']));

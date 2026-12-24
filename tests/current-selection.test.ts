import {test} from 'node:test';
import assert from 'node:assert/strict';
import {explicitSelection} from '../apps/backend/src/genie-assistance';
import type {GenieSuggestion} from '../packages/guide/assistant';
const rice:GenieSuggestion={dish_id:'rice',name:'Jeera Rice (Large)',restaurant_name:'Grill',price:228,total_price:248,eta_minutes:39,diet:'veg',jain_friendly:true,spice_level:'mild',rating:4.3,allergens:[],allergen_data_complete:true};
const upma:GenieSuggestion={...rice,dish_id:'upma',name:'Rava Upma',total_price:292,eta_minutes:24};
test('an explicit current selection needs no invented second cart confirmation',()=>{
 for(const message of ['Add the best option to my cart.','yes add to cart Jeera Rice (Large)','Please add Jeera Rice to my cart','add dish rice to my cart','add the first one','yes please add it'])assert.equal(explicitSelection(message,message.includes('it')&&message.endsWith('it')?[rice]:[rice,upma])?.dish_id,'rice',message);
});
test('bare consent, questions, ambiguity and stale references never authorize an add',()=>{
 for(const message of ['yes','yes please','Which dish is better?','do not add Jeera Rice','add Jeera Rice?','add it','add missing food','add the third one','add dish old to my cart'])assert.equal(explicitSelection(message,[rice,upma]),null,message);
 assert.equal(explicitSelection('add Jeera Rice',[rice,{...rice,dish_id:'regular',name:'Jeera Rice (Regular)'}]),null);
 assert.equal(explicitSelection('add the best option',undefined),null);
});

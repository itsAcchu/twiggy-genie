import {test} from 'node:test';
import assert from 'node:assert/strict';
import {draftFromProfile,parseAllergens,preferenceUpdate,type FoodProfile} from '../apps/web/app/preference-model';
const profile:FoodProfile={id:'profile-test',diet:'jain',allergens:['peanut','dairy'],city:'Bengaluru',address:'Test address',budget:500,is_eval:false,google_linked:false,mfa_enabled:false,has_password:true};
test('preferences preserve saved diet, allergens, location and budget',()=>{
 const draft=draftFromProfile(profile);
 assert.deepEqual(preferenceUpdate(draft),{diet:'jain',allergens:['peanut','dairy'],city:'Bengaluru',address:'Test address',budget:500});
 assert.deepEqual(preferenceUpdate({...draft,allergens:' peanut, dairy, peanut, sesame ',budget:'299.50'}),{diet:'jain',allergens:['peanut','dairy','sesame'],city:'Bengaluru',address:'Test address',budget:299.5});
});
test('preference inputs reject invalid budgets, addresses and oversized allergens',()=>{
 const d=draftFromProfile(profile);
 for(const budget of ['','0','-1','100001','10.001','NaN','Infinity'])assert.throws(()=>preferenceUpdate({...d,budget}),/budget/);
 assert.throws(()=>preferenceUpdate({...d,address:'  '}),/address/);
 assert.throws(()=>preferenceUpdate({...d,allergens:'a'.repeat(61)}),/allergens/);
 assert.deepEqual(parseAllergens(' Milk, , milk, SOY, sesame '),['Milk','SOY','sesame']);
});

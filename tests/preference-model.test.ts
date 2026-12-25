import {test} from 'node:test';
import assert from 'node:assert/strict';
import {draftFromProfile,parseAllergens,preferenceUpdate,changeDraftCity,deliveryAddressIssue,preparePreferenceUpdate,type FoodProfile} from '../apps/web/app/preference-model';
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

test('switching cities clears only the address, returning to the saved city keeps other edits',()=>{
 const draft={...draftFromProfile(profile),diet:'veg' as const,budget:'300',allergens:'milk, soy'};
 const moved=changeDraftCity(draft,'Hyderabad',profile);
 assert.deepEqual(moved,{...draft,city:'Hyderabad',address:''});
 assert.match(deliveryAddressIssue(moved,profile)!,/Hyderabad/);
 assert.throws(()=>preparePreferenceUpdate(moved,profile),/Hyderabad/);
 const restored=changeDraftCity(moved,profile.city,profile);
 assert.deepEqual(restored,draft);
 assert.deepEqual(preparePreferenceUpdate(restored,profile),{diet:'veg',allergens:['milk','soy'],city:profile.city,address:profile.address,budget:300});
});
test('new city saves only with a nonblank address and explicit city confirmation',()=>{
 const draft=changeDraftCity(draftFromProfile(profile),'Hyderabad',profile);
 assert.throws(()=>preparePreferenceUpdate({...draft,address:'  '},profile),/Hyderabad/);
 assert.deepEqual(preparePreferenceUpdate({...draft,address:'  New Hyderabad address  '},profile),{diet:'jain',allergens:['peanut','dairy'],city:'Hyderabad',address:'New Hyderabad address',budget:500,confirm_address_for_city:true});
});
test('checkout address completion remains enforced when returning to the saved city',()=>{
 const checkout={address:'Suggested locality',needsDetails:true};
 const moved=changeDraftCity(draftFromProfile(profile),'Hyderabad',profile,checkout);
 const restored=changeDraftCity(moved,profile.city,profile,checkout);
 assert.equal(restored.address,checkout.address);
 assert.throws(()=>preparePreferenceUpdate(restored,profile,checkout),/house or flat number/);
 assert.equal(preparePreferenceUpdate({...restored,address:'Flat 12, Suggested locality'},profile,checkout).address,'Flat 12, Suggested locality');
});

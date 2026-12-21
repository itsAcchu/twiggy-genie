import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guestGuide,guideInput} from '../apps/backend/src/guest-guide';
import {guideRequest,type GuidePreferences} from '../packages/guide/contracts';
import {db} from '../apps/backend/src/db';

test('guest guide asks required information and retains known allergy constraints',async()=>{
 let p:GuidePreferences={};
 async function turn(message:string){const r=await guestGuide(guideInput.parse({message,preferences:p}));p=r.preferences;return r}
 let r=await turn('Spicy vegetarian food under ₹300 within 30 minutes, no peanuts and milk');
 assert.equal(p.diet,'veg');assert.equal(p.budget,300);assert.equal(p.max_eta_minutes,30);assert.equal(p.spice_level,'hot');
 assert.deepEqual(p.notedAllergens,['milk','peanuts']);assert(r.choices.includes('Bengaluru'));assert.equal(r.suggestions.length,0);
 r=await turn('Bengaluru');assert(r.choices.some(c=>c.startsWith('Confirm')));assert.equal(r.suggestions.length,0);
 // Unknown allergens cannot be accepted as none; no search occurs until confirmation.
 r=await turn('coconut');assert.equal(p.allergens,undefined);assert.match(r.text,/clarify/);assert.equal(r.suggestions.length,0);
 r=await turn('No allergies');assert.equal(p.allergens,undefined);assert.equal(r.suggestions.length,0);
 assert.match(guideRequest({...p,allergens:['peanuts','milk']}),/avoid peanuts, avoid milk/);
});
test('guest guide rejects unsupported preference data and keeps FAQ fun',async()=>{
 assert.throws(()=>guideInput.parse({message:'hi',preferences:{allergens:['unknown']}}));
 assert.throws(()=>guideInput.parse({message:'x'.repeat(501)}));
 const r=await guestGuide(guideInput.parse({message:'Tell me a joke'}));assert.match(r.text,/chutney/);assert.equal(r.suggestions.length,0);
 const f=await guestGuide(guideInput.parse({message:'How do I order?'}));assert.match(f.text,/sign in/);assert.equal(f.canContinue,false);
});
test('guest HTTP recommendations use real filtered catalogue, never create guest accounts or orders',{skip:!process.env.TEST_BASE_URL||!process.env.DATABASE_URL},async()=>{
 const base=process.env.TEST_BASE_URL;
 try{
 const post=async(message:string,preferences:GuidePreferences)=>{const r=await fetch(base+'/api/guide',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message,preferences})});assert.equal(r.status,201);return r.json()};
 const r=await post('Confirm peanuts',{city:'Bengaluru',diet:'veg',budget:300,max_eta_minutes:30,notedAllergens:['peanuts']});
 assert.equal(r.canContinue,true);assert(r.suggestions.length>0);
 assert(r.suggestions.every((d:any)=>d.diet==='veg'&&d.total<=300&&d.eta<=30&&d.allergen_data_complete&&!d.allergens.includes('peanut')));
 assert.equal(r.token,undefined);assert.equal(r.order_id,undefined);
 const j=await post('Anything else',{city:'Bengaluru',diet:'jain',budget:500,allergens:[]});assert.equal(j.preferences.diet,'jain');assert(j.suggestions.every((d:any)=>d.jain_friendly));
 const blocked=await fetch(base+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmation_id:'guest'})});assert.equal(blocked.status,401);
 }finally{await db.$disconnect()}
});

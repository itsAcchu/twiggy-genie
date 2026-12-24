import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeAllergens,unsupportedAllergens,checkDish,extractConstraints} from '../apps/backend/src/policy';
import {normalizeInput} from '../apps/backend/src/input-language';
import {discoveryArgs,isDiscovery,runDiscovery,coverageReply,unsupportedExclusion} from '../apps/backend/src/genie-assistance';
import {rememberConstraints} from '../apps/backend/src/intelligence';
import {db} from '../apps/backend/src/db';
const dish={diet:'veg' as const,jainFriendly:true,allergens:['gluten'],allergenDataComplete:true,isAvailable:true};
test('legacy curd and multilingual milk aliases remain one exclusion, not an unsupported category',()=>{
 assert.deepEqual(normalizeAllergens(['curd','milk','dahi','ಮೊಸರು','दही','yoghurt','dairy']),['milk']);
 assert.deepEqual(unsupportedAllergens(['curd','fish','ಎಳ್ಳು','मछली']),['fish','sesame']);
 assert.deepEqual(unsupportedAllergens(['constructor']),['constructor']);
 assert.doesNotThrow(()=>checkDish({diet:'veg',allergens:['curd','milk']},dish));
 assert.throws(()=>checkDish({diet:'veg',allergens:['curd']},{...dish,allergens:['dairy']}),/Contains excluded allergen: milk/);
 assert.throws(()=>checkDish({diet:'veg',allergens:['milk']},{...dish,allergenDataComplete:false}),/data incomplete/i);
 assert.throws(()=>checkDish({diet:'veg',allergens:['fish']},dish),/cannot verify: fish/);
});
test('English, Hindi, Kannada and Roman Hindi exclusions resolve without dropping unknown ingredients',()=>{
 for(const q of ['Find food without curd and milk','मुझे खाना चाहिए, बिना दही और दूध के।','ನನಗೆ ಊಟ ಬೇಕು, ಮೊಸರು ಮತ್ತು ಹಾಲು ಬೇಡ.','Bhai kuch food dikhao dahi aur doodh nahi']){
  const n=normalizeInput(q);assert(!n.unclearExclusion&&!n.unresolved,n.text);assert.deepEqual(discoveryArgs(n.text)?.exclude_allergens,['milk'],n.text);
 }
 assert(unsupportedExclusion('Find food without curd and ajwain'));
 const a=rememberConstraints(undefined,[],'Find food without fish or sesame');
 const b=rememberConstraints(a.memory,[],'Find food without curd');
 assert.deepEqual(b.hard.exclude_allergens,['fish','milk','sesame']);
 assert.match(coverageReply('en',['fish','sesame']).text,/fish, sesame/);
});
const timeQuery='I have only 25 minutes for lunch. What can I order?';
test('time question is a read-only discovery and diverse results keep exact dish IDs',async()=>{
 assert(isDiscovery(timeQuery));assert.deepEqual(discoveryArgs(timeQuery),{max_eta_minutes:25,limit:12});
 assert.deepEqual(extractConstraints([timeQuery]),{max_eta_minutes:25});
 const row=(id:string,name:string,restaurant:string,eta:number)=>({name:restaurant,dish:{dish_id:id,name,price:100,total_price:120,eta_minutes:eta,diet:'veg',allergens:[],allergen_data_complete:true}});
 const rows=[row('D1','Dosa (Large)','One',24),row('D2','Dosa (Combo)','Two',20),row('D3','Idli','Three',22)];
 const r=await runDiscovery(timeQuery,async(n,a)=>{assert.equal(n,'search_restaurants');assert.equal(a.max_eta_minutes,25);return {results:rows}},'en');
 assert.deepEqual(r.suggestions?.map(s=>s.dish_id),['D2','D3']);
 assert.match(r.text,/within 25 minutes/);assert(!r.preview);
 const explicit=await runDiscovery('Find dosa',async()=>({results:rows.slice(0,2)}),'en');assert.equal(explicit.suggestions?.length,2);
});
const base=process.env.TEST_BASE_URL;
test('real legacy profile, catalogue reasons, time discovery, safety memory and surprise recommendations',{skip:!base},async()=>{
 const tokenRes=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Bengaluru',diet:'veg',allergens:[],budget:500})});assert(tokenRes.ok);
 const {token}=await tokenRes.json(),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const profile=await fetch(base+'/api/profile',{headers}).then(r=>r.json());
 await db.user.update({where:{id:profile.id},data:{allergens:['curd','milk']}});
 const catalog=await fetch(base+'/api/catalog?limit=48',{headers}).then(r=>r.json());
 const items=catalog.dishes??catalog.results;assert(items.some((d:any)=>d.eligible));
 const desserts=await fetch(base+'/api/catalog?query=rasmalai&limit=48',{headers}).then(r=>r.json());const blocked=desserts.results.find((d:any)=>d.reason_detail?.includes('Contains excluded allergen: milk'));assert(blocked,JSON.stringify(items.slice(0,2)));
 const detail=await fetch(base+'/api/catalog/'+blocked.dish_id,{headers}).then(r=>r.json());assert.equal(detail.reason_detail,blocked.reason_detail);
 let conversation_id:string|undefined;
 async function turn(message:string){
  const response=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id,response_language:'en'})});assert(response.ok);
  const raw=await response.text(),events=raw.split('\n\n').flatMap(s=>{const e=s.split('\n').find(l=>l.startsWith('event: ')),d=s.split('\n').find(l=>l.startsWith('data: '));return e&&d?[{event:e.slice(7),data:JSON.parse(d.slice(6))}]:[]});
  assert(!events.some(e=>e.event==='error'),raw);conversation_id=events.find(e=>e.event==='conversation')?.data.id;
  return {events,text:events.filter(e=>e.event==='text').map(e=>e.data.delta).join(''),suggestions:events.find(e=>e.event==='suggestions')?.data??[],search:events.find(e=>e.event==='tool_start'&&e.data.name==='search_restaurants')?.data.args};
 }
 const quick=await turn(timeQuery);assert.equal(quick.search?.max_eta_minutes,25,quick.text);assert(quick.suggestions.every((d:any)=>d.eta_minutes<=25));assert.match(quick.text,/25 minutes/);
 const result=await turn("I'm hungry. Surprise me.");assert(result.suggestions.length,result.text);
 assert.equal(new Set(result.suggestions.map((d:any)=>d.name.toLowerCase().replace(/\s*\((regular|large|combo|special)\)$/i,''))).size,result.suggestions.length);
 assert(result.suggestions.every((d:any)=>!normalizeAllergens(d.allergens).includes('milk')));
 await turn('Find food without fish or sesame');
 const sticky=await turn('Find food without dairy');assert.match(sticky.text,/fish, sesame/);assert(!sticky.events.some(e=>e.event==='tool_start'));
 assert.equal((await fetch(base+'/api/cart',{headers}).then(r=>r.json())).items.length,0);
 assert.equal((await fetch(base+'/api/orders',{headers}).then(r=>r.json())).length,0);
});

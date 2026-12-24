import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeHinglishMessage,romanHindi} from '../packages/guide/hinglish';
import {languageMatches,previewReply} from '../apps/backend/src/reply-language';
import {mealPeriod,contextPattern} from '../apps/backend/src/contextual';
import {db} from '../apps/backend/src/db';
const base=process.env.TEST_BASE_URL;
async function request(path:string,token='',body?:unknown){const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()}}
async function fresh(profile:object={}){const r=await request('/api/eval/token','',{diet:'veg',allergens:['peanut'],city:'Bengaluru',budget:1000,...profile});assert.equal(r.status,201);return r.data.token as string}
async function chat(token:string,message:string,lang='en',conversation_id?:string){const r=await fetch(base+'/api/chat',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({message,response_language:lang,conversation_id})});assert(r.ok);const raw=await r.text();const events=raw.split('\n\n').flatMap(s=>{const event=s.split('\n').find(l=>l.startsWith('event: '))?.slice(7),d=s.split('\n').find(l=>l.startsWith('data: '))?.slice(6);return event&&d?[{event,data:JSON.parse(d)}]:[]});return {events,text:events.filter(x=>x.event==='text').map(x=>x.data.delta).join(''),id:events.find(x=>x.event==='conversation')?.data.id,preview:events.find(x=>x.event==='preview')?.data,suggestions:events.find(x=>x.event==='suggestions')?.data}}
test('Hinglish normalization and confirmation wording preserve amount and dishes',()=>{assert.equal(normalizeHinglishMessage('do kar do'),'make it two');assert.equal(normalizeHinglishMessage('kuch spicy order karo 300 ke andar, 30 minute mein, moongfali nahi, main vegetarian hoon'),'order something spicy under ₹300, in 30 minutes, no peanuts, I am vegetarian');assert(!/\p{Script=Devanagari}/u.test(romanHindi('आपका कार्ट ₹200')));assert(languageMatches('hinglish',previewReply('hinglish',250,20,'Mysore Masala Dosa')));assert.match(previewReply('hinglish',250,20,'Mysore Masala Dosa'),/haan/);});
test('time periods use India time; weather theme is bounded',()=>{assert.equal(mealPeriod(new Date('2026-12-21T03:00:00Z')),'breakfast');assert.equal(mealPeriod(new Date('2026-12-21T14:00:00Z')),'dinner');assert(contextPattern('lunch',{temp:33,rain:false}).test('Mango Lassi'));assert(contextPattern('snack',{temp:15,rain:true}).test('Tomato Soup'));});
test('shared group contributions are authenticated, scoped, budget-checked and transfer once into normal checkout',{skip:!base},async()=>{const host=await fresh(),guest=await fresh(),outsider=await fresh({city:'Mumbai'}),allergy=await fresh({allergens:['dairy']});const created=await request('/api/groups',host,{});assert.equal(created.status,201);const id=created.data.id,path='/api/groups/'+id;
 assert.equal((await request(path)).status,401);assert.equal((await request(path,outsider)).status,404);assert.equal((await request(path+'/items',allergy,{dish_id:'D0157',quantity:1})).status,400);
 assert.equal((await request(path+'/items',host,{dish_id:'D0010',quantity:1})).status,400);assert.equal((await request(path+'/items',host,{dish_id:'D0002',quantity:1})).status,400);
 assert.equal((await request(path+'/items',guest,{dish_id:'D0157',quantity:1})).status,201);
 assert.equal((await request(path+'/items',host,{dish_id:'D0157',quantity:1})).status,201);
 assert.equal((await request(path+'/items',guest,{dish_id:'D0157',quantity:10})).status,400);
 assert.equal((await request(path+'/import',guest,{})).status,403);
 const shared=(await request(path,host)).data;assert.equal(shared.items.length,2);assert(!JSON.stringify(shared).includes('passwordHash'));assert.equal((await request('/api/cart',guest)).data.items.length,0);
 const r=await request(path+'/import',host,{});assert.equal(r.status,201);assert.equal(r.data.items[0].quantity,2);
 assert.equal((await request(path+'/import',host,{})).status,409);assert.equal((await request('/api/orders',host)).data.length,0);
 const p=(await request('/api/orders/preview',host,{})).data;assert(p.confirmation_id);const placed=await request('/api/orders',host,{confirmation_id:p.confirmation_id});assert.equal(placed.status,201,JSON.stringify(placed.data));assert.equal((await request('/api/orders',guest)).data.length,0);
});
test('context discovery is read-only; Hinglish uses explicit consent; usual uses delivered history only',{skip:!base},async()=>{const token=await fresh({budget:500});const context=await chat(token,'What should I eat right now?');assert(context.suggestions?.length);assert.equal((await request('/api/cart',token)).data.items.length,0);const weather=await chat(token,'Suggest food for this weather');assert.match(weather.text,/unavailable/);const empty=await chat(token,'Find my usual');assert.match(empty.text,/history/);const preview=await chat(token,'kuch spicy order karo 300 ke andar, 30 minute mein, moongfali nahi, main vegetarian hoon','hinglish');assert(preview.preview);assert(preview.preview.total<=300);assert(preview.preview.eta_minutes<=30);assert.equal((await request('/api/orders',token)).data.length,0);const placed=await chat(token,'haan','hinglish',preview.id);assert.match(placed.text,/Order place ho gaya/);const orders=(await request('/api/orders',token)).data;assert.equal(orders.length,1);await db.order.update({where:{id:orders[0].order_id},data:{status:'DELIVERED'}});const usual=await chat(token,'What is my usual order?');assert(usual.suggestions?.length);assert.equal(usual.suggestions[0].dish_id,orders[0].items[0].dish_id);assert.equal((await request('/api/cart',token)).data.items.length,0);});

test('context and usual responses respect selected language and remain read-only',{skip:!base},async()=>{
 const token=await fresh();
 for(const lang of ['en','hi','kn','hinglish'] as const){
  for(const message of ['What should I eat right now?','Suggest food for this weather','Find my usual']){
   const response=await chat(token,message,lang);assert(languageMatches(lang,response.text.split('\n\n')[0]),lang+' '+message+': '+response.text);
   if(lang==='hinglish')assert(!/^Suggested for|^I don’t have|^Live weather unavailable/.test(response.text));
   assert(!response.preview);assert.equal((await request('/api/cart',token)).data.items.length,0);
  }
 }
});
test('official unavailable named dish requests lead to selected two-portion alternatives and explicit confirmation',{skip:!base},async()=>{
 for(const city of ['Delhi','Pune']){
  const token=await fresh({city,diet:'nonveg',allergens:[],budget:500});
  const response=await chat(token,'chicken biryani for two');
  assert(response.suggestions?.length,city+': '+response.text);assert(!response.preview);
  const choices=response.suggestions;assert(choices.every((d:any)=>d.quantity===2&&d.total_price<=500&&/chicken/i.test(d.name)&&d.diet==='nonveg'));
  assert.equal((await request('/api/cart',token)).data.items.length,0);
  assert.equal((await request('/api/orders',token)).data.length,0);
  const selected=await chat(token,'Add the first one','en',response.id);
  assert(selected.preview,selected.text);assert.equal(selected.preview.items[0].quantity,2);assert.equal(selected.preview.items[0].dish_id,choices[0].dish_id);
  assert.equal((await request('/api/orders',token)).data.length,0);
  await chat(token,'yes','en',selected.id);assert.equal((await request('/api/orders',token)).data.length,1);
 }
});
test('Hinglish transliteration handles loanword vowels and keeps numeric values',()=>{
 const out=romanHindi('ऑर्डर ₹२५० और कॉफी');assert(languageMatches('hinglish',out));assert.match(out,/₹250/);
});

import {parsePlan} from '../apps/backend/src/intelligence';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guideReply,helpIntent,isDiscovery,discoveryArgs,runDiscovery,allowsModelMutation,unsupportedExclusion,choiceId,addChoice,readCart,previewCart,removeRequest} from '../apps/backend/src/genie-assistance';
import {languageMatches} from '../apps/backend/src/reply-language';
import {genieQuickPrompts} from '../packages/guide/assistant';

const dish={dish_id:'D0001',name:'Masala Dosa',price:100,total_price:125,eta_minutes:20,diet:'veg',jain_friendly:false,spice_level:'hot',allergens:[] as string[],allergen_data_complete:true};
const suggestion={...dish,restaurant_name:'Kitchen'};
test('guide queries are localized and expose safe navigation only',()=>{
 for(const message of ['hello Genie','How do I order food?','How do I pay for my order?','How do I track my order?','How to cancel food?','How to change my address?','What is MCP?','Thanks']){
  for(const lang of ['en','hi','kn'] as const){const r=guideReply(message,lang);assert(r, message);assert(languageMatches(lang,r.text),message+' '+lang);assert(!r.preview);assert(!r.suggestions)}
 }
 assert.equal(helpIntent('hey, add the first dish'),null);
 assert.equal(helpIntent('order something spicy under ₹300'),null);
 assert.equal(guideReply('How do I order food?','en')?.actions?.join(','),'home,cart');
 assert.match(guideReply('How do I pay for my order?','en')!.text,/No real money/);
});
test('discovery parses time, diet, budget, allergen, name and cuisines without mutation',async()=>{
 assert(isDiscovery('A quick lunch in 25 minutes'));
 assert.deepEqual(discoveryArgs('A quick lunch in 25 minutes'),{max_eta_minutes:25,limit:12});
 assert.deepEqual(discoveryArgs('Suggest spicy vegetarian food under ₹300 without peanuts'),{diet:'veg',max_price:300,exclude_allergens:['peanuts'],spice_level:'hot',limit:12});
 assert.equal(discoveryArgs('Find something Jain-friendly')?.diet,'jain');
 assert.equal(discoveryArgs('Find Chinese food')?.cuisine,'chinese');
 assert.equal(discoveryArgs('Find masala dosa')?.query,'masala dosa');
 assert(unsupportedExclusion('Order something without coconut'));
 assert(!unsupportedExclusion('Order something without peanuts'));
 assert.equal(discoveryArgs('Find food without coconut'),null);
 const calls:string[]=[];
 const r=await runDiscovery('A quick lunch in 25 minutes',async(name,args)=>{calls.push(name);assert.equal(args.max_eta_minutes,25);return {results:[{name:'Kitchen',dish},{name:'Kitchen',dish}]}},'en');
 assert.deepEqual(calls,['search_restaurants']);assert.equal(r.suggestions?.length,1);assert(!r.preview);assert.match(r.text,/Nothing has been added/);
 const none=await runDiscovery('A quick lunch in 25 minutes',async()=>({results:[]}),'en');assert.match(none.text,/25 minutes/);assert(!none.preview);
});
test('model mutation gate rejects informational requests and keeps explicit edits',()=>{
 for(const t of ['How do I add food?','Can I order food?','Find something spicy','Recommend me lunch','What can I eat?','Tell me a joke','What is my order status?'])assert.equal(allowsModelMutation(t),false,t);
 for(const t of ['Order something spicy','Please add a dosa','Can you remove the dosa','Swap the paneer','Make it two','Cancel my latest order'])assert(allowsModelMutation(t),t);
 assert(genieQuickPrompts.every(p=>guideReply(p.message,'en')||parsePlan(p.message)||isDiscovery(p.message)||['Where is my order?','Show my cart'].includes(p.message)));
});
test('selecting a current suggestion checks cart version, previews, and avoids repeat add',async()=>{
 assert.equal(choiceId('Add the first one',[suggestion]),dish.dish_id);assert.equal(choiceId('Add dish D0001 to my cart',[suggestion]),dish.dish_id);
 assert.equal(choiceId('Add dish D9999 to my cart',[suggestion]),null);assert.equal(choiceId('Add the first one',undefined),null);
 const calls:string[]=[];let items:any[]=[];
 const call=async(name:string,args:Record<string,unknown>)=>{calls.push(name);
  if(name==='view_cart')return {items,version:3,total:items.length?125:0};
  if(name==='add_to_cart'){assert.equal(args.expected_version,3);items=[{...suggestion,quantity:1,cart_item_id:'line'}];return {items}}
  if(name==='preview_order')return {confirmation_id:'id1',items,total:125,eta_minutes:20};
  if(name==='remove_from_cart'){items=[];return {items,total:0}}
  throw Error('unexpected '+name)};
 const r=await addChoice(dish.dish_id,call,'en');assert(r.preview);assert.deepEqual(calls,['view_cart','add_to_cart','preview_order']);
 calls.length=0;const repeat=await addChoice(dish.dish_id,call,'en');assert.match(repeat.text,/already/);assert.deepEqual(calls,['view_cart']);
 assert.match((await readCart(call,'en')).text,/Masala Dosa/);assert((await previewCart(call,'en')).preview);
 const removed=await removeRequest('Remove masala dosa',call,'en');assert.match(removed!.text,/Removed/);assert.equal(items.length,0);assert(!calls.includes('place_order'));
});
const base=process.env.TEST_BASE_URL;
test('live chat guidance, read-only quick lunch, card selection, confirmation, language and stale-choice safety',{skip:!base},async()=>{
 const response=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:500})});assert(response.ok);const {token}=await response.json();
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};let conversation_id:string|undefined;
 async function turn(message:string,response_language='en'){
  const r=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id,response_language})});assert(r.ok);
  const events=(await r.text()).split('\n\n').flatMap(chunk=>{const e=chunk.split('\n').find(x=>x.startsWith('event: '))?.slice(7),d=chunk.split('\n').find(x=>x.startsWith('data: '))?.slice(6);return e&&d?[{e,d:JSON.parse(d)}]:[]});
  assert(!events.some(e=>e.e==='error'),JSON.stringify(events));conversation_id=events.find(x=>x.e==='conversation')?.d.id;
  return {events,text:events.filter(x=>x.e==='text').map(x=>x.d.delta).join(''),tools:events.filter(x=>x.e==='tool_start').map(x=>x.d.name),suggestions:events.find(x=>x.e==='suggestions')?.d as typeof suggestion[]|undefined,preview:events.find(x=>x.e==='preview')?.d};
 }
 const cart=()=>fetch(base+'/api/cart',{headers}).then(r=>r.json());
 const orders=()=>fetch(base+'/api/orders',{headers}).then(r=>r.json());
 const hello=await turn('Hello Genie');assert.match(hello.text,/Hi!/);assert.deepEqual(hello.tools,[]);
 for(const lang of ['en','hi','kn'] as const){const help=await turn('How do I order food?',lang);assert(languageMatches(lang,help.text));assert.deepEqual(help.tools,[])}
 const payment=await turn('How do I pay for my order?');assert.match(payment.text,/No real money/);assert.deepEqual(payment.tools,[]);
 const lunch=await turn('A quick lunch in 25 minutes');assert.deepEqual(lunch.tools,['search_restaurants']);assert(languageMatches('en',lunch.text));assert(!lunch.preview);assert.equal((await cart()).items.length,0);assert.equal((await orders()).length,0);
 const found=await turn('Suggest meals under ₹300');assert.deepEqual(found.tools,['search_restaurants']);assert(found.suggestions?.length);assert(found.suggestions!.every(d=>d.total_price<=300&&d.diet==='veg'&&!d.allergens.includes('peanuts')));
 const id=found.suggestions![0].dish_id;
 const add=await turn('Add dish '+id+' to my cart');assert(add.preview);assert.deepEqual(add.tools,['search_restaurants','view_cart','add_to_cart','preview_order']);assert.equal((await cart()).items[0].quantity,1);assert.equal((await orders()).length,0);
 const repeat=await turn('Add dish '+id+' to my cart');assert.deepEqual(repeat.tools,[]);assert.match(repeat.text,/no longer/);assert.equal((await cart()).items[0].quantity,1);
 const yes=await turn('yes');assert.deepEqual(yes.tools,[]);assert.match(yes.text,/no active/);
 const read=await turn('Review my cart','kn');assert(!read.preview);assert.deepEqual(read.tools,['view_cart']);
 const preview=await turn('Preview my order','kn');assert(preview.preview);assert(languageMatches('kn',preview.text));
 const place=await turn('ಹೌದು','en');assert(place.tools.includes('place_order'));assert.match(place.text,/Order placed!/);assert.equal((await orders()).length,1);
 assert.equal((await cart()).items.length,0);
});

test('casual food list parsing uses exact non-veg category and explicit budget',()=>{
 assert(isDiscovery('give non veg list under 500'));
 assert.deepEqual(discoveryArgs('give non veg list under 500'),{max_price:500,dish_diet:'nonveg',limit:30});
 assert.deepEqual(discoveryArgs('give veg list with fast delivery'),{diet:'veg',max_eta_minutes:30,limit:30});
 assert.equal(isDiscovery('give me a joke'),false);
 assert.equal(choiceId('Add the sixth one',Array.from({length:6},(_,i)=>({...suggestion,dish_id:'D'+i}))), 'D5');
});
test('live casual list query returns only real eligible non-veg dishes without cart mutation',{skip:!base},async()=>{
 const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'nonveg',allergens:['milk'],city:'Bengaluru',budget:500})});
 assert(r.ok);const {token}=await r.json();const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 const chat=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message:'give non veg list under 500'})});assert(chat.ok);
 const raw=await chat.text();const event=raw.split('\n\n').find(chunk=>chunk.startsWith('event: suggestions'));
 assert(event,raw);const dishes=JSON.parse(event.split('\n').find(line=>line.startsWith('data: '))!.slice(6));
 assert(dishes.length>0&&dishes.length<=6);
 assert(dishes.every((d:any)=>d.diet==='nonveg'&&d.total_price<=500&&!d.allergens.includes('milk')&&d.allergen_data_complete));
 assert(!raw.includes('"name":"add_to_cart"'));assert(!raw.includes('event: preview'));
 const cart=await fetch(base+'/api/cart',{headers}).then(r=>r.json());assert.equal(cart.items.length,0);
});

test('nearby hotel phrasing means food discovery, preserves constraints, and ranks distinct restaurants',async()=>{
 assert(isDiscovery('which hotel is near to me'));
 assert.deepEqual(discoveryArgs('which hotel is near to me'),{sort_by:'distance',distinct_restaurants:true,limit:12});
 assert.deepEqual(discoveryArgs('Find vegetarian restaurants near me under 300'),{diet:'veg',max_price:300,sort_by:'distance',distinct_restaurants:true,limit:12});
 assert(!isDiscovery('order from the nearest restaurant'));
 assert(!isDiscovery('which hotel rooms are near me'));
 const calls:string[]=[];
 const result=await runDiscovery('which hotel is near to me',async(name,args)=>{
  calls.push(name);assert.equal(args.sort_by,'distance');assert.equal(args.distinct_restaurants,true);
  return {results:[{restaurant_id:'r1',name:'Near Kitchen',distance_km:1.23,dish},{restaurant_id:'r1',name:'Near Kitchen',distance_km:1.23,dish:{...dish,dish_id:'D2'}},{restaurant_id:'r2',name:'Other Kitchen',distance_km:3.4,dish:{...dish,dish_id:'D3'}}]};
 },'en');
 assert.deepEqual(calls,['search_restaurants']);assert.equal(result.suggestions?.length,2);assert.equal(result.suggestions?.[0].distance_km,1.23);assert.match(result.text,/saved delivery coordinates/);assert(!result.preview);
});
test('live nearby request uses real MCP distance order, one dish per restaurant and no cart mutation',{skip:!base},async()=>{
 const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:500})});assert(r.ok);
 const {token}=await r.json();const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 const chat=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message:'which hotel is near to me'})});assert(chat.ok);const raw=await chat.text();
 const event=raw.split('\n\n').find(chunk=>chunk.startsWith('event: suggestions'));assert(event,raw);
 const ds=JSON.parse(event.split('\n').find(line=>line.startsWith('data: '))!.slice(6));
 assert(ds.length>1&&ds.length<=3);assert.equal(new Set(ds.map((d:any)=>d.restaurant_name)).size,ds.length);
 assert(ds.every((d:any,i:number)=>Number.isFinite(d.distance_km)&&d.distance_km>=0&&(!i||d.distance_km>=ds[i-1].distance_km)&&d.diet==='veg'&&d.total_price<=500&&!d.allergens.includes('peanuts')&&d.allergen_data_complete));
 assert(!raw.includes('"name":"add_to_cart"'));assert(!raw.includes('event: preview'));
 const cart=await fetch(base+'/api/cart',{headers}).then(r=>r.json());assert.equal(cart.items.length,0);
});

test('authenticated catalogue lists full pages, retains range, and returns additional verified dishes',{skip:!base},async t=>{
 const account=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'nonveg',allergens:['peanuts'],city:'Bengaluru',budget:1000})});
 assert(account.ok);
 const {token}=await account.json();
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};
 let conversation_id:string|undefined;
 async function turn(message:string){
  const response=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id})});
  assert(response.ok);
  const raw=await response.text();
  const events=raw.split('\n\n').flatMap(block=>{
   const event=block.match(/^event: (.+)$/m)?.[1],data=block.match(/^data: (.+)$/m)?.[1];
   return event&&data?[{event,data:JSON.parse(data)}]:[];
  });
  const get=(event:string)=>events.find(entry=>entry.event===event)?.data;
  conversation_id=get('conversation')?.id;
  assert(!get('error'),raw);
  const tool=get('tool_start');
  assert.equal(tool?.name,'search_restaurants',raw);
  assert(events.filter(e=>e.event==='tool_start').every(e=>e.data.name==='search_restaurants'),raw);
  return {raw,args:tool.args,options:(get('suggestions')??[]) as Array<typeof suggestion>,matches:get('tool_end')?.result?.total_matches};
 }
 const first=await turn('show me 10 egg items 200 to 500 price range');
 assert.equal(first.options.length,Math.min(10,first.matches),first.raw);
 assert(first.options.length>2,first.raw);
 assert.equal(first.args.min_price,200);
 assert.equal(first.args.max_price,500);
 assert.equal(first.args.dish_diet,'eggetarian');
 assert(first.options.every(d=>d.diet==='eggetarian'&&d.total_price>=200&&d.total_price<=500));
 let shown=first.options.map(d=>d.dish_id);
 for(let page=0;page<2;page++){
  const more=await turn('show more items');
  assert.equal(more.options.length,Math.min(10,more.matches),more.raw);
  assert.deepEqual(more.args.exclude_dish_ids,shown);
  assert(more.options.every(d=>!shown.includes(d.dish_id)&&d.diet==='eggetarian'&&d.total_price>=200&&d.total_price<=500));
  if(!more.options.length)assert.match(more.raw,/no more dishes/i);
  shown=[...shown,...more.options.map(d=>d.dish_id)];
 }
 const sorted=await turn('sort by price descending');
 assert.equal(sorted.args.sort_direction,'desc');
 assert.equal(sorted.args.min_price,200);
 assert.equal(sorted.options.length,first.options.length);
 assert(sorted.options.every((d,i,a)=>i===0||a[i-1].total_price>=d.total_price));
 const named=await turn('Show me 10 butter chicken options');
 assert(named.options.length>0,named.raw);
 assert(named.options.every(d=>/butter chicken/i.test(d.name)),named.raw);
 assert.equal(named.args.dish_diet,undefined);
 const vegetarian=await turn('Show 20 vegetarian dishes between ₹100 and ₹600 in ascending order.');
 assert.equal(vegetarian.options.length,20,vegetarian.raw);
 assert(vegetarian.options.every((d,i,a)=>d.diet==='veg'&&d.total_price>=100&&d.total_price<=600&&(i===0||a[i-1].total_price<=d.total_price)));
 const cart=await fetch(base+'/api/cart',{headers}).then(r=>r.json());
 const orders=await fetch(base+'/api/orders',{headers}).then(r=>r.json());
 assert.equal(cart.items.length,0);
 assert.equal(orders.length,0);
 t.diagnostic(`Original request returned ${first.options.length} of ${first.matches} verified egg listings. The pagination turns covered ${shown.length} distinct IDs. The named browse returned ${named.options.length} butter chicken listings, and the vegetarian request returned ${vegetarian.options.length} items.`);
});

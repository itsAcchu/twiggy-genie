import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePlan,planEdit,rememberConstraints} from '../apps/backend/src/intelligence';
import {optimizeMeals,courseOf} from '../apps/backend/src/meal-planner';
import {runCatalogRequest} from '../apps/backend/src/catalog-order';
test('planner parses explicit structured meal intents and never silently drops unsupported modifiers',()=>{
 assert.deepEqual(parsePlan('Plan dinner for two people under ₹600, including a starter, main course and dessert. No peanuts.'),{people:2,courses:['starter','main','dessert']});
 assert.equal(parsePlan('Plan dinner for 99 people'),null);assert.equal(parsePlan('Plan dinner for two with no onions'),null);assert.equal(parsePlan('Plan a meal for two people with different diets'),null);
 assert.deepEqual(planEdit('make it for three people',{people:2,courses:['main']}),{people:3,courses:['main']});
 assert.equal(courseOf('Peanut Chikki (Large)'),'dessert');assert.equal(courseOf('mystery food'),undefined);
});
test('optimizer counts delivery once, uses max ETA, enforces single restaurant and all courses',()=>{
 const row=(restaurant_id:string,dish_id:string,name:string,price:number,eta_minutes:number,rating:number)=>({restaurant_id,name:restaurant_id,dish:{dish_id,name,price,total_price:price+20,eta_minutes,rating,diet:'veg',jain_friendly:false,allergen_data_complete:true,allergens:[],spice_level:'mild'}} as any);
 const rows=[row('r1','a','Medu Vada',50,20,4),row('r1','b','Masala Dosa',90,25,4.5),row('r1','c','Rasmalai',60,15,4),row('r2','d','Medu Vada',2,10,5)];
 const req={people:2,courses:['starter','main','dessert'] as const};
 const result=optimizeMeals(rows,{...req,courses:[...req.courses]},420);assert.equal(result.length,1);const p=result[0].candidate;assert.equal(p.total,420);assert.equal(p.delivery_fee,20);assert.equal(p.eta_minutes,25);assert(p.items.every(i=>i.quantity===2));assert.deepEqual(optimizeMeals(rows,{...req,courses:[...req.courses]},419),[]);
});
test('canonical constraints survive transcript truncation and retain personal diet plus allergies on a new search',()=>{
 let r=rememberConstraints(null,[],'Find vegetarian food under ₹300, no peanuts');
 for(let i=0;i<25;i++)r=rememberConstraints(r.memory,[],'thank you');
 assert.equal(r.hard.max_price,300);assert.deepEqual(r.hard.exclude_allergens,['peanuts']);
 r=rememberConstraints(r.memory,[],'Find something cheaper');assert.equal(r.hard.max_price,300);
 r=rememberConstraints(r.memory,[],'I am Jain');r=rememberConstraints(r.memory,[],'Now show non-veg dishes under ₹500');
 assert.equal(r.hard.max_price,500);assert.equal(r.hard.diet,'jain');assert.deepEqual(r.hard.exclude_allergens,['peanuts']);
});
test('recovery generalizes to another exact dish family and never mutates',async()=>{
 const calls:string[]=[];const r=await runCatalogRequest('Order paneer biryani for two',async(name,args)=>{calls.push(name);if(name==='view_cart')return {items:[],budget:500};if(args.query==='paneer biryani')return {results:[]};if(args.query==='paneer'){assert.equal(args.quantity,2);return {results:[{name:'Kitchen',dish:{dish_id:'D1',name:'Kadai Paneer',diet:'veg',price:100,total_price:220,eta_minutes:20,allergens:[],allergen_data_complete:true,jain_friendly:false,spice_level:'mild'}}]};}throw Error('unexpected tool')});
 assert.deepEqual(calls,['view_cart','search_restaurants','search_restaurants']);assert.equal(r?.suggestions?.[0].total_price,220);assert.match(r!.text,/Nothing has been added/);
});
const base=process.env.TEST_BASE_URL;
test('live intelligence chat uses real MCP, verified plans, one atomic selection, explicit consent and private telemetry',{skip:!base},async()=>{
 const fresh=async()=>{const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:1800})});assert(r.ok);return (await r.json()).token as string};
 const token=await fresh(),other=await fresh();const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};let conversation_id:string|undefined;
 const get=(path:string)=>fetch(base+path,{headers}).then(r=>r.json());
 const turn=async(message:string)=>{const r=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id})});const raw=await r.text();assert(r.ok);assert(!raw.includes('event: error'),raw);const events=raw.split('\n\n').flatMap(x=>{const e=x.match(/^event: (.+)$/m),d=x.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});conversation_id=events.find(e=>e.event==='conversation')?.data.id;return {raw,plans:events.find(e=>e.event==='meal_plans')?.data,preview:events.find(e=>e.event==='preview')?.data,tools:events.filter(e=>e.event==='tool_start').map(e=>e.data.name)}};
 const one=await turn('Plan dinner for one person under ₹1800 with a starter and main course. No peanuts.');assert(one.plans?.length,one.raw);assert.deepEqual(one.tools,['plan_meal']);assert.equal((await get('/api/cart')).items.length,0);
 const two=await turn('Make it for two people');assert(two.plans?.length,two.raw);const plan=two.plans[0];assert(plan.items.every((i:any)=>i.quantity===2&&i.diet==='veg'&&!i.allergens.includes('peanut')&&!i.allergens.includes('peanuts')));assert(plan.total<=1800);assert(plan.evidence.exclusionsVerified);
 const selected=await turn('Add meal plan 1 to my cart');assert(selected.preview,selected.raw);assert.deepEqual(selected.tools,['add_meal_to_cart','preview_order']);assert.equal(selected.preview.total,plan.total);assert.equal((await get('/api/orders')).length,0);
 const yes=await turn('yes');assert(yes.raw.includes('place_order'));assert.equal((await get('/api/orders')).length,1,yes.raw);
 const metrics=await get('/api/intelligence/metrics');assert(metrics.live.turns>=4);assert.equal(metrics.live.routes.meal_planner,2);assert(metrics.live.tool_calls>=4);
 const privateMetrics=await fetch(base+'/api/intelligence/metrics',{headers:{Authorization:'Bearer '+other}}).then(r=>r.json());assert.equal(privateMetrics.live.turns,0);
 const unauth=await fetch(base+'/api/intelligence/metrics');assert.equal(unauth.status,401);
});
test('MCP meal quote selection rejects tampered total, mixed restaurant, and stale/replayed cart versions atomically',{skip:!base},async()=>{
 const {Client}=await import('@modelcontextprotocol/sdk/client/index.js');const {StreamableHTTPClientTransport}=await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const r=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:1800})});const {token}=await r.json();const client=new Client({name:'meal-safety-test',version:'1.0.0'});
 await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}}));
 try{
  const call=async(name:string,args:Record<string,unknown>={})=>client.callTool({name,arguments:args});
  const p=await call('plan_meal',{people:1,courses:['starter','main'],max_price:1800});assert(!p.isError);const plan=(p.structuredContent as any).plans[0];assert(plan);
  const args={items:plan.items.map((i:any)=>({dish_id:i.dish_id,quantity:i.quantity})),expected_version:plan.cart_version,expected_total_paise:Math.round(plan.total*100),expected_eta_minutes:plan.eta_minutes,exclude_allergens:['peanuts'],max_price:1800};
  assert((await call('add_meal_to_cart',{...args,expected_total_paise:1})).isError);
  assert((await call('add_meal_to_cart',{...args,items:[args.items[0],args.items[0]]})).isError);
  const candidates=(await call('search_restaurants',{distinct_restaurants:true,limit:30})).structuredContent as any;
  const different=candidates.results.find((x:any)=>x.name!==plan.restaurant_name);assert(different);
  assert((await call('add_meal_to_cart',{...args,items:[args.items[0],{dish_id:different.dish.dish_id,quantity:1}]})).isError);
  const view=await call('view_cart');assert.equal((view.structuredContent as any).items.length,0);
  const added=await call('add_meal_to_cart',args);assert(!added.isError);assert.equal((added.structuredContent as any).total,plan.total);
  assert((await call('add_meal_to_cart',args)).isError);
  assert.equal(((await call('view_cart')).structuredContent as any)?.total,plan.total);
 }finally{await client.close()}
});

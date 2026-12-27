import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {Request,Response} from 'express';
import {z} from 'zod';
import {publicProfile} from './auth';
import {authenticateMcp,oauthOrigin,oauthChallenge} from './mcp-oauth';
import * as commerce from './commerce';
import {constraintsSchema,DomainError,DietSchema} from './policy';
import {db,databaseErrorCode} from './db';
import {planMeal,planSchema,addMealSchema,courseSchema} from './meal-planner';
import {User} from '@prisma/client';
const id=z.string().min(1).max(120);
const qty=z.number().int().min(1).max(100);
const quoteLimit=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional();
const dish=z.object({dish_id:id,name:z.string(),cuisine:z.string(),diet:DietSchema,jain_friendly:z.boolean(),spice_level:z.string(),allergens:z.array(z.string()),allergen_data_complete:z.boolean(),price:z.number(),rating:z.number(),prep_time_minutes:z.number()});
const restaurant=z.object({restaurant_id:id,name:z.string(),city:z.string(),rating:z.number(),cuisines:z.array(z.string())});
const cart=z.object({cart_id:id,version:z.number().int(),items:z.array(dish.extend({cart_item_id:id,quantity:qty,restaurant_id:id,restaurant_name:z.string()})),subtotal:z.number(),delivery_fee:z.number(),total:z.number(),total_paise:z.number().int(),eta_minutes:z.number(),budget:z.number(),requires_high_value_approval:z.boolean()});
const order=z.object({order_id:id,status:z.enum(['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED']),restaurant_name:z.string(),total:z.number(),eta_minutes:z.number(),created_at:z.string(),items:z.array(z.object({dish_id:id,name:z.string(),quantity:qty,price:z.number(),diet:DietSchema,jain_friendly:z.boolean(),allergens:z.array(z.string())})),events:z.array(z.object({status:z.string(),at:z.string()}))});
const profile=z.object({id,diet:z.string(),allergens:z.array(z.string()),city:z.string(),address:z.string(),budget:z.number(),latitude:z.number(),longitude:z.number()});
export {searchSchema} from './search-compiler';
import {searchSchema} from './search-compiler';
function serverFor(u:User){
 const server=new McpServer({name:'twiggy-genie',version:'1.0.0'});
 function tool<I extends z.ZodRawShape,O extends z.ZodRawShape>(name:string,description:string,input:z.ZodObject<I>,output:z.ZodObject<O>,fn:(args:z.infer<z.ZodObject<I>>)=>Promise<unknown>|unknown,readOnlyHint=false){
  (server.registerTool as (name:string,config:any,callback:(args:any)=>Promise<any>)=>unknown).call(server,name,{description,inputSchema:input.shape,outputSchema:output.shape,annotations:{readOnlyHint,destructiveHint:name==='cancel_order'||name==='remove_from_cart'||name==='place_order'||name==='replace_cart_item'||name==='update_cart',openWorldHint:false}},async(args:any)=>{
   const start=Date.now();let success=false;
   try{const value=output.parse(await fn(input.parse(args)));success=true;return {structuredContent:value,content:[{type:'text' as const,text:JSON.stringify(value)}]}}
   catch(e){const dbCode=databaseErrorCode(e);if(dbCode)console.error('MCP database failure',name,dbCode);const error=e instanceof DomainError?{code:e.code,message:e.message,...(e.details?{details:e.details}:{})}:e instanceof z.ZodError?{code:'INVALID_INPUT',message:'Input or output validation failed'}:{code:'INTERNAL_ERROR',message:'Operation failed'};return {isError:true,content:[{type:'text' as const,text:JSON.stringify(error)}]}}
   finally{await db.toolLog.create({data:{userId:u.id,name,success,durationMs:Date.now()-start}}).catch(()=>{})}
  })
 }
 tool('search_restaurants','Search available restaurants and matching dishes. Set menu_only to browse the catalogue for later, including closed restaurants, without actionable availability. Use min_price and max_price for total INR including delivery. Use max_eta_minutes, diet and exclude_allergens to narrow results. Set limit for page size and exclude_dish_ids for items previously shown in the same search. total_matches counts eligible items after exclusions. Optional dish_id selects one exact catalogue item; quantity quotes that many portions plus one delivery fee. Set dish_name_only for an exact named-dish search with catalogue spelling correction. Optional browse_city searches at the supported city centre without changing the delivery profile or the cart. Optional dish_diet filters the exact dish category, without overriding profile restrictions. sort_by distance ranks nearest to the saved profile coordinates; sort_by price ranks by total price including delivery; sort_direction controls ascending or descending order; distinct_restaurants returns one eligible dish per restaurant. Returns only eligible matches. A nonempty coverage.unsupported means the requested exclusions cannot be verified; never treat missing tags as safe.',searchSchema,z.object({results:z.array(restaurant.extend({dish:dish.extend({eta_minutes:z.number(),total_price:z.number()}),distance_km:z.number()})),total_matches:z.number(),coverage:z.object({unsupported:z.array(z.string())}).optional(),availability:z.object({reason:z.literal('city_closed'),next_opening_ist:z.string()}).optional()}),a=>commerce.search(u,a),true);
 tool('get_menu','Get a restaurant menu with dietary eligibility. Ineligible items must not be added.',z.object({restaurant_id:id}),restaurant.extend({is_open:z.boolean(),deliverable:z.boolean(),dishes:z.array(dish.extend({eligible:z.boolean(),reason:z.string(),eta_minutes:z.number()}))}),a=>commerce.menu(u,a.restaurant_id),true);
 tool('get_user_profile','Retrieve authenticated user food constraints.',z.object({}),profile,()=>publicProfile(u),true);
 tool('view_cart','Read current cart and total INR.',z.object({}),cart,()=>commerce.viewCart(u.id),true);
 tool('add_to_cart','Add eligible dish; include user-requested constraints. Quantity is additive.',constraintsSchema.extend({dish_id:id,quantity:qty.default(1),max_dish_total_paise:quoteLimit,spice_level:searchSchema.shape.spice_level,expected_version:z.number().int().nonnegative().optional()}),cart,a=>commerce.mutateCart(u.id,{kind:'add',dish_id:a.dish_id,quantity:a.quantity,expected_version:a.expected_version,spice_level:a.spice_level,max_dish_total_paise:a.max_dish_total_paise},constraintsSchema.parse(a)));
 tool('update_cart','Set absolute quantity of a cart item.',constraintsSchema.extend({cart_item_id:id,quantity:qty,expected_version:z.number().int().nonnegative().optional()}),cart,a=>commerce.mutateCart(u.id,{kind:'update',cart_item_id:a.cart_item_id,quantity:a.quantity,expected_version:a.expected_version},constraintsSchema.parse(a)));
 tool('remove_from_cart','Remove a cart item.',z.object({cart_item_id:id,expected_version:z.number().int().nonnegative().optional()}),cart,a=>commerce.mutateCart(u.id,{kind:'remove',cart_item_id:a.cart_item_id,expected_version:a.expected_version}));
 tool('replace_cart_item','Atomically replace a cart item, preserving quantity unless specified.',constraintsSchema.extend({cart_item_id:id,dish_id:id,quantity:qty.optional(),expected_version:z.number().int().nonnegative().optional(),max_dish_total_paise:quoteLimit,spice_level:searchSchema.shape.spice_level}),cart,a=>commerce.mutateCart(u.id,{kind:'replace',cart_item_id:a.cart_item_id,dish_id:a.dish_id,quantity:a.quantity,expected_version:a.expected_version,spice_level:a.spice_level,max_dish_total_paise:a.max_dish_total_paise},constraintsSchema.parse(a)));
 const evidenceSchema=z.object({budget:z.number(),etaLimit:z.number().optional(),diet:z.string(),excluded:z.array(z.string()),catalogueAllergensChecked:z.boolean(),dietVerified:z.boolean(),exclusionsVerified:z.boolean()});
 const meal=z.object({label:z.enum(['value','fastest','rating']),restaurant_name:z.string(),items:z.array(dish.extend({course:courseSchema,quantity:qty,restaurant_name:z.string(),total_price:z.number(),eta_minutes:z.number()})),subtotal:z.number(),delivery_fee:z.number(),total:z.number(),eta_minutes:z.number(),rating:z.number(),cart_version:z.number().int(),expires_at:z.string(),evidence:evidenceSchema});
 tool('plan_meal','Read-only single-restaurant meal combinations. Select 1–6 people and requested courses; one portion of each course per person unless optional course_quantities specifies counts (1–6 per course). Optional revision pins unchanged courses and constrains a replacement. Returns exact fee-inclusive quotes; explicitly choose a plan before adding.',planSchema,z.object({plans:z.array(meal),reason:z.enum(['cart_not_empty','city_closed','no_combination','allergen_coverage']).optional(),availability:z.object({reason:z.literal('city_closed'),next_opening_ist:z.string()}).optional()}),a=>planMeal(u,a),true);
 tool('add_meal_to_cart','Atomically add a user-selected meal quote to an empty unchanged cart. Include all original constraints, quoted total paise, ETA and cart version. No order is placed.',addMealSchema,cart,a=>commerce.addMeal(u.id,a,constraintsSchema.parse(a)));
 tool('preview_order','Generate validated order preview. Show user the total and obtain explicit approval before place_order. High-value orders require separate approval through the web interface.',constraintsSchema,cart.extend({confirmation_id:id,expires_at:z.string(),approval_url:z.string().nullable()}),a=>commerce.preview(u.id,a));
 tool('place_order','Place a simulated order only after explicit user confirmation of the latest preview. Requires a valid unexpired single-use confirmation ID.',z.object({confirmation_id:id}),order,a=>commerce.place(u.id,a.confirmation_id));
 tool('track_order','Track an order belonging to the authenticated user.',z.object({order_id:id}),order,a=>commerce.track(u.id,a.order_id),true);
 tool('cancel_order','Cancel an eligible order belonging to the authenticated user.',z.object({order_id:id}),order,a=>commerce.cancel(u.id,a.order_id));
 return server;
}
export async function handleMcp(req:Request,res:Response){
 try{
  const user=await authenticateMcp(req);
  const origin=req.headers.origin;
  if(origin&&origin!==process.env.PUBLIC_ORIGIN&&origin!==process.env.WEB_ORIGIN&&!/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin)){res.status(403).json({error:'Origin not allowed'});return}
  if(req.method!=='POST'){res.status(405).set('Allow','POST').end();return}
  const server=serverFor(user);const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
  res.on('close',()=>{void transport.close();void server.close()});
  await server.connect(transport);await transport.handleRequest(req,res,req.body);
 }catch(e){if(!res.headersSent){const status=e instanceof DomainError?e.status:500;if(status===401){const origin=oauthOrigin();res.set('WWW-Authenticate',origin?oauthChallenge(origin):'Bearer')}res.status(status).json({jsonrpc:'2.0',error:{code:-32000,message:status===401?'Unauthorized':'Request failed'},id:null})}}
}

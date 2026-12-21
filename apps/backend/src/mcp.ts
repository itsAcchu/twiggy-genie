import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {Request,Response} from 'express';
import {z} from 'zod';
import {auth,publicProfile} from './auth';
import * as commerce from './commerce';
import {constraintsSchema,DomainError,DietSchema} from './policy';
import {db} from './db';
import {User} from '@prisma/client';
const id=z.string().min(1).max(120);
const qty=z.number().int().min(1).max(100);
const dish=z.object({dish_id:id,name:z.string(),cuisine:z.string(),diet:DietSchema,jain_friendly:z.boolean(),spice_level:z.string(),allergens:z.array(z.string()),allergen_data_complete:z.boolean(),price:z.number(),rating:z.number(),prep_time_minutes:z.number()});
const restaurant=z.object({restaurant_id:id,name:z.string(),city:z.string(),rating:z.number(),cuisines:z.array(z.string())});
const cart=z.object({cart_id:id,version:z.number().int(),items:z.array(dish.extend({cart_item_id:id,quantity:qty,restaurant_id:id,restaurant_name:z.string()})),subtotal:z.number(),delivery_fee:z.number(),total:z.number(),total_paise:z.number().int(),eta_minutes:z.number(),budget:z.number(),requires_high_value_approval:z.boolean()});
const order=z.object({order_id:id,status:z.enum(['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED']),restaurant_name:z.string(),total:z.number(),eta_minutes:z.number(),created_at:z.string(),items:z.array(z.object({dish_id:id,name:z.string(),quantity:qty,price:z.number(),diet:DietSchema,jain_friendly:z.boolean(),allergens:z.array(z.string())})),events:z.array(z.object({status:z.string(),at:z.string()}))});
const profile=z.object({id,diet:z.string(),allergens:z.array(z.string()),city:z.string(),address:z.string(),budget:z.number(),latitude:z.number(),longitude:z.number()});
export const searchSchema=constraintsSchema.extend({dish_diet:DietSchema.optional(),sort_by:z.enum(['distance','recommended','price']).optional(),distinct_restaurants:z.boolean().optional(),query:z.string().max(120).optional(),cuisine:z.string().max(80).optional(),spice_level:z.enum(['mild','medium','hot','extra_hot']).optional(),min_rating:z.number().min(0).max(5).optional(),limit:z.number().int().min(1).max(30).optional(),restaurant_id:id.optional()});
function serverFor(u:User){
 const server=new McpServer({name:'twiggy-genie',version:'1.0.0'});
 function tool<I extends z.ZodRawShape,O extends z.ZodRawShape>(name:string,description:string,input:z.ZodObject<I>,output:z.ZodObject<O>,fn:(args:z.infer<z.ZodObject<I>>)=>Promise<unknown>|unknown,readOnlyHint=false){
  (server.registerTool as (name:string,config:any,callback:(args:any)=>Promise<any>)=>unknown).call(server,name,{description,inputSchema:input.shape,outputSchema:output.shape,annotations:{readOnlyHint,destructiveHint:name==='cancel_order'||name==='remove_from_cart'||name==='place_order',openWorldHint:false}},async(args:any)=>{
   const start=Date.now();let success=false;
   try{const value=output.parse(await fn(input.parse(args)));success=true;return {structuredContent:value,content:[{type:'text' as const,text:JSON.stringify(value)}]}}
   catch(e){const error=e instanceof DomainError?{code:e.code,message:e.message}:e instanceof z.ZodError?{code:'INVALID_INPUT',message:'Input or output validation failed'}:{code:'INTERNAL_ERROR',message:'Operation failed'};return {isError:true,content:[{type:'text' as const,text:JSON.stringify(error)}]}}
   finally{await db.toolLog.create({data:{userId:u.id,name,success,durationMs:Date.now()-start}}).catch(()=>{})}
  })
 }
 tool('search_restaurants','Search available restaurants and matching dishes. Use max_price as total INR including delivery, max_eta_minutes, diet and exclude_allergens. Optional dish_diet filters the exact dish category, without overriding profile restrictions. sort_by distance ranks nearest to the saved profile coordinates; sort_by price ranks by total price including delivery; distinct_restaurants returns one eligible dish per restaurant. Returns only eligible matches.',searchSchema,z.object({results:z.array(restaurant.extend({dish:dish.extend({eta_minutes:z.number(),total_price:z.number()}),distance_km:z.number()})),total_matches:z.number(),availability:z.object({reason:z.literal('city_closed'),next_opening_ist:z.string()}).optional()}),a=>commerce.search(u,a),true);
 tool('get_menu','Get a restaurant menu with dietary eligibility. Ineligible items must not be added.',z.object({restaurant_id:id}),restaurant.extend({is_open:z.boolean(),deliverable:z.boolean(),dishes:z.array(dish.extend({eligible:z.boolean(),reason:z.string(),eta_minutes:z.number()}))}),a=>commerce.menu(u,a.restaurant_id),true);
 tool('get_user_profile','Retrieve authenticated user food constraints.',z.object({}),profile,()=>publicProfile(u),true);
 tool('view_cart','Read current cart and total INR.',z.object({}),cart,()=>commerce.viewCart(u.id),true);
 tool('add_to_cart','Add eligible dish; include user-requested constraints. Quantity is additive.',constraintsSchema.extend({dish_id:id,quantity:qty.default(1),expected_version:z.number().int().nonnegative().optional()}),cart,a=>commerce.mutateCart(u.id,{kind:'add',dish_id:a.dish_id,quantity:a.quantity,expected_version:a.expected_version},constraintsSchema.parse(a)));
 tool('update_cart','Set absolute quantity of a cart item.',constraintsSchema.extend({cart_item_id:id,quantity:qty}),cart,a=>commerce.mutateCart(u.id,{kind:'update',cart_item_id:a.cart_item_id,quantity:a.quantity},constraintsSchema.parse(a)));
 tool('remove_from_cart','Remove a cart item.',z.object({cart_item_id:id}),cart,a=>commerce.mutateCart(u.id,{kind:'remove',cart_item_id:a.cart_item_id}));
 tool('replace_cart_item','Atomically replace a cart item, preserving quantity unless specified.',constraintsSchema.extend({cart_item_id:id,dish_id:id,quantity:qty.optional()}),cart,a=>commerce.mutateCart(u.id,{kind:'replace',cart_item_id:a.cart_item_id,dish_id:a.dish_id,quantity:a.quantity},constraintsSchema.parse(a)));
 tool('preview_order','Generate validated order preview. Show user the total and obtain explicit approval before place_order. High-value orders require separate approval through the web interface.',constraintsSchema,cart.extend({confirmation_id:id,expires_at:z.string(),approval_url:z.string().nullable()}),a=>commerce.preview(u.id,a));
 tool('place_order','Place a simulated order only after explicit user confirmation of the latest preview. Requires a valid unexpired single-use confirmation ID.',z.object({confirmation_id:id}),order,a=>commerce.place(u.id,a.confirmation_id));
 tool('track_order','Track an order belonging to the authenticated user.',z.object({order_id:id}),order,a=>commerce.track(u.id,a.order_id),true);
 tool('cancel_order','Cancel an eligible order belonging to the authenticated user.',z.object({order_id:id}),order,a=>commerce.cancel(u.id,a.order_id));
 return server;
}
export async function handleMcp(req:Request,res:Response){
 try{
  const user=await auth(req.headers.authorization);
  const origin=req.headers.origin;
  if(origin&&origin!==process.env.PUBLIC_ORIGIN&&origin!==process.env.WEB_ORIGIN&&!/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin)){res.status(403).json({error:'Origin not allowed'});return}
  if(req.method!=='POST'){res.status(405).set('Allow','POST').end();return}
  const server=serverFor(user);const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
  res.on('close',()=>{void transport.close();void server.close()});
  await server.connect(transport);await transport.handleRequest(req,res,req.body);
 }catch(e){if(!res.headersSent){const status=e instanceof DomainError?e.status:500;res.status(status).json({jsonrpc:'2.0',error:{code:-32000,message:status===401?'Unauthorized':'Request failed'},id:null})}}
}

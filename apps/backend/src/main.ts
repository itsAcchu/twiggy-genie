import 'reflect-metadata';
import {Module,Controller,Get,Post,Patch,Delete,Body,Req,Res,Param,Query,HttpException,ExceptionFilter,Catch,ArgumentsHost} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {Request,Response} from 'express';
import express from 'express';
import helmet from 'helmet';
import {rateLimit,ipKeyGenerator} from 'express-rate-limit';
import {z} from 'zod';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {db,databaseErrorCode} from './db';
import {authenticateRequest,createEval,register,login,publicProfile,updateProfile} from './auth';
import {handleMcp,searchSchema} from './mcp';
import {authenticateMcp,oauthOrigin,oauthRouter,consentDetails,consentDecision,listMcpConnections,disconnectMcp,MCP_SCOPE} from './mcp-oauth';
import {decodeSearchQuery} from './rest-search-query';
import * as c from './commerce';
import {constraintsSchema,DomainError,fail,sha} from './policy';
import {chat} from './agent';
import {catalogueQuality} from './catalog-quality';
import {intelligenceMetrics} from './intelligence-metrics';
import * as groups from './group-cart';
import {speechConfig,synthesizeSpeechDetailed} from './speech';
import {genieLanguages} from '../../../packages/guide/languages';
import {tr} from './reply-language';
import {browseCatalog,catalogQuery,dishDetails} from './catalog';
import {paymentsEnabled,startPayment,finishPayment} from './payments';
import {googleEnabled,beginGoogle,googleCallback,completeGoogle} from './google-auth';
import {durableAuthLimit,emailKey} from './auth-rate';
import * as security from './security';
import {guestGuide,guideInput} from './guest-guide';
const user=authenticateRequest;
// Invalid bearer strings cannot create independent limiter buckets. Keep a
// coarse IP limit before authentication and charge valid requests per account.
const accountRateKey=async(req:Request)=>{
 try{return 'account:'+(await user(req)).id}
 catch{return 'unauthenticated:'+ipKeyGenerator(req.ip??'unknown')}
};
const mcpAccountRateKey=async(req:Request)=>{try{return 'account:'+(await authenticateMcp(req)).id}catch{return 'unauthenticated:'+ipKeyGenerator(req.ip??'unknown')}};
const rate=(name:string,defaultValue:number)=>{
 const value=Number(process.env[name]??defaultValue);
 return Number.isSafeInteger(value)&&value>0&&value<=100000?value:defaultValue;
};
const id=z.string().min(1).max(120);
const qty=z.coerce.number().int().min(1).max(100);
const sse=(res:Response)=>{res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.flushHeaders();return (event:string,data:unknown)=>{if(!res.writableEnded&&!res.destroyed)res.write('event: '+event+'\ndata: '+JSON.stringify(data)+'\n\n')}};
@Catch()
class Errors implements ExceptionFilter{catch(e:unknown,host:ArgumentsHost){const res=host.switchToHttp().getResponse<Response>();if(res.headersSent){res.end();return}if(e instanceof DomainError)res.status(e.status).json({code:e.code,message:e.message,...(e.details?{details:e.details}:{})});else if(e instanceof z.ZodError)res.status(400).json({code:'INVALID_INPUT',message:'Invalid input',issues:e.issues.map(i=>({path:i.path,message:i.message}))});else if(e instanceof HttpException)res.status(e.getStatus()).json({code:'HTTP_ERROR',message:e.message});else{console.error('Request failed',databaseErrorCode(e)??(e instanceof Error?e.name:'unknown'));res.status(500).json({code:'INTERNAL_ERROR',message:'Request failed'})}}}
@Controller()
class Api{
 @Get('api/mcp/connections') async mcpConnections(@Req() r:Request,@Res({passthrough:true}) res:Response){res.set('Cache-Control','no-store');return listMcpConnections((await user(r)).id)}
 @Delete('api/mcp/connections/:id') async mcpDisconnect(@Req() r:Request,@Param('id') id:string){return disconnectMcp((await user(r)).id,z.string().uuid().parse(id))}
 @Get('api/mcp/consent/:id') async mcpConsent(@Req() r:Request,@Param('id') id:string,@Res({passthrough:true}) res:Response){res.set('Cache-Control','no-store');return consentDetails(await user(r),id)}
 @Post('api/mcp/consent/:id') async mcpApprove(@Req() r:Request,@Param('id') id:string,@Body() b:unknown,@Res({passthrough:true}) res:Response){res.set('Cache-Control','no-store');return consentDecision(await user(r),id,z.object({allow:z.boolean()}).parse(b).allow,r.headers.authorization!.split(' ')[1])}
 @Get('health/live') live(){return {status:'ok'}}
 @Get('health/ready') async ready(){await db.$queryRaw`SELECT 1`;return {status:'ready'}}
 @Post('api/guide') guide(@Body() b:unknown){return guestGuide(guideInput.parse(b))}
 @Post('api/eval/token') evalToken(@Body() b:unknown){return createEval(b)}
 @Post('api/auth/register') signup(@Body() b:unknown){return register(b)}
 @Post('api/auth/login') signin(@Body() b:unknown){return login(b)}
 @Get('api/auth/security/config') securityConfig(){return {mfa:security.mfaAvailable(),reset:security.resetAvailable()}}
 @Post('api/auth/mfa/verify') mfaVerify(@Body() b:unknown){return security.verifyMfa(b)}
 @Post('api/auth/mfa/setup') async mfaSetup(@Req() r:Request,@Body() b:unknown){return security.beginMfa((await user(r)).id,r.headers.authorization!.split(' ')[1],b)}
 @Post('api/auth/mfa/enable') async mfaEnable(@Req() r:Request,@Body() b:unknown){return security.confirmMfa((await user(r)).id,r.headers.authorization!.split(' ')[1],b)}
 @Post('api/auth/mfa/disable') async mfaDisable(@Req() r:Request,@Body() b:unknown){return security.disableMfa((await user(r)).id,r.headers.authorization!.split(' ')[1],b)}
 @Post('api/auth/mfa/change-password') async passwordChange(@Req() r:Request,@Body() b:unknown){return security.changePassword((await user(r)).id,r.headers.authorization!.split(' ')[1],b)}
 @Post('api/auth/forgot-password') forgot(@Body() b:unknown){return security.requestReset(b)}
 @Post('api/auth/reset-password') reset(@Body() b:unknown){return security.resetPassword(b)}
 @Get('api/auth/google/config') googleConfig(){return {enabled:googleEnabled()}}
 @Get('api/auth/google/start') async googleStart(@Res() res:Response){res.redirect(await beginGoogle(res))}
 @Post('api/auth/google/link/start') async googleLink(@Req() r:Request,@Res({passthrough:true}) res:Response){const u=await user(r);if(u.isEval)fail('FORBIDDEN','Demo accounts cannot link Google',403);return {url:await beginGoogle(res,u.id)}}
 @Get('api/auth/google/callback') async googleReturn(@Req() r:Request,@Res() res:Response,@Query() q:unknown){await googleCallback(r,res,q)}
 @Post('api/auth/google/complete') async googleComplete(@Req() r:Request,@Res({passthrough:true}) res:Response,@Body() b:unknown){return completeGoogle(r,res,b)}
 @Post('api/auth/logout') async logout(@Req() r:Request){await user(r);await db.apiToken.updateMany({where:{hash:sha(r.headers.authorization!.split(' ')[1])},data:{revokedAt:new Date()}});return {ok:true}}
 @Get('api/profile') async profile(@Req() r:Request){return publicProfile(await user(r))}
 @Patch('api/profile') async patchProfile(@Req() r:Request,@Body() b:unknown){return updateProfile((await user(r)).id,b)}
 @Post('api/groups') async groupCreate(@Req() r:Request){return groups.createGroup(await user(r))}
 @Get('api/groups/:id') async groupGet(@Req() r:Request,@Param('id') key:string){return groups.getGroup(await user(r),z.string().uuid().parse(key))}
 @Get('api/groups/:id/search') async groupFind(@Req() r:Request,@Param('id') key:string,@Query('q') q?:string){return groups.groupSearch(await user(r),z.string().uuid().parse(key),z.string().max(100).optional().parse(q))}
 @Post('api/groups/:id/items') async groupItem(@Req() r:Request,@Param('id') key:string,@Body() b:unknown){const x=z.object({dish_id:id,quantity:z.number().int().min(0).max(100)}).parse(b);return groups.contribute(await user(r),z.string().uuid().parse(key),x.dish_id,x.quantity)}
 @Post('api/groups/:id/import') async groupImport(@Req() r:Request,@Param('id') key:string){return groups.importGroup(await user(r),z.string().uuid().parse(key))}
 @Get('api/catalog') async catalog(@Req() r:Request,@Query() q:unknown){return browseCatalog(await user(r),catalogQuery.parse(q))}
 @Get('api/catalog/:id') async detail(@Req() r:Request,@Param('id') key:string){return dishDetails(await user(r),id.parse(key))}
 @Get('api/payments/config') async paymentConfig(@Req() r:Request){await user(r);return {razorpay_test_enabled:paymentsEnabled()}}
 @Post('api/payments/checkout') async paymentCheckout(@Req() r:Request,@Body() b:unknown){const u=await user(r);const x=z.object({confirmation_id:id}).parse(b);return startPayment(u.id,x.confirmation_id)}
 @Post('api/payments/verify') async paymentVerify(@Req() r:Request,@Body() b:unknown){const u=await user(r);const x=z.object({confirmation_id:id,razorpay_order_id:z.string().regex(/^order_[A-Za-z0-9]+$/).max(100),razorpay_payment_id:z.string().regex(/^pay_[A-Za-z0-9]+$/).max(100),razorpay_signature:z.string().regex(/^[a-f0-9]{64}$/i)}).parse(b);return finishPayment(u.id,x)}
 @Get('api/restaurants') async search(@Req() r:Request,@Query() q:Record<string,string>){return c.search(await user(r),searchSchema.parse(decodeSearchQuery(q)))}
 @Get('api/restaurants/:id/menu') async menu(@Req() r:Request,@Param('id') key:string){return c.menu(await user(r),id.parse(key))}
 @Get('api/cart') async cart(@Req() r:Request){return c.viewCart((await user(r)).id)}
 @Post('api/cart/items') async add(@Req() r:Request,@Body() b:unknown){const x=constraintsSchema.extend({dish_id:id,quantity:qty.default(1),expected_version:z.number().int().nonnegative().optional()}).parse(b);return c.mutateCart((await user(r)).id,{kind:'add',dish_id:x.dish_id,quantity:x.quantity,expected_version:x.expected_version},constraintsSchema.parse(x))}
 @Patch('api/cart/items/:id') async edit(@Req() r:Request,@Param('id') key:string,@Body() b:unknown){const x=z.object({quantity:qty,expected_version:z.number().int().nonnegative().optional()}).parse(b);return c.mutateCart((await user(r)).id,{kind:'update',cart_item_id:key,quantity:x.quantity,expected_version:x.expected_version})}
 @Delete('api/cart/items/:id') async remove(@Req() r:Request,@Param('id') key:string,@Body() b:unknown){const x=z.object({expected_version:z.number().int().nonnegative().optional()}).parse(b??{});return c.mutateCart((await user(r)).id,{kind:'remove',cart_item_id:key,expected_version:x.expected_version})}
 @Post('api/orders/preview') async preview(@Req() r:Request,@Body() b:unknown){return c.preview((await user(r)).id,constraintsSchema.parse(b??{}))}
 @Get('api/orders/confirmations/:id') async confirmation(@Req() r:Request,@Param('id') key:string){return c.confirmationDetails((await user(r)).id,key)}
 @Post('api/orders/approve-high-value') async approve(@Req() r:Request,@Body() b:unknown){const x=z.object({confirmation_id:id,acknowledge:z.literal(true)}).parse(b);return c.approveHighValue((await user(r)).id,x.confirmation_id)}
 @Post('api/orders') async place(@Req() r:Request,@Body() b:unknown){const x=z.object({confirmation_id:id}).parse(b);return c.place((await user(r)).id,x.confirmation_id)}
 @Get('api/orders') async orders(@Req() r:Request){return c.orders((await user(r)).id)}
 @Get('api/orders/:id') async track(@Req() r:Request,@Param('id') key:string){return c.track((await user(r)).id,key)}
 @Post('api/orders/:id/cancel') async cancel(@Req() r:Request,@Param('id') key:string){return c.cancel((await user(r)).id,key)}
 @Post('api/orders/:id/reorder') async reorder(@Req() r:Request,@Param('id') key:string){return c.reorder((await user(r)).id,key)}
 @Get('api/orders/:id/events') async events(@Req() r:Request,@Res() res:Response,@Param('id') key:string){
  const u=await user(r);const order=await c.track(u.id,key);const emit=sse(res);emit('order',order);let closed=false;res.on('close',()=>{closed=true});while(!closed&&!res.writableEnded){if(['DELIVERED','CANCELLED'].includes((await c.track(u.id,key)).status))break;await new Promise(r=>setTimeout(r,2000));if(!closed)emit('order',await c.track(u.id,key))}if(!closed){emit('order',await c.track(u.id,key));res.end()}
 }
 @Get('api/speech/config') async speechConfig(@Req() r:Request){await user(r);return speechConfig()}
 @Post('api/speech') async speech(@Req() r:Request,@Res() res:Response,@Body() b:unknown){const u=await user(r);const {bytes,provider}=await synthesizeSpeechDetailed(u.id,b);res.set({'Content-Type':'audio/wav','Cache-Control':'no-store','Content-Length':String(bytes.length),'X-TTS-Provider':provider});res.status(200).send(bytes)}
 @Get('api/intelligence/catalogue-quality') async quality(@Req() r:Request,@Res({passthrough:true}) res:Response){await user(r);res.set('Cache-Control','no-store');return catalogueQuality()}
 @Get('api/intelligence/metrics') async intelligence(@Req() r:Request,@Res({passthrough:true}) res:Response,@Query('window') window:unknown){res.set('Cache-Control','no-store');const u=await user(r);return intelligenceMetrics(u.id,z.enum(['recent','today','7d','30d']).default('recent').parse(window))}
 @Get('api/conversations') async list(@Req() r:Request){return db.conversation.findMany({where:{userId:(await user(r)).id},orderBy:{updatedAt:'desc'},take:30})}
 @Post('api/chat') async agent(@Req() r:Request,@Res() res:Response,@Body() b:unknown){
  const u=await user(r);const x=z.object({message:z.string().trim().min(1).max(1500),conversation_id:id.optional(),response_language:z.enum(genieLanguages).default('en')}).parse(b);const emit=sse(res);const disconnect=new AbortController();
  res.once('close',()=>disconnect.abort());
  try{await chat(u,r.headers.authorization!.split(' ')[1],x,emit,disconnect.signal)}catch(e){console.error('Agent request failed',databaseErrorCode(e)??(e instanceof Error?e.name:'unknown'));emit('error',{message:tr(x.response_language,'Genie could not finish this request. Please retry or check your cart.')})}finally{emit('done',{});res.end()}
 }
}
@Module({controllers:[Api]}) class AppModule{}
async function main(){
 const app=await NestFactory.create(AppModule,{bodyParser:false});
 const raw=app.getHttpAdapter().getInstance() as express.Express;
 if(process.env.TRUST_PROXY==='1')raw.set('trust proxy',1);
 raw.disable('x-powered-by');raw.use(helmet({contentSecurityPolicy:false}));
 raw.use(express.json({limit:'128kb'}));
 raw.use('/api/eval/token',rateLimit({windowMs:60000,limit:rate('EVAL_TOKEN_RATE_LIMIT',60),standardHeaders:'draft-8',legacyHeaders:false}));
 raw.use('/api/auth',(_req,res,next)=>{res.set('Cache-Control','no-store');next()});
 const authMessage={code:'RATE_LIMITED',message:'Too many attempts. Please wait before trying again.'};
 const standard={standardHeaders:'draft-8' as const,legacyHeaders:false,message:authMessage};
 raw.post('/api/auth/register',durableAuthLimit('signup-ip',5,3600000));
 raw.post('/api/auth/login',durableAuthLimit('login-ip',60,900000),durableAuthLimit('login-email',20,900000,emailKey),rateLimit({...standard,windowMs:900000,limit:10,skipSuccessfulRequests:true}),rateLimit({...standard,windowMs:900000,limit:5,skipSuccessfulRequests:true,keyGenerator:req=>sha(ipKeyGenerator(req.ip??'unknown')+'|'+(typeof req.body?.email==='string'?req.body.email.trim().toLowerCase().slice(0,200):'invalid'))}));
 raw.use('/api/auth/mfa',durableAuthLimit('mfa-ip',15,600000));
 raw.post('/api/auth/forgot-password',durableAuthLimit('forgot-ip',8,3600000),durableAuthLimit('forgot-email',3,3600000,emailKey));
 raw.post('/api/auth/reset-password',durableAuthLimit('reset-ip',10,900000));
 raw.use('/api/auth/google',durableAuthLimit('google-ip',25,600000));

 raw.use('/api/groups',rateLimit({windowMs:60000,limit:120}));
 raw.use('/api/payments',rateLimit({windowMs:60000,limit:30}));
 raw.post('/api/guide',durableAuthLimit('guest-guide-ip',30,600000));
 raw.post('/api/speech',rateLimit({windowMs:60000,limit:30}));
 const chatLimit=rate('CHAT_RATE_LIMIT',12),mcpLimit=rate('MCP_RATE_LIMIT',180);
 raw.use('/api/chat',rateLimit({windowMs:60000,limit:rate('CHAT_IP_RATE_LIMIT',Math.max(120,chatLimit))}),
  rateLimit({windowMs:60000,limit:chatLimit,keyGenerator:accountRateKey}));
 if(process.env.WEB_ORIGIN)app.enableCors({origin:process.env.WEB_ORIGIN,methods:['GET','POST','PATCH','DELETE','OPTIONS'],allowedHeaders:['Authorization','Content-Type','Accept','MCP-Protocol-Version'],exposedHeaders:['X-TTS-Provider']});
 const issuer=oauthOrigin();
 if(issuer){
  raw.use(oauthRouter(issuer));
  // RFC 9728 root fallback for clients that do not probe the path-specific URL.
  raw.get('/.well-known/oauth-protected-resource',(_req,res)=>res.set('Access-Control-Allow-Origin','*').json({resource:issuer+'/mcp',authorization_servers:[issuer+'/'],scopes_supported:[MCP_SCOPE],resource_name:'Twiggy Genie'}));
 }
 raw.use('/api/mcp',rateLimit({windowMs:60000,limit:60}));
 raw.use('/mcp',rateLimit({windowMs:60000,limit:rate('MCP_IP_RATE_LIMIT',Math.max(1800,mcpLimit))}),
  rateLimit({windowMs:60000,limit:mcpLimit,keyGenerator:mcpAccountRateKey}),handleMcp);

 app.useGlobalFilters(new Errors());
 const staticDir=resolve(process.env.WEB_STATIC_DIR??'apps/web/out');
 if(existsSync(staticDir))raw.use(express.static(staticDir,{extensions:['html'],index:'index.html'}));
 await app.init();
 await app.listen(Number(process.env.PORT??3001),'0.0.0.0');
 let simulationRunning=false;
 const timer=setInterval(()=>{if(simulationRunning)return;simulationRunning=true;void c.simulate().catch(e=>console.warn('Order simulator failed',databaseErrorCode(e)??(e instanceof DomainError?e.code:'unknown'))).finally(()=>{simulationRunning=false})},5000);timer.unref();
 const authCleanup=setInterval(()=>{void db.authRateBucket.deleteMany({where:{expiresAt:{lte:new Date()}}}).catch(()=>{});void db.authChallenge.deleteMany({where:{expiresAt:{lte:new Date()}}}).catch(()=>{});void db.mcpOAuthFlow.deleteMany({where:{expiresAt:{lte:new Date()}}}).catch(()=>{});void db.mcpOAuthGrant.deleteMany({where:{expiresAt:{lte:new Date()}}}).catch(()=>{})},300000);authCleanup.unref();
 app.enableShutdownHooks();
}
main().catch(e=>{console.error(e);process.exitCode=1});

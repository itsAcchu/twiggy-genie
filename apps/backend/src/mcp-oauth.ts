// MCP OAuth is deliberately separate from website/API bearer sessions.
// No token is placed in a browser URL. Only one-use flow IDs and codes travel in redirects.
import {randomBytes} from 'node:crypto';
import express,{type Request} from 'express';
import {mcpAuthRouter,createOAuthMetadata,getOAuthProtectedResourceMetadataUrl} from '@modelcontextprotocol/sdk/server/auth/router.js';
import type {OAuthServerProvider} from '@modelcontextprotocol/sdk/server/auth/provider.js';
import type {OAuthClientInformationFull} from '@modelcontextprotocol/sdk/shared/auth.js';
import {InvalidClientMetadataError,InvalidGrantError,InvalidRequestError,InvalidScopeError,InvalidTokenError} from '@modelcontextprotocol/sdk/server/auth/errors.js';
import {atomic,db} from './db';
import {authenticateRequest} from './auth';
import {fail,sha} from './policy';
import {mfaAvailable,seal,unseal} from './security';
import {z} from 'zod';
import type {Prisma,User} from '@prisma/client';

export const MCP_SCOPE='twiggy:mcp';
const flowKey=z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const random=()=>randomBytes(32).toString('base64url');
const accessSeconds=3600,grantMs=30*86400000,flowMs=10*60000,codeMs=2*60000;
const loopback=(host:string)=>['localhost','127.0.0.1','[::1]'].includes(host);
export function oauthOrigin(value=process.env.PUBLIC_ORIGIN??(process.env.NODE_ENV==='production'?'':'http://localhost:3001')){
 try{const url=new URL(value);return !url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash&&(url.protocol==='https:'||(url.protocol==='http:'&&loopback(url.hostname)))?url.origin:null}catch{return null}
}
export function validOAuthRedirect(value:string){
 try{const url=new URL(value);return value.length<=2048&&!url.username&&!url.password&&!url.hash&&(url.protocol==='https:'||(url.protocol==='http:'&&loopback(url.hostname)))}catch{return false}
}
export function verifyResource(expected:string,resource?:URL){
 if(resource&&resource.href!==expected)throw new InvalidRequestError('Invalid resource');
}
export function verifyScopes(scopes?:string[]){
 if(scopes?.some(s=>s!==MCP_SCOPE))throw new InvalidScopeError('Unsupported scope');
}
export function callbackUrl(redirect:string,issuer:string,state:string|null,reply:{code:string}|{error:string}){
 const url=new URL(redirect);url.searchParams.delete('code');url.searchParams.delete('error');url.searchParams.delete('state');
 for(const [key,value] of Object.entries(reply))url.searchParams.set(key,value);
 if(state!==null)url.searchParams.set('state',state);
 url.searchParams.set('iss',issuer);
 return url.href;
}
function tokens(){
 const access='mcp_'+random(),refresh='refresh_'+random();
 return {access,refresh,accessHash:sha(access),refreshHash:sha(refresh),accessExpiresAt:new Date(Date.now()+accessSeconds*1000)};
}
function tokenReply(t:ReturnType<typeof tokens>,expiresAt=t.accessExpiresAt){return {access_token:t.access,refresh_token:t.refresh,token_type:'Bearer' as const,expires_in:Math.max(0,Math.floor((expiresAt.getTime()-Date.now())/1000)),scope:MCP_SCOPE}}
async function clientRecord(id:string){
 if(id.length>120)return undefined;
 const row=await db.mcpOAuthClient.findUnique({where:{id}});
 if(!row)return undefined;
 const metadata=row.metadata as unknown as OAuthClientInformationFull;
 return {...metadata,...(row.encryptedSecret?{client_secret:unseal(row.encryptedSecret,'mcp-client:'+id).toString('utf8')}:{})};
}
export function createMcpOAuthProvider(origin:string):OAuthServerProvider{
 const resource=origin+'/mcp';
 return {
  clientsStore:{
   getClient:clientRecord,
   async registerClient(input){
    const client=input as OAuthClientInformationFull;
    const method=client.token_endpoint_auth_method??'client_secret_post';
    if(!['none','client_secret_post'].includes(method)||(!client.client_id)||!client.redirect_uris.length||client.redirect_uris.length>8||!client.redirect_uris.every(validOAuthRedirect)||client.grant_types?.some(g=>!['authorization_code','refresh_token'].includes(g))||client.response_types?.some(v=>v!=='code'))throw new InvalidClientMetadataError('Register an HTTPS or loopback callback and an authorization-code client');
    if(method==='client_secret_post'&&(!client.client_secret||!mfaAvailable()))throw new InvalidClientMetadataError('Use public client authentication (none) or configure server client-secret encryption');
    verifyScopes(client.scope?.split(' '));
    const metadata={client_id:client.client_id,client_id_issued_at:client.client_id_issued_at,client_name:(client.client_name||'External assistant').slice(0,100),redirect_uris:client.redirect_uris,token_endpoint_auth_method:method,grant_types:['authorization_code','refresh_token'],response_types:['code'],scope:MCP_SCOPE,...(method==='client_secret_post'?{client_secret_expires_at:client.client_secret_expires_at}: {})};
    const clean=JSON.parse(JSON.stringify(metadata)) as Prisma.InputJsonObject;
    await db.mcpOAuthClient.create({data:{id:client.client_id,metadata:clean,encryptedSecret:method==='client_secret_post'?seal(Buffer.from(client.client_secret!),'mcp-client:'+client.client_id):null}});
    return {...metadata,...(method==='client_secret_post'?{client_secret:client.client_secret}: {})};
   }
  },
  async authorize(client,params,res){
   verifyResource(resource,params.resource);verifyScopes(params.scopes);
   if(!/^[A-Za-z0-9_-]{43}$/.test(params.codeChallenge)||!validOAuthRedirect(params.redirectUri)||(params.state?.length??0)>2048)throw new InvalidRequestError('Invalid authorization request');
   const key=random();
   await db.mcpOAuthFlow.create({data:{id:sha(key),clientId:client.client_id,redirectUri:params.redirectUri,state:params.state,challenge:params.codeChallenge,resource,expiresAt:new Date(Date.now()+flowMs)}});
   res.redirect(303,origin+'/?mcp_connect='+key);
  },
  async challengeForAuthorizationCode(client,code){
   const flow=await db.mcpOAuthFlow.findUnique({where:{codeHash:sha(code)}});
   if(!flow||!flow.userId||flow.clientId!==client.client_id||flow.resource!==resource||flow.expiresAt<=new Date())throw new InvalidGrantError('Invalid or expired authorization code');
   return flow.challenge;
  },
  async exchangeAuthorizationCode(client,code,_verifier,redirectUri,requested){
   verifyResource(resource,requested);
   const t=tokens();
   await atomic(async tx=>{
    const flow=await tx.mcpOAuthFlow.findUnique({where:{codeHash:sha(code)}});
    if(!flow||!flow.userId||flow.clientId!==client.client_id||flow.resource!==resource||flow.redirectUri!==redirectUri||flow.expiresAt<=new Date())throw new InvalidGrantError('Invalid or expired authorization code');
    const consumed=await tx.mcpOAuthFlow.deleteMany({where:{id:flow.id,codeHash:sha(code)}});
    if(consumed.count!==1)throw new InvalidGrantError('Authorization code already used');
    await tx.mcpOAuthGrant.create({data:{clientId:flow.clientId,userId:flow.userId,resource,accessHash:t.accessHash,refreshHash:t.refreshHash,accessExpiresAt:t.accessExpiresAt,expiresAt:new Date(Date.now()+grantMs)}});
   });
   return tokenReply(t);
  },
  async exchangeRefreshToken(client,refresh,scopes,requested){
   verifyResource(resource,requested);verifyScopes(scopes);
   const t=tokens();
   const expiry=await atomic(async tx=>{
    const grant=await tx.mcpOAuthGrant.findUnique({where:{refreshHash:sha(refresh)}});
    if(!grant||grant.clientId!==client.client_id||grant.resource!==resource||grant.expiresAt<=new Date())throw new InvalidGrantError('Invalid or expired refresh token');
    const accessExpiresAt=new Date(Math.min(t.accessExpiresAt.getTime(),grant.expiresAt.getTime()));
    const updated=await tx.mcpOAuthGrant.updateMany({where:{id:grant.id,refreshHash:sha(refresh)},data:{accessHash:t.accessHash,refreshHash:t.refreshHash,accessExpiresAt}});
    if(updated.count!==1)throw new InvalidGrantError('Refresh token already used');
    return accessExpiresAt;
   });
   return tokenReply(t,expiry);
  },
  async verifyAccessToken(token){
   const grant=await db.mcpOAuthGrant.findUnique({where:{accessHash:sha(token)}});
   if(!grant||grant.resource!==resource||grant.accessExpiresAt<=new Date()||grant.expiresAt<=new Date())throw new InvalidTokenError('Invalid or expired MCP token');
   return {token,clientId:grant.clientId,scopes:[MCP_SCOPE],resource:new URL(resource),expiresAt:Math.floor(grant.accessExpiresAt.getTime()/1000)};
  },
  async revokeToken(client,request){
   await db.mcpOAuthGrant.deleteMany({where:{clientId:client.client_id,OR:[{accessHash:sha(request.token)},{refreshHash:sha(request.token)}]}});
  }
 };
}
export function oauthRouter(origin:string){
 const provider=createMcpOAuthProvider(origin),issuerUrl=new URL(origin+'/'),scopesSupported=[MCP_SCOPE];
 const options={provider,issuerUrl,scopesSupported};
 const router=express.Router();
 // The SDK advertises only client_secret_post for revocation, but public
 // PKCE clients can revoke as well. Publish only locally usable auth methods.
 const methods=mfaAvailable()?['client_secret_post','none']:['none'];
 const metadata={...createOAuthMetadata(options),token_endpoint_auth_methods_supported:methods,revocation_endpoint_auth_methods_supported:methods};
 router.get('/.well-known/oauth-authorization-server',(_req,res)=>res.set('Access-Control-Allow-Origin','*').json(metadata));
 router.use(mcpAuthRouter({...options,resourceServerUrl:new URL(origin+'/mcp'),resourceName:'Twiggy Genie',clientRegistrationOptions:{clientSecretExpirySeconds:0}}));
 return router;
}
export function oauthChallenge(origin:string){
 return 'Bearer resource_metadata="'+getOAuthProtectedResourceMetadataUrl(new URL(origin+'/mcp'))+'", scope="'+MCP_SCOPE+'"';
}
const authCache=new WeakMap<Request,Promise<User>>();
export function authenticateMcp(req:Request):Promise<User>{
 const token=req.headers.authorization?.match(/^Bearer (mcp_[A-Za-z0-9_-]{43})$/i)?.[1];
 if(!token)return authenticateRequest(req);
 let result=authCache.get(req);
 if(!result){result=(async()=>{
  const origin=oauthOrigin();
  const grant=await db.mcpOAuthGrant.findUnique({where:{accessHash:sha(token)},include:{user:true}});
  if(!origin||!grant||grant.resource!==origin+'/mcp'||grant.accessExpiresAt<=new Date()||grant.expiresAt<=new Date())return fail('UNAUTHORIZED','Invalid or expired MCP token',401);
  return grant.user;
 })();authCache.set(req,result)}
 return result;
}
async function pendingFlow(id:string){
 const key=flowKey.parse(id);
 const f=await db.mcpOAuthFlow.findUnique({where:{id:sha(key)},include:{client:true}});
 if(!f||f.expiresAt<=new Date()||f.codeHash||f.resource!==oauthOrigin()+'/mcp')return fail('MCP_LINK_EXPIRED','Connection request expired. Start again in your assistant.',400);
 return f;
}
export async function consentDetails(user:User,id:string){
 const f=await pendingFlow(id);
 const meta=f.client.metadata as unknown as OAuthClientInformationFull;
 return {client:meta.client_name??'External assistant',callback:new URL(f.redirectUri).origin,account:user.email};
}
export async function consentDecision(user:User,id:string,allow:boolean,sessionToken:string){
 const f=await pendingFlow(id),origin=oauthOrigin()!;
 const code=random();
 await atomic(async tx=>{
  // Recheck active website session inside the transaction, including concurrent password reset.
  const session=await tx.apiToken.findUnique({where:{hash:sha(sessionToken)}});
  if(!session||session.userId!==user.id||session.revokedAt||session.expiresAt<=new Date())return fail('UNAUTHORIZED','Sign in again',401);
  const where={id:f.id,codeHash:null,expiresAt:{gt:new Date()}};
  const changed=allow?await tx.mcpOAuthFlow.updateMany({where,data:{codeHash:sha(code),userId:user.id,expiresAt:new Date(Date.now()+codeMs)}}):await tx.mcpOAuthFlow.deleteMany({where});
  if(changed.count!==1)return fail('MCP_LINK_EXPIRED','Connection request already used or expired',400);
 });
 return {redirect:callbackUrl(f.redirectUri,origin+'/',f.state,allow?{code}:{error:'access_denied'})};
}
export async function listMcpConnections(userId:string){
 const rows=await db.mcpOAuthGrant.findMany({where:{userId,expiresAt:{gt:new Date()}},include:{client:true},orderBy:{createdAt:'desc'},take:100});
 return rows.map(g=>({id:g.id,client:(g.client.metadata as unknown as OAuthClientInformationFull).client_name??'External assistant',created_at:g.createdAt,expires_at:g.expiresAt}));
}
export async function disconnectMcp(userId:string,id:string){
 await db.mcpOAuthGrant.deleteMany({where:{id,userId}});return {ok:true};
}

import {createHash,randomBytes} from 'node:crypto';
import {createRemoteJWKSet,jwtVerify,JWTVerifyGetKey} from 'jose';
import {Request,Response} from 'express';
import {z} from 'zod';
import {Prisma} from '@prisma/client';
import {atomic,db} from './db';
import {profileData,profileSchema} from './auth';
import {finishPrimary} from './security';
import {fail,sha} from './policy';

const COOKIE='twiggy_google_flow',ttl=10*60*1000;
const random=()=>randomBytes(32).toString('base64url');
const jwks=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
type Identity={subject:string;email:string};
function config(){
 const clientId=process.env.GOOGLE_CLIENT_ID,secret=process.env.GOOGLE_CLIENT_SECRET;
 if(!clientId||!secret)return null;
 try{const url=new URL(process.env.PUBLIC_ORIGIN??'http://localhost:3001');if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||!(url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname))))return null;
 return {clientId,secret,origin:url.origin,redirectUri:url.origin+'/api/auth/google/callback',secure:url.protocol==='https:'}}catch{return null}
}
export const googleEnabled=()=>Boolean(config());
function settings(){return config()??fail('GOOGLE_DISABLED','Google sign-in is not configured',503)}
function cookie(req:Request){return req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)}
function cookieOptions(secure:boolean){return {httpOnly:true,secure,sameSite:'lax' as const,path:'/api/auth/google'}}
export async function verifyGoogleToken(token:string,clientId:string,nonce:string,key:JWTVerifyGetKey=jwks):Promise<Identity>{
 const {payload}=await jwtVerify(token,key,{issuer:['https://accounts.google.com','accounts.google.com'],audience:clientId,algorithms:['RS256'],requiredClaims:['sub','exp','iat','nonce','email','email_verified'],maxTokenAge:'10m'});
 const email=typeof payload.email==='string'?payload.email.toLowerCase():'';
 if(payload.nonce!==nonce||payload.email_verified!==true||typeof payload.sub!=='string'||!payload.sub||payload.sub.length>255||!z.string().email().max(200).safeParse(email).success||(payload.azp!==undefined&&payload.azp!==clientId))return fail('GOOGLE_INVALID_IDENTITY','Google identity could not be verified',401);
 return {subject:payload.sub,email};
}
export async function beginGoogle(res:Response,linkUserId?:string){
 const cfg=settings(),state=random(),browser=random(),verifier=random(),nonce=random();
 await db.googleLoginAttempt.deleteMany({where:{expiresAt:{lte:new Date()}}});
 await db.googleLoginAttempt.create({data:{stateHash:sha(state),browserHash:sha(browser),verifier,nonce,linkUserId,expiresAt:new Date(Date.now()+ttl)}});
 res.cookie(COOKIE,browser,{...cookieOptions(cfg.secure),maxAge:ttl});res.set('Cache-Control','no-store');
 const params=new URLSearchParams({client_id:cfg.clientId,redirect_uri:cfg.redirectUri,response_type:'code',scope:'openid email',state,nonce,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',prompt:'select_account'});
 return 'https://accounts.google.com/o/oauth2/v2/auth?'+params;
}
export async function googleCallback(req:Request,res:Response,query:unknown){
 const cfg=settings();
 try{
  const parsed=z.object({state:z.string().regex(/^[A-Za-z0-9_-]{43}$/),code:z.string().min(1).max(4096)}).parse(query);
  const browser=cookie(req);if(!browser||!/^[A-Za-z0-9_-]{43}$/.test(browser))throw Error('missing browser');
  const attempt=await db.googleLoginAttempt.findFirst({where:{stateHash:sha(parsed.state),browserHash:sha(browser),stage:'STARTED',expiresAt:{gt:new Date()}}});
  if(!attempt)throw Error('invalid state');
  const claim=await db.googleLoginAttempt.updateMany({where:{stateHash:attempt.stateHash,stage:'STARTED',expiresAt:{gt:new Date()}},data:{stage:'EXCHANGING'}});if(claim.count!==1)throw Error('replayed state');
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code:parsed.code,client_id:cfg.clientId,client_secret:cfg.secret,redirect_uri:cfg.redirectUri,grant_type:'authorization_code',code_verifier:attempt.verifier}),signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('token exchange');
  const tokens=await response.json();if(typeof tokens.id_token!=='string')throw Error('missing identity');
  const identity=await verifyGoogleToken(tokens.id_token,cfg.clientId,attempt.nonce);
  await db.googleLoginAttempt.update({where:{stateHash:attempt.stateHash},data:{stage:'VERIFIED',subject:identity.subject,email:identity.email,verifier:'',nonce:'',expiresAt:new Date(Date.now()+ttl)}});
  res.cookie(COOKIE,browser,{...cookieOptions(cfg.secure),maxAge:ttl});res.set('Cache-Control','no-store');res.redirect(cfg.origin+'/?google=complete');
 }catch{res.clearCookie(COOKIE,cookieOptions(cfg.secure));res.set('Cache-Control','no-store');res.redirect(cfg.origin+'/?google=error')}
}
export async function completeGoogle(req:Request,res:Response,body:unknown){
 const cfg=settings(),browser=cookie(req);
 if(req.headers.origin&&req.headers.origin!==cfg.origin)return fail('GOOGLE_INVALID_ORIGIN','Invalid sign-in origin',403);
 if(!browser||!/^[A-Za-z0-9_-]{43}$/.test(browser))return fail('GOOGLE_SESSION_EXPIRED','Google sign-in expired. Start again.',401);
 const result=await completeGoogleAttempt(sha(browser),body);
 res.set('Cache-Control','no-store');
 if('token' in result||'mfa_required' in result)res.clearCookie(COOKIE,cookieOptions(cfg.secure));
 return result;
}
// One-time consumption and account changes share a transaction. Verified email alone never links a password account.
export async function completeGoogleAttempt(browserHash:string,body:unknown){
 try{return await atomic(async tx=>{
  const a=await tx.googleLoginAttempt.findFirst({where:{browserHash,stage:'VERIFIED',expiresAt:{gt:new Date()}}});
  if(!a?.subject||!a.email)return fail('GOOGLE_SESSION_EXPIRED','Google sign-in expired. Start again.',401);
  let u=await tx.user.findUnique({where:{googleSubject:a.subject}});
  if(a.linkUserId){
   const local=await tx.user.findUnique({where:{id:a.linkUserId}});
   if(!local||local.isEval||local.email!==a.email||(u&&u.id!==local.id)||(local.googleSubject&&local.googleSubject!==a.subject))return fail('GOOGLE_LINK_CONFLICT','Google account must match your signed-in account email and cannot be linked elsewhere.',409);
   u=await tx.user.update({where:{id:local.id},data:{googleSubject:a.subject}});
  }else if(!u){
   if(await tx.user.findUnique({where:{email:a.email}}))return fail('GOOGLE_LINK_REQUIRED','This email already has an account. Sign in with your password and link Google in Preferences.',409);
   if(!body||typeof body!=='object'||!('profile' in body))return {onboarding:true as const,email:a.email};
   const p=profileSchema.parse((body as {profile:unknown}).profile);
   u=await tx.user.create({data:{...profileData(p),email:a.email,googleSubject:a.subject}});
  }
  const consumed=await tx.googleLoginAttempt.deleteMany({where:{stateHash:a.stateHash,stage:'VERIFIED',expiresAt:{gt:new Date()}}});
  if(consumed.count!==1)return fail('GOOGLE_SESSION_EXPIRED','Google sign-in expired. Start again.',401);
  return finishPrimary(tx,u);
 })}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')return fail('GOOGLE_LINK_CONFLICT','Account already exists. Sign in again or link from Preferences.',409);throw e}
}

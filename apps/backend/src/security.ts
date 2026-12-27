import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {Prisma,User} from '@prisma/client';
import QRCode from 'qrcode';
import {z} from 'zod';
import {atomic,db} from './db';
import {issueToken,passwordHash,verifyPassword} from './auth';
import {fail,sha} from './policy';
import {strongPassword} from '../../../packages/security/password';
const ttl=5*60_000;
const random=()=>randomBytes(32).toString('base64url');
const tokenSchema=z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes:Buffer){let n=0,bits=0,out='';for(const b of bytes){n=(n<<8)|b;bits+=8;while(bits>=5){out+=alphabet[(n>>>(bits-5))&31];bits-=5}}if(bits)out+=alphabet[(n<<(5-bits))&31];return out}
export function totp(secret:Buffer,step:bigint){const counter=Buffer.alloc(8);counter.writeBigUInt64BE(step);const mac=createHmac('sha1',secret).update(counter).digest(),offset=mac[mac.length-1]&15;return String((mac.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0')}
export function matchingStep(secret:Buffer,code:string,last:bigint|null,now=Date.now()){
 if(!/^\d{6}$/.test(code))return null;
 const step=BigInt(Math.floor(now/30000));
 for(const t of [step,step-1n,step+1n])if(t>=0n&&(last===null||t>last)&&timingSafeEqual(Buffer.from(totp(secret,t)),Buffer.from(code)))return t;
 return null;
}
function key(){const value=process.env.AUTH_MFA_KEY??'';return /^[a-fA-F0-9]{64}$/.test(value)?Buffer.from(value,'hex'):null}
export const mfaAvailable=()=>Boolean(key());
function encryptionKey(){return key()??fail('MFA_UNAVAILABLE','Authenticator security is not configured. Contact support.',503)}
export function seal(secret:Buffer,userId:string){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryptionKey(),iv);cipher.setAAD(Buffer.from(userId));return Buffer.concat([iv,cipher.update(secret),cipher.final(),cipher.getAuthTag()]).toString('base64url')}
export function unseal(value:string,userId:string){const bytes=Buffer.from(value,'base64url');const decipher=createDecipheriv('aes-256-gcm',encryptionKey(),bytes.subarray(0,12));decipher.setAAD(Buffer.from(userId));decipher.setAuthTag(bytes.subarray(-16));return Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()])}
async function challenge(tx:Prisma.TransactionClient,userId:string,purpose:string,secret?:string,life=ttl){
 const token=random();
 await tx.authChallenge.deleteMany({where:{expiresAt:{lte:new Date()}}});
 await tx.authChallenge.create({data:{hash:sha(token),userId,purpose,secret,expiresAt:new Date(Date.now()+life)}});
 return token;
}
export async function finishPrimary(tx:Prisma.TransactionClient,u:User){
 if(u.mfaSecret){encryptionKey();return {mfa_required:true as const,challenge:await challenge(tx,u.id,'login')}}
 return {token:await issueToken(u.id,tx)}
}
async function revoke(tx:Prisma.TransactionClient,userId:string){
 await tx.apiToken.updateMany({where:{userId,revokedAt:null},data:{revokedAt:new Date()}});
 await tx.mcpOAuthGrant.deleteMany({where:{userId}});
 await tx.mcpOAuthFlow.deleteMany({where:{userId}});
 await tx.authChallenge.deleteMany({where:{userId}});
 await tx.googleLoginAttempt.deleteMany({where:{linkUserId:userId}});
}
export async function verifyMfa(input:unknown){
 const x=z.object({challenge:tokenSchema,code:z.string().trim().min(6).max(32)}).parse(input);
 const result=await atomic(async tx=>{
  const a=await tx.authChallenge.findUnique({where:{hash:sha(x.challenge)},include:{user:true}});
  if(!a||a.purpose!=='login'||a.expiresAt<=new Date()||a.attempts>=5||!a.user.mfaSecret)return null;
  const failed=await tx.authChallenge.aggregate({where:{userId:a.userId,purpose:'login',createdAt:{gt:new Date(Date.now()-ttl)}},_sum:{attempts:true}});
  if((failed._sum.attempts??0)>=10)return null;
  const code=x.code.replace(/-/g,'').toUpperCase(),u=a.user;
  const step=matchingStep(unseal(u.mfaSecret!,u.id),code,u.mfaLastStep);
  const recovery=sha(code),recovered=u.recoveryCodes.includes(recovery);
  if(step===null&&!recovered){await tx.authChallenge.update({where:{hash:a.hash},data:{attempts:{increment:1}}});return null}
  await tx.user.update({where:{id:u.id},data:step!==null?{mfaLastStep:step}:{recoveryCodes:{set:u.recoveryCodes.filter(c=>c!==recovery)}}});
  await tx.authChallenge.delete({where:{hash:a.hash}});
  return {token:await issueToken(u.id,tx)};
 });
 return result??fail('INVALID_MFA','Invalid, expired or already used code. Sign in again after five failed attempts.',401)
}
async function reauthenticate(tx:Prisma.TransactionClient,u:User,bearer:string,password?:string){
 if(u.isEval)fail('FORBIDDEN','Demo accounts cannot change account security',403);
 const session=await tx.apiToken.findUnique({where:{hash:sha(bearer)}});
 if(!session||session.userId!==u.id||session.revokedAt||session.expiresAt<=new Date())fail('UNAUTHORIZED','Sign in again',401);
 if(u.passwordHash){if(!password||!await verifyPassword(password,u.passwordHash))fail('INVALID_CREDENTIALS','Enter your current password',401)}
 else if(Date.now()-session!.createdAt.getTime()>ttl)fail('REAUTH_REQUIRED','Sign in with Google again before changing security settings',403);
}
export async function beginMfa(userId:string,bearer:string,input:unknown){
 const x=z.object({password:z.string().max(128).optional()}).parse(input);
 const secret=randomBytes(20);
 const result=await atomic(async tx=>{
  const u=await tx.user.findUniqueOrThrow({where:{id:userId}});
  await reauthenticate(tx,u,bearer,x.password);
  if(u.mfaSecret)fail('MFA_ALREADY_ENABLED','Authenticator is already enabled',409);
  await tx.authChallenge.deleteMany({where:{userId,purpose:'enroll'}});
  return {challenge:await challenge(tx,userId,'enroll',seal(secret,userId),10*60_000),email:u.email};
 });
 const manual_key=base32(secret),uri='otpauth://totp/Twiggy%20Genie:'+encodeURIComponent(result.email)+'?'+new URLSearchParams({secret:manual_key,issuer:'Twiggy Genie',algorithm:'SHA1',digits:'6',period:'30'});
 return {challenge:result.challenge,manual_key,qr:await QRCode.toDataURL(uri,{width:240,margin:4,errorCorrectionLevel:'M'})};
}
export async function confirmMfa(userId:string,bearer:string,input:unknown){
 const x=z.object({challenge:tokenSchema,code:z.string().regex(/^\d{6}$/)}).parse(input);
 const result=await atomic(async tx=>{
  const a=await tx.authChallenge.findUnique({where:{hash:sha(x.challenge)},include:{user:true}});
  const session=await tx.apiToken.findUnique({where:{hash:sha(bearer)}});
  if(!session||session.userId!==userId||session.revokedAt||session.expiresAt<=new Date()||!a||a.userId!==userId||a.purpose!=='enroll'||a.expiresAt<=new Date()||a.attempts>=5||!a.secret||a.user.mfaSecret)return null;
  const step=matchingStep(unseal(a.secret,userId),x.code,null);
  if(step===null){await tx.authChallenge.update({where:{hash:a.hash},data:{attempts:{increment:1}}});return null}
  const recovery_codes=Array.from({length:10},()=>randomBytes(10).toString('hex').toUpperCase().match(/.{5}/g)!.join('-'));
  await tx.user.update({where:{id:userId},data:{mfaSecret:a.secret,mfaLastStep:step,recoveryCodes:recovery_codes.map(c=>sha(c.replace(/-/g,'')))}});
  await revoke(tx,userId);
  return {recovery_codes,token:await issueToken(userId,tx)};
 });
 return result??fail('INVALID_MFA','Invalid or expired setup code. Start setup again after five attempts.',401);
}
function emailConfig(){
 const apiKey=process.env.RESEND_API_KEY,from=process.env.AUTH_EMAIL_FROM;
 try{const url=new URL(process.env.PUBLIC_ORIGIN??'http://localhost:3001');if(!apiKey||!from||url.pathname!=='/'||url.username||url.password||url.search||url.hash||!(url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname))))return null;
 return {apiKey,from,origin:url.origin}}catch{return null}
}
export const resetAvailable=()=>Boolean(emailConfig());
async function sendMail(to:string,subject:string,text:string){
 const cfg=emailConfig();if(!cfg)return;
 const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+cfg.apiKey,'Content-Type':'application/json'},body:JSON.stringify({from:cfg.from,to:[to],subject,text}),signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('Email delivery failed');
}
export async function requestReset(input:unknown){
 const {email}=z.object({email:z.string().email().max(200)}).parse(input);
 const cfg=emailConfig();if(!cfg)return fail('RESET_DISABLED','Password recovery email is not configured',503);
 // Identical response regardless of existence; no mail or token data in application logs.
 void (async()=>{
  const result=await atomic(async tx=>{
   const u=await tx.user.findUnique({where:{email:email.toLowerCase()}});
   if(!u?.passwordHash||u.isEval)return null;
   // Avoid invalidating an existing valid reset link on repeated requests.
   const recent=await tx.authChallenge.findFirst({where:{userId:u.id,purpose:'reset',createdAt:{gt:new Date(Date.now()-60000)},expiresAt:{gt:new Date()}}});
   if(recent)return null;
   return {email:u.email,token:await challenge(tx,u.id,'reset',undefined,15*60_000)};
  });
  if(result)await sendMail(result.email,'Reset your Twiggy Genie password','Open this link to reset your password within 15 minutes: '+cfg.origin+'/#reset='+result.token+'\nIf you did not request this, ignore this email.');
 })().catch(()=>console.error('Password recovery email could not be queued or sent'));
 return {ok:true};
}
export async function resetPassword(input:unknown){
 const x=z.object({token:tokenSchema,password:z.string().max(128),confirm_password:z.string().max(128)}).parse(input);
 if(x.password!==x.confirm_password)fail('PASSWORD_MISMATCH','Passwords do not match');
 const result=await atomic(async tx=>{
  const a=await tx.authChallenge.findUnique({where:{hash:sha(x.token)},include:{user:true}});
  if(!a||a.purpose!=='reset'||a.expiresAt<=new Date()||!a.user.passwordHash)return null;
  if(!strongPassword(x.password,a.user.email))fail('WEAK_PASSWORD','Choose a stronger password (at least 15 characters; avoid common passwords and your email username)');
  await tx.user.update({where:{id:a.userId},data:{passwordHash:await passwordHash(x.password)}});
  await revoke(tx,a.userId);return a.user.email;
 });
 if(!result)return fail('INVALID_RESET','Reset link expired or already used. Request another.',400);
 void sendMail(result,'Twiggy Genie password changed','Your password was changed and previous sessions were signed out. If this was not you, contact support.').catch(()=>console.error('Password change notification failed'));
 return {ok:true};
}
function secondFactor(u:User,raw:string){
 if(!u.mfaSecret)return true;
 const code=raw.trim().replace(/-/g,'').toUpperCase();
 return matchingStep(unseal(u.mfaSecret,u.id),code,u.mfaLastStep)!==null||u.recoveryCodes.includes(sha(code));
}
export async function disableMfa(userId:string,bearer:string,input:unknown){
 const x=z.object({password:z.string().max(128).optional(),code:z.string().min(6).max(32)}).parse(input);
 return atomic(async tx=>{
  const u=await tx.user.findUniqueOrThrow({where:{id:userId}});
  await reauthenticate(tx,u,bearer,x.password);
  if(!u.mfaSecret||!secondFactor(u,x.code))fail('INVALID_MFA','Enter a valid unused authenticator or recovery code',401);
  await tx.user.update({where:{id:userId},data:{mfaSecret:null,mfaLastStep:null,recoveryCodes:{set:[]}}});
  await revoke(tx,userId);return {token:await issueToken(userId,tx)};
 });
}
export async function changePassword(userId:string,bearer:string,input:unknown){
 const x=z.object({password:z.string().max(128),new_password:z.string().max(128),confirm_password:z.string().max(128),code:z.string().max(32).optional()}).parse(input);
 return atomic(async tx=>{
  const u=await tx.user.findUniqueOrThrow({where:{id:userId}});
  if(!u.passwordHash)fail('PASSWORD_UNAVAILABLE','This account uses Google sign-in',400);
  await reauthenticate(tx,u,bearer,x.password);
  if(u.mfaSecret&&!secondFactor(u,x.code??''))fail('INVALID_MFA','Enter a valid unused authenticator or recovery code',401);
  if(x.new_password!==x.confirm_password)fail('PASSWORD_MISMATCH','Passwords do not match');
  if(!strongPassword(x.new_password,u.email))fail('WEAK_PASSWORD','Choose a stronger password (at least 15 characters; avoid common passwords and your email username)');
  if(x.new_password===x.password)fail('PASSWORD_UNCHANGED','Choose a different password');
  const code=(x.code??'').trim().replace(/-/g,'').toUpperCase();
  const step=u.mfaSecret?matchingStep(unseal(u.mfaSecret,u.id),code,u.mfaLastStep):null;
  await tx.user.update({where:{id:userId},data:{passwordHash:await passwordHash(x.new_password),...(u.mfaSecret?{mfaLastStep:step??u.mfaLastStep,recoveryCodes:{set:u.recoveryCodes.filter(c=>c!==sha(code))}}:{})}});
  await revoke(tx,userId);return {token:await issueToken(userId,tx)};
 });
}

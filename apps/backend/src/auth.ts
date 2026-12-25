import {atomic,db} from './db';
import type {Prisma} from '@prisma/client';
import {DietSchema,fail,normalizeAllergens,sha} from './policy';
import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import type {Request} from 'express';
import {promisify} from 'node:util';
import {finishPrimary} from './security';
import {strongPassword} from '../../../packages/security/password';
import cities from '../../../packages/guide/cities.json';
export const profileSchema=z.object({diet:DietSchema,allergens:z.array(z.string().min(1).max(60)).max(30),city:z.string().min(1).max(60),budget:z.number().positive().max(100000),address:z.string().max(300).optional(),latitude:z.number().min(-90).max(90).optional(),longitude:z.number().min(-180).max(180).optional()});
export const signupSchema=profileSchema.extend({email:z.string().email().max(200),password:z.string().max(128),confirm_password:z.string().max(128)});
export function profileData(p:z.infer<typeof profileSchema>){
 const city=cities.find(x=>x.city.toLowerCase()===p.city.trim().toLowerCase()||(x.city==='Bengaluru'&&p.city.toLowerCase()==='bangalore'));
 if(!city)fail('INVALID_CITY','Choose a supported city');
 return {diet:p.diet,allergens:normalizeAllergens(p.allergens),city:city!.city,budgetPaise:Math.round(p.budget*100),address:p.address??'Synthetic city-centre delivery address',latitude:p.latitude??city!.latitude,longitude:p.longitude??city!.longitude};
}
const derive=promisify(scrypt);
export async function passwordHash(p:string){const salt=randomBytes(16).toString('hex');return salt+':'+(await derive(p,salt,64) as Buffer).toString('hex')}
export async function verifyPassword(p:string,hash:string){const [salt,v]=hash.split(':');const valid=/^[a-f0-9]{32}$/.test(salt)&&/^[a-f0-9]{128}$/.test(v??'');const actual=await derive(p,valid?salt:'0'.repeat(32),64) as Buffer;return valid&&timingSafeEqual(Buffer.from(v,'hex'),actual)}
export async function issueToken(userId:string,client:Pick<Prisma.TransactionClient,'apiToken'>=db){const token=randomBytes(32).toString('base64url'); await client.apiToken.create({data:{hash:sha(token),userId,expiresAt:new Date(Date.now()+7*86400000)}});return token}
export async function createEval(input:unknown){const p=profileSchema.parse(input);const u=await db.user.create({data:{...profileData(p),email:randomBytes(16).toString('hex')+'@eval.twiggy.invalid',isEval:true}});return {token:await issueToken(u.id)}}
export async function register(input:unknown){const p=signupSchema.parse(input);const email=p.email.toLowerCase();if(p.password!==p.confirm_password)fail('PASSWORD_MISMATCH','Passwords do not match');if(!strongPassword(p.password,email))fail('WEAK_PASSWORD','Choose a stronger password (at least 15 characters; avoid common passwords and your email username)');if(await db.user.findUnique({where:{email}}))fail('EMAIL_EXISTS','Email already registered',409);const hash=await passwordHash(p.password);try{return await atomic(async tx=>{const u=await tx.user.create({data:{...profileData(p),email,passwordHash:hash}});return {token:await issueToken(u.id,tx)}})}catch(e){if(typeof e==='object'&&e&&'code' in e&&e.code==='P2002')fail('EMAIL_EXISTS','Email already registered',409);throw e}}
export async function login(input:unknown){const p=z.object({email:z.string().email().max(200),password:z.string().max(128)}).parse(input);const u=await db.user.findUnique({where:{email:p.email.toLowerCase()}});const matched=await verifyPassword(p.password,u?.passwordHash??'invalid');if(!u?.passwordHash||!matched)fail('INVALID_CREDENTIALS','Invalid email or password',401);return atomic(async tx=>{const current=await tx.user.findUniqueOrThrow({where:{id:u!.id}});if(current.passwordHash!==u!.passwordHash)return fail('INVALID_CREDENTIALS','Invalid email or password',401);return finishPrimary(tx,current)})}
export async function auth(header?:string){const match=header?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i);if(!match)fail('UNAUTHORIZED','Bearer token required',401);const record=await db.apiToken.findUnique({where:{hash:sha(match![1])},include:{user:true}});if(!record||record.revokedAt||record.expiresAt<=new Date())fail('UNAUTHORIZED','Invalid or expired token',401);return record!.user}
// Reuse the verified identity within one HTTP request only. A fresh request
// always checks expiry/revocation. This also lets rate limiting use a trusted
// account ID rather than an unverified bearer string or a shared proxy IP.
const requestAuth=new WeakMap<Request,ReturnType<typeof auth>>();
export function authenticateRequest(req:Request){
 let result=requestAuth.get(req);
 if(!result){result=auth(req.headers.authorization);requestAuth.set(req,result)}
 return result;
}
export async function updateProfile(userId:string,input:unknown){const user=await db.user.findUniqueOrThrow({where:{id:userId}});if(user.isEval)fail('FORBIDDEN','Evaluation profile is fixed',403);const before={diet:user.diet,allergens:user.allergens,city:user.city,budget:user.budgetPaise/100,address:user.address,latitude:user.latitude,longitude:user.longitude};const patch=z.object({...profileSchema.shape,confirm_address_for_city:z.boolean()}).partial().parse(input);const cityChanged=Boolean(patch.city&&profileData(profileSchema.parse({...before,city:patch.city})).city!==before.city);if(cityChanged&&(!patch.address?.trim()||(patch.address.trim()===before.address.trim()&&!patch.confirm_address_for_city)))fail('ADDRESS_CITY_CONFIRMATION_REQUIRED','Enter a delivery address for the new city');const next=profileSchema.parse({...before,...(cityChanged?{latitude:undefined,longitude:undefined}:{}),...patch});return db.$transaction(async tx=>{const u=await tx.user.update({where:{id:userId},data:profileData(next)});await tx.cart.updateMany({where:{userId},data:{version:{increment:1}}});return publicProfile(u)})}
export const publicProfile=(u:{id:string;diet:string;allergens:string[];city:string;address:string;budgetPaise:number;latitude:number;longitude:number;googleSubject?:string|null;passwordHash?:string|null;mfaSecret?:string|null;isEval?:boolean})=>({mfa_enabled:Boolean(u.mfaSecret),has_password:Boolean(u.passwordHash),google_linked:Boolean(u.googleSubject),is_eval:Boolean(u.isEval),id:u.id,diet:u.diet,allergens:normalizeAllergens(u.allergens),city:u.city,address:u.address,budget:u.budgetPaise/100,latitude:u.latitude,longitude:u.longitude});

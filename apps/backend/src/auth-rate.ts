import {Request,RequestHandler} from 'express';
import {ipKeyGenerator} from 'express-rate-limit';
import {db} from './db';
import {sha} from './policy';

export async function countAuthAttempt(key:string,windowMs:number){
 const now=new Date(),expiry=new Date(now.getTime()+windowMs);
 const [bucket]=await db.$queryRaw<{count:number;expiresAt:Date}[]>`
  INSERT INTO "AuthRateBucket" ("key","count","expiresAt") VALUES (${key},1,${expiry})
  ON CONFLICT ("key") DO UPDATE SET
    "count"=CASE WHEN "AuthRateBucket"."expiresAt"<=${now} THEN 1 ELSE LEAST("AuthRateBucket"."count",1000000)+1 END,
    "expiresAt"=CASE WHEN "AuthRateBucket"."expiresAt"<=${now} THEN ${expiry} ELSE "AuthRateBucket"."expiresAt" END
  RETURNING "count","expiresAt"`;
 return bucket;
}
export function durableAuthLimit(scope:string,limit:number,windowMs:number,key:(req:Request)=>string=req=>ipKeyGenerator(req.ip??'unknown')):RequestHandler{
 return async (req,res,next)=>{
  try{
   const bucket=await countAuthAttempt(sha(scope+'|'+key(req)),windowMs);
   if(bucket.count>limit){res.set('Retry-After',String(Math.max(1,Math.ceil((bucket.expiresAt.getTime()-Date.now())/1000))));res.status(429).json({code:'RATE_LIMITED',message:'Too many attempts. Please wait before trying again.'});return}
   next();
  }catch{res.status(503).json({code:'AUTH_TEMPORARILY_UNAVAILABLE',message:'Sign-in security is temporarily unavailable. Try again later.'})}
 };
}
export const emailKey=(req:Request)=>typeof req.body?.email==='string'?req.body.email.trim().toLowerCase().slice(0,200):'invalid';

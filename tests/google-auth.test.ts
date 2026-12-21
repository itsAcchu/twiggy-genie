import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,SignJWT} from 'jose';
import {verifyGoogleToken,completeGoogleAttempt} from '../apps/backend/src/google-auth';
import {db} from '../apps/backend/src/db';
import {randomUUID} from 'node:crypto';
import {sha} from '../apps/backend/src/policy';

test('Google ID token verification checks signature, issuer, audience, nonce and verified email',async()=>{
 const {publicKey,privateKey}=await generateKeyPair('RS256');
 const key=async()=>publicKey;
 const make=(claims:Record<string,unknown>={},aud='client',issuer='https://accounts.google.com',expires='5m')=>new SignJWT({sub:'google-user',email:'Test@example.com',email_verified:true,nonce:'nonce',...claims}).setProtectedHeader({alg:'RS256'}).setIssuer(issuer).setAudience(aud).setIssuedAt().setExpirationTime(expires).sign(privateKey);
 assert.deepEqual(await verifyGoogleToken(await make(),'client','nonce',key),{subject:'google-user',email:'test@example.com'});
 await assert.rejects(()=>verifyGoogleToken('invalid','client','nonce',key));
 await assert.rejects(async()=>verifyGoogleToken(await make(),'client','other',key));
 await assert.rejects(async()=>verifyGoogleToken(await make({email_verified:false}),'client','nonce',key));
 await assert.rejects(async()=>verifyGoogleToken(await make({},'other'),'client','nonce',key));
 await assert.rejects(async()=>verifyGoogleToken(await make({},'client','https://invalid.example'),'client','nonce',key));
 await assert.rejects(async()=>verifyGoogleToken(await make({},'client','https://accounts.google.com','-1s'),'client','nonce',key));
 const wrong=await generateKeyPair('RS256');await assert.rejects(async()=>verifyGoogleToken(await make(),'client','nonce',async()=>wrong.publicKey));
});
test('Google onboarding is one-time and existing account requires authorized link',{skip:!process.env.TEST_BASE_URL||!process.env.DATABASE_URL},async()=>{
 const suffix=randomUUID(),email='google-'+suffix+'@example.com',subject='subject-'+suffix;
 const profile={diet:'jain',allergens:['peanuts'],city:'Bengaluru',budget:500,address:'Demo address'};
 const attempt=async(subject:string,email:string,linkUserId?:string)=>{const id=sha(randomUUID());await db.googleLoginAttempt.create({data:{stateHash:sha(randomUUID()),browserHash:id,verifier:'',nonce:'',stage:'VERIFIED',subject,email,linkUserId,expiresAt:new Date(Date.now()+60000)}});return id};
 try{
  const first=await attempt(subject,email);
  assert.deepEqual(await completeGoogleAttempt(first,{}),{onboarding:true,email});
  assert.equal(await db.user.count({where:{email}}),0);
  const result=await completeGoogleAttempt(first,{profile});assert('token' in result);
  const created=await db.user.findUniqueOrThrow({where:{email}});assert.equal(created.diet,'jain');assert.equal(created.googleSubject,subject);assert.deepEqual(created.allergens,['peanuts']);
  await assert.rejects(()=>completeGoogleAttempt(first,{profile}),/expired/);
  const repeat=await completeGoogleAttempt(await attempt(subject,email),{});assert('token' in repeat);
  await assert.rejects(()=>completeGoogleAttempt('not-existing',{}),/expired/);
  const otherEmail='local-'+suffix+'@example.com';
  const local=await db.user.create({data:{email:otherEmail,diet:'veg',allergens:[],city:'Bengaluru',address:'Demo',latitude:12.97,longitude:77.59,budgetPaise:50000,passwordHash:'test'}});
  const collision=await attempt('link-'+suffix,otherEmail);
  await assert.rejects(()=>completeGoogleAttempt(collision,{}),/link Google/);assert.equal((await db.user.findUniqueOrThrow({where:{id:local.id}})).googleSubject,null);
  const link=await attempt('link-'+suffix,otherEmail,local.id);assert('token' in await completeGoogleAttempt(link,{}));
  assert.equal((await db.user.findUniqueOrThrow({where:{id:local.id}})).googleSubject,'link-'+suffix);
 }finally{await db.$disconnect()}
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {strongPassword} from '../packages/security/password';
import {base32,totp,matchingStep,seal,unseal,beginMfa,confirmMfa,verifyMfa,disableMfa,resetPassword,requestReset,changePassword} from '../apps/backend/src/security';
import {register,login,auth} from '../apps/backend/src/auth';
import {completeGoogleAttempt} from '../apps/backend/src/google-auth';
import {db} from '../apps/backend/src/db';
import {countAuthAttempt} from '../apps/backend/src/auth-rate';
import {sha} from '../apps/backend/src/policy';
const secret=Buffer.from('12345678901234567890');
test('TOTP RFC 6238 vectors, clock skew and replay',()=>{
 assert.equal(base32(Buffer.from('foobar')),'MZXW6YTBOI');
 assert.equal(totp(secret,1n),'287082');
 assert.equal(totp(secret,37037036n),'081804');
 assert.equal(matchingStep(secret,'287082',null,59_000),1n);
 assert.equal(matchingStep(secret,'287082',1n,59_000),null);
 assert.equal(matchingStep(secret,'287082',null,89_000),1n);
 assert.equal(matchingStep(secret,'287082',null,150_000),null);
});
test('password policy and encrypted MFA secrets',()=>{
 assert(!strongPassword('Password123456789!'));
 assert(!strongPassword('short'));
 assert(!strongPassword('Harish-super-secret!','harish@example.com'));
 assert(strongPassword('Orchid-Snail-Trail!27'));
 const previous=process.env.AUTH_MFA_KEY;process.env.AUTH_MFA_KEY=randomBytes(32).toString('hex');
 try{const encrypted=seal(secret,'user-a');assert.notEqual(encrypted,secret.toString('base64url'));assert.deepEqual(unseal(encrypted,'user-a'),secret);assert.throws(()=>unseal(encrypted,'user-b'))}
 finally{if(previous===undefined)delete process.env.AUTH_MFA_KEY;else process.env.AUTH_MFA_KEY=previous}
});
test('account security lifecycle: signup, QR setup, password and Google MFA, recovery, reset, revoke and disable',{skip:!process.env.TEST_BASE_URL||!process.env.DATABASE_URL||!process.env.AUTH_MFA_KEY},async()=>{
 const oldKey=process.env.AUTH_MFA_KEY;process.env.AUTH_MFA_KEY=oldKey||randomBytes(32).toString('hex');
 const suffix=randomUUID(),email='security-'+suffix+'@example.com',password='Orchid-Snail-Trail!27',nextPassword='Violet-Coffee-Piano!52',finalPassword='Green-Mountain-Ocean!82',profile={diet:'veg',allergens:[],city:'Bengaluru',budget:500,address:'Test address'};
 const userInput={...profile,email,password,confirm_password:password};
 try{
  await assert.rejects(()=>register({...userInput,confirm_password:'different'}),/match/);
  await assert.rejects(()=>register({...userInput,password:'123',confirm_password:'123'}),/stronger/);
  const {token}=await register(userInput);const user=await auth('Bearer '+token);
  await assert.rejects(()=>beginMfa(user.id,token,{password:'wrong'}),/current password/);
  const setup=await beginMfa(user.id,token,{password});
  assert(setup.qr.startsWith('data:image/png;base64,'));assert.equal(setup.manual_key.length,32);
  const enrollment=await db.authChallenge.findUniqueOrThrow({where:{hash:sha(setup.challenge)}});
  assert.notEqual(enrollment.secret,setup.manual_key);const raw=unseal(enrollment.secret!,user.id);
  const step=BigInt(Math.floor(Date.now()/30000));
  const enabled=await confirmMfa(user.id,token,{challenge:setup.challenge,code:totp(raw,step)});
  assert.equal(enabled.recovery_codes.length,10);
  await assert.rejects(()=>auth('Bearer '+token),/expired/);
  await assert.rejects(()=>confirmMfa(user.id,enabled.token,{challenge:setup.challenge,code:totp(raw,step)}),/Invalid/);
  const firstResponse=await fetch(process.env.TEST_BASE_URL+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
  assert.equal(firstResponse.status,201);const first=await firstResponse.json();assert('mfa_required' in first);if(!('challenge' in first))throw Error('MFA bypass');
  assert(!('token' in first));const unauthorized=await fetch(process.env.TEST_BASE_URL+'/api/profile',{headers:{Authorization:'Bearer '+first.challenge}});assert.equal(unauthorized.status,401);await assert.rejects(()=>auth('Bearer '+first.challenge),/expired/);
  await assert.rejects(()=>verifyMfa({challenge:first.challenge,code:totp(raw,step)}),/Invalid/);
  const secondResponse=await fetch(process.env.TEST_BASE_URL+'/api/auth/mfa/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({challenge:first.challenge,code:enabled.recovery_codes[0]})});
  // The MFA encryption key must match the API process. Integration runner sets AUTH_MFA_KEY.
  assert.equal(secondResponse.status,201);const signed=await secondResponse.json();assert.equal((await auth('Bearer '+signed.token)).id,user.id);
  await assert.rejects(()=>verifyMfa({challenge:first.challenge,code:enabled.recovery_codes[1]}),/Invalid/);
  const second=await login({email,password});if(!('challenge' in second))throw Error('MFA bypass');
  await assert.rejects(()=>verifyMfa({challenge:second.challenge,code:enabled.recovery_codes[0]}),/Invalid/);
  // Google must pass the same second-factor gate, including existing linked accounts.
  const subject='google-'+suffix;await db.user.update({where:{id:user.id},data:{googleSubject:subject}});
  const browserHash=sha(randomUUID());await db.googleLoginAttempt.create({data:{stateHash:sha(randomUUID()),browserHash,verifier:'',nonce:'',stage:'VERIFIED',subject,email,expiresAt:new Date(Date.now()+60_000)}});
  const google=await completeGoogleAttempt(browserHash,{});assert('mfa_required' in google);assert(!('token' in google));
  const changed=await changePassword(user.id,signed.token,{password,new_password:nextPassword,confirm_password:nextPassword,code:enabled.recovery_codes[1]});
  await assert.rejects(()=>auth('Bearer '+signed.token),/expired/);await assert.rejects(()=>login({email,password}),/Invalid/);
  // Delivery is mocked; no actual email or credentials are used.
  const originalFetch=global.fetch;const oldApi=process.env.RESEND_API_KEY,oldFrom=process.env.AUTH_EMAIL_FROM;
  process.env.RESEND_API_KEY='test-only';process.env.AUTH_EMAIL_FROM='test@example.com';
  let deliver!: (text:string)=>void;const delivered=new Promise<string>(r=>deliver=r);
  global.fetch=async(_url,options)=>{const body=JSON.parse(String(options?.body));deliver(body.text);return new Response('{}',{status:200})};
  try{
   assert.deepEqual(await requestReset({email:'missing-'+email}),{ok:true});
   assert.deepEqual(await requestReset({email}),{ok:true});
   const message=await Promise.race([delivered,new Promise<string>((_,reject)=>{const t=setTimeout(()=>reject(Error('email not sent')),5000);t.unref()})]);
   const reset=message.match(/#reset=([A-Za-z0-9_-]{43})/)![1];
   assert(!message.includes(nextPassword));
   await assert.rejects(()=>resetPassword({token:reset,password:finalPassword,confirm_password:'wrong'}),/match/);
   assert.deepEqual(await resetPassword({token:reset,password:finalPassword,confirm_password:finalPassword}),{ok:true});
   await assert.rejects(()=>resetPassword({token:reset,password:nextPassword,confirm_password:nextPassword}),/expired/);
   await assert.rejects(()=>auth('Bearer '+changed.token),/expired/);
   await assert.rejects(()=>login({email,password:nextPassword}),/Invalid/);
   const after=await login({email,password:finalPassword});if(!('challenge' in after))throw Error('password reset bypassed MFA');
   const recovered=await verifyMfa({challenge:after.challenge,code:enabled.recovery_codes[2]});
   await assert.rejects(()=>disableMfa(user.id,recovered.token,{password:finalPassword,code:enabled.recovery_codes[2]}),/unused/);
   const disabled=await disableMfa(user.id,recovered.token,{password:finalPassword,code:enabled.recovery_codes[3]});
   assert.equal((await auth('Bearer '+disabled.token)).mfaSecret,null);
   await assert.rejects(()=>auth('Bearer '+recovered.token),/expired/);
   assert('token' in await login({email,password:finalPassword}));
  }finally{global.fetch=originalFetch;if(oldApi===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=oldApi;if(oldFrom===undefined)delete process.env.AUTH_EMAIL_FROM;else process.env.AUTH_EMAIL_FROM=oldFrom}
 }finally{await db.user.deleteMany({where:{email}});if(oldKey===undefined)delete process.env.AUTH_MFA_KEY;else process.env.AUTH_MFA_KEY=oldKey;await db.$disconnect()}
});

test('durable rate counters are atomic and expire',{skip:!process.env.TEST_BASE_URL||!process.env.DATABASE_URL},async()=>{
 const key=sha(randomUUID());
 try{
  const counts=await Promise.all(Array.from({length:12},()=>countAuthAttempt(key,60_000)));
  assert.deepEqual(counts.map(c=>c.count).sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i+1));
  await db.authRateBucket.update({where:{key},data:{expiresAt:new Date(Date.now()-1000)}});
  assert.equal((await countAuthAttempt(key,60_000)).count,1);
 }finally{await db.authRateBucket.deleteMany({where:{key}});await db.$disconnect()}
});

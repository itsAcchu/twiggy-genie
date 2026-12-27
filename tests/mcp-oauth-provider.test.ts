import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createHash,randomBytes} from 'node:crypto';
import {db} from '../apps/backend/src/db';
import {sha} from '../apps/backend/src/policy';
import {oauthRouter,consentDecision,consentDetails,MCP_SCOPE,createMcpOAuthProvider} from '../apps/backend/src/mcp-oauth';

test('actual SDK DCR and authorization-code handlers with in-memory persistence fixture',async t=>{
 // These fixture delegates deliberately test the provider/SDK boundary without
 // claiming to prove PostgreSQL transaction isolation (covered by Docker test).
 const replace=(obj:any,key:string,fn:any)=>{const original=obj[key];obj[key]=fn;t.after(()=>{obj[key]=original})};
 const clients:any[]=[],flows:any[]=[],grants:any[]=[];
 const matches=(row:any,where:any):boolean=>Object.entries(where).every(([key,value]:[string,any])=>key==='OR'?value.some((v:any)=>matches(row,v)):value&&typeof value==='object'&&'gt' in value?row[key]>value.gt:row[key]===value);
 function delegate(name:string,rows:any[]){
  const model=(db as any)[name];
  replace(model,'create',async ({data}:any)=>{const row={...data,id:data.id??randomBytes(12).toString('hex'),codeHash:data.codeHash??null,userId:data.userId??null};rows.push(row);return row});
  replace(model,'findUnique',async ({where,include}:any)=>{const row=rows.find(x=>matches(x,where));return row?{...row,...(include?.client?{client:clients.find(c=>c.id===row.clientId)}:{})}:null});
  replace(model,'deleteMany',async ({where}:any)=>{const old=rows.length;for(let i=rows.length-1;i>=0;i--)if(matches(rows[i],where))rows.splice(i,1);return {count:old-rows.length}});
  replace(model,'updateMany',async ({where,data}:any)=>{const matched=rows.filter(x=>matches(x,where));matched.forEach(x=>Object.assign(x,data));return {count:matched.length}});
 }
 delegate('mcpOAuthClient',clients);delegate('mcpOAuthFlow',flows);delegate('mcpOAuthGrant',grants);
 const session='fixture-session',user={id:'fixture-user',email:'fixture@example.invalid'} as any;
 replace(db.apiToken,'findUnique',async ({where}:any)=>where.hash===sha(session)?{userId:user.id,revokedAt:null,expiresAt:new Date(Date.now()+60000)}:null);
 replace(db,'$transaction',async (fn:any)=>fn(db));
 const app=express();app.use(express.json());
 const server=app.listen(0,'127.0.0.1');
 let old=process.env.PUBLIC_ORIGIN;const oldKey=process.env.AUTH_MFA_KEY;process.env.AUTH_MFA_KEY='ab'.repeat(32);
 try{
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const origin='http://127.0.0.1:'+((server.address() as any).port);
  process.env.PUBLIC_ORIGIN=origin;app.use(oauthRouter(origin));
  const callback='http://127.0.0.1:32123/callback',resource=origin+'/mcp';
  const register=(method:string)=>fetch(origin+'/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client_name:'SDK fixture',redirect_uris:[callback],token_endpoint_auth_method:method,grant_types:['authorization_code','refresh_token'],response_types:['code']})});
  const registered=await register('none');assert.equal(registered.status,201,await registered.clone().text());const client=await registered.json();assert(!client.client_secret);
  const confidential=await register('client_secret_post');assert.equal(confidential.status,201,await confidential.clone().text());const privateClient=await confidential.json();assert(privateClient.client_secret);assert(clients.find(c=>c.id===privateClient.client_id).encryptedSecret);assert(!JSON.stringify(clients).includes(privateClient.client_secret));
  const verifier=randomBytes(32).toString('base64url');
  const params={response_type:'code',client_id:client.client_id,redirect_uri:callback,scope:MCP_SCOPE,state:'state',resource,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'};
  const start=await fetch(origin+'/authorize?'+new URLSearchParams(params),{redirect:'manual'});assert.equal(start.status,303,await start.clone().text());
  const request=new URL(start.headers.get('location')!).searchParams.get('mcp_connect')!;
  assert(!JSON.stringify(flows).includes(request));
  assert.equal((await consentDetails(user,request)).account,user.email);
  const result=await consentDecision(user,request,true,session);
  const url=new URL(result.redirect),code=url.searchParams.get('code')!;assert(code);assert.equal(url.searchParams.get('state'),'state');assert.equal(url.searchParams.get('iss'),origin+'/');
  assert(!JSON.stringify(flows).includes(code));
  await assert.rejects(()=>consentDecision(user,request,true,session));
  const exchange=(args:Record<string,string>)=>fetch(origin+'/token',{method:'POST',body:new URLSearchParams(args)});
  const values={grant_type:'authorization_code',client_id:client.client_id,code,code_verifier:verifier,redirect_uri:callback,resource};
  assert.equal((await exchange({...values,code_verifier:'wrong'})).status,400);
  assert.equal((await exchange({...values,redirect_uri:'https://other.example/callback'})).status,400);
  const tokenResponse=await exchange(values);assert.equal(tokenResponse.status,200,await tokenResponse.clone().text());const tokens=await tokenResponse.json();assert(tokens.access_token.startsWith('mcp_'));assert(!JSON.stringify(grants).includes(tokens.access_token));assert(!JSON.stringify(grants).includes(tokens.refresh_token));
  assert.equal((await exchange(values)).status,400);
  const provider=createMcpOAuthProvider(origin);assert.equal((await provider.verifyAccessToken(tokens.access_token)).resource?.href,resource);
  const refresh={grant_type:'refresh_token',client_id:client.client_id,refresh_token:tokens.refresh_token,resource};
  assert.equal((await exchange({...refresh,resource:'https://other.example/mcp'})).status,400);
  const rotated=await exchange(refresh);assert.equal(rotated.status,200,await rotated.clone().text());const next=await rotated.json();
  assert.equal((await exchange(refresh)).status,400);await assert.rejects(()=>provider.verifyAccessToken(tokens.access_token));
  const revoke=await fetch(origin+'/revoke',{method:'POST',body:new URLSearchParams({client_id:client.client_id,token:next.refresh_token})});assert(revoke.ok);await assert.rejects(()=>provider.verifyAccessToken(next.access_token));assert.equal(grants.length,0);
 }finally{
  if(old===undefined)delete process.env.PUBLIC_ORIGIN;else process.env.PUBLIC_ORIGIN=old;
  if(oldKey===undefined)delete process.env.AUTH_MFA_KEY;else process.env.AUTH_MFA_KEY=oldKey;
  await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
 }
});

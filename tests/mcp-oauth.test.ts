import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import express from 'express';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {oauthOrigin,validOAuthRedirect,verifyResource,verifyScopes,callbackUrl,oauthRouter,oauthChallenge,MCP_SCOPE} from '../apps/backend/src/mcp-oauth';
const rand=()=>randomBytes(32).toString('base64url');
const challenge=(v:string)=>createHash('sha256').update(v).digest('base64url');
test('OAuth restricts issuer, callback, scope and audience',()=>{
 assert.equal(oauthOrigin('https://twiggy.example'), 'https://twiggy.example');
 for(const url of ['http://twiggy.example','https://user@twiggy.example','https://twiggy.example/a','https://twiggy.example/?a=1'])assert.equal(oauthOrigin(url),null);
 for(const url of ['https://chatgpt.com/callback','http://127.0.0.1:3456/callback','http://localhost:3456/callback'])assert(validOAuthRedirect(url));
 for(const url of ['http://example.com/callback','javascript:alert(1)','https://user@example.com/a','https://example.com/a#fragment'])assert(!validOAuthRedirect(url));
 assert.throws(()=>verifyResource('https://twiggy.example/mcp',new URL('https://other.example/mcp')));
 assert.throws(()=>verifyScopes(['admin']));
 verifyScopes([MCP_SCOPE]);verifyResource('https://twiggy.example/mcp',new URL('https://twiggy.example/mcp'));
 const url=new URL(callbackUrl('https://client.example/callback?existing=1','https://twiggy.example/','state',{code:'code'}));
 assert.equal(url.searchParams.get('state'),'state');assert.equal(url.searchParams.get('iss'),'https://twiggy.example/');assert.equal(url.searchParams.get('existing'),'1');
 assert(!url.searchParams.has('access_token'));
});
test('real SDK OAuth router publishes path-specific resource and compatible authorization metadata',async()=>{
 const app=express();app.use(oauthRouter('https://twiggy.example'));
 const server=app.listen(0,'127.0.0.1');
 try{
  await new Promise<void>(resolve=>server.once('listening',resolve));const base='http://127.0.0.1:'+((server.address() as any).port);
  const resource=await fetch(base+'/.well-known/oauth-protected-resource/mcp');assert.equal(resource.status,200);
  const r=await resource.json();assert.equal(r.resource,'https://twiggy.example/mcp');assert.deepEqual(r.authorization_servers,['https://twiggy.example/']);
  const meta=await (await fetch(base+'/.well-known/oauth-authorization-server')).json();
  assert.equal(meta.registration_endpoint,'https://twiggy.example/register');assert.equal(meta.authorization_endpoint,'https://twiggy.example/authorize');assert.equal(meta.token_endpoint,'https://twiggy.example/token');assert(meta.code_challenge_methods_supported.includes('S256'));assert(meta.token_endpoint_auth_methods_supported.includes('none'));assert(meta.revocation_endpoint);
  assert.match(oauthChallenge('https://twiggy.example'),/resource_metadata="https:\/\/twiggy.example\/\.well-known\/oauth-protected-resource\/mcp"/);
 }finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()))}
});
const base=process.env.TEST_BASE_URL;
// This test intentionally runs only on the isolated database stack. The
// website consent uses a synthetic test account, never real user credentials.
test('isolated OAuth HTTP: DCR, consent, PKCE, audience, account isolation, refresh and revoke',{skip:!base||process.env.MCP_OAUTH_TEST!=='1'},async()=>{
 const publicOrigin=process.env.PUBLIC_ORIGIN??new URL(base!).origin;
 const resource=publicOrigin+'/mcp',redirect='http://127.0.0.1:38123/callback';
 const json=(body:unknown,token?:string)=>({method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 const fresh=async()=>{const r=await fetch(base+'/api/eval/token',json({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:500}));assert(r.ok);return (await r.json()).token as string};
 const a=await fresh(),b=await fresh();
 const unauthorized=await fetch(base+'/mcp',{method:'POST',headers:{Accept:'application/json, text/event-stream','Content-Type':'application/json'},body:'{}'});
 assert.equal(unauthorized.status,401);assert(unauthorized.headers.get('www-authenticate')?.includes('/.well-known/oauth-protected-resource/mcp'));
 const prm=await (await fetch(base+'/.well-known/oauth-protected-resource/mcp')).json();assert.equal(prm.resource,resource);
 const meta=await (await fetch(base+'/.well-known/oauth-authorization-server')).json();assert(meta.registration_endpoint&&meta.code_challenge_methods_supported.includes('S256'));
 const invalid=await fetch(base+'/register',json({redirect_uris:['http://untrusted.example/callback'],token_endpoint_auth_method:'none'}));assert.equal(invalid.status,400);
 const register=async()=>{const r=await fetch(base+'/register',json({client_name:'Isolated OAuth test',redirect_uris:[redirect],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']}));assert.equal(r.status,201,await r.clone().text());return (await r.json()).client_id as string};
 const clientId=await register(),wrongClient=await register(),verifier=rand(),state=rand();
 async function start(extra:Record<string,string>={}){
  return fetch(base+'/authorize?'+new URLSearchParams({client_id:clientId,response_type:'code',redirect_uri:redirect,code_challenge:challenge(verifier),code_challenge_method:'S256',resource,scope:MCP_SCOPE,state,...extra}),{redirect:'manual'});
 }
 assert.equal((await start({redirect_uri:'https://evil.example/callback'})).status,400);
 const badResource=await start({resource:'https://evil.example/mcp'});assert.equal(new URL(badResource.headers.get('location')!).searchParams.get('error'),'invalid_request');
 const startResult=await start();assert.equal(startResult.status,303);
 const pending=new URL(startResult.headers.get('location')!).searchParams.get('mcp_connect');assert(pending);
 const endpoint=base+'/api/mcp/consent/'+pending;
 assert.equal((await fetch(endpoint)).status,401);
 const details=await (await fetch(endpoint,{headers:{Authorization:'Bearer '+a}})).json();assert.equal(details.client,'Isolated OAuth test');
 const approve=await fetch(endpoint,json({allow:true},a));assert(approve.ok,await approve.clone().text());
 const cb=new URL((await approve.json()).redirect);assert.equal(cb.searchParams.get('state'),state);assert.equal(cb.searchParams.get('iss'),meta.issuer);const code=cb.searchParams.get('code')!;
 assert.equal((await fetch(endpoint,json({allow:true},a))).status,400);
 const exchange=(args:Record<string,string>)=>fetch(base+'/token',{method:'POST',body:new URLSearchParams(args)});
 const values={grant_type:'authorization_code',client_id:clientId,code,code_verifier:verifier,redirect_uri:redirect,resource};
 assert.equal((await exchange({...values,code_verifier:rand()})).status,400);
 assert.equal((await exchange({...values,client_id:wrongClient})).status,400);
 assert.equal((await exchange({...values,redirect_uri:'http://127.0.0.1:38124/callback'})).status,400);
 const exchanged=await exchange(values);assert.equal(exchanged.status,200,await exchanged.clone().text());const tokens=await exchanged.json();
 assert.equal((await exchange(values)).status,400);
 const rest=await fetch(base+'/api/profile',{headers:{Authorization:'Bearer '+tokens.access_token}});assert.equal(rest.status,401);
 const client=new Client({name:'oauth-test',version:'1'});
 try{
  await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+tokens.access_token}}}));
  const tools=await client.listTools();assert.equal(tools.tools.length,14);
  const profile=await client.callTool({name:'get_user_profile',arguments:{}});const original=await (await fetch(base+'/api/profile',{headers:{Authorization:'Bearer '+a}})).json();assert.equal((profile.structuredContent as any)?.id,original.id);
  const other=await (await fetch(base+'/api/profile',{headers:{Authorization:'Bearer '+b}})).json();assert.notEqual((profile.structuredContent as any)?.id,other.id);
  const denied=await client.callTool({name:'place_order',arguments:{confirmation_id:'forged'}});assert(denied.isError);
  const search=await client.callTool({name:'search_restaurants',arguments:{diet:'veg',max_price:300,exclude_allergens:['peanuts']}});assert(!search.isError);const matches=((search.structuredContent as any)?.results as any[]);assert(matches.length>0);assert(matches.every(x=>x.dish.total_price<=300&&!x.dish.allergens.includes('peanut')));
  const cart=await client.callTool({name:'view_cart',arguments:{}});assert.deepEqual((cart.structuredContent as any)?.items,[]);
 }finally{await client.close()}
 const refresh={grant_type:'refresh_token',client_id:clientId,refresh_token:tokens.refresh_token,resource};
 const rotated=await exchange(refresh);assert.equal(rotated.status,200,await rotated.clone().text());const next=await rotated.json();
 assert.equal((await exchange(refresh)).status,400);
 const links=await (await fetch(base+'/api/mcp/connections',{headers:{Authorization:'Bearer '+a}})).json();assert.equal(links.length,1);
 const remove=await fetch(base+'/api/mcp/connections/'+links[0].id,{method:'DELETE',headers:{Authorization:'Bearer '+b}});assert(remove.ok);
 const revokedByClient=await fetch(base+'/revoke',{method:'POST',body:new URLSearchParams({client_id:clientId,token:next.refresh_token})});assert(revokedByClient.ok);
 const after=await (await fetch(base+'/api/mcp/connections',{headers:{Authorization:'Bearer '+a}})).json();assert.deepEqual(after,[]);
 const deniedStart=await start();const deniedId=new URL(deniedStart.headers.get('location')!).searchParams.get('mcp_connect');
 const denied=await fetch(base+'/api/mcp/consent/'+deniedId,json({allow:false},a));assert(denied.ok);assert.equal(new URL((await denied.json()).redirect).searchParams.get('error'),'access_denied');
 assert.equal((await exchange({...refresh,refresh_token:next.refresh_token})).status,400);
});

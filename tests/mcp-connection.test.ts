import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkMcp} from '../apps/web/app/mcp-connection';
const base=process.env.TEST_BASE_URL;
test('UI diagnostic checks real authenticated MCP and leaves cart unchanged',{skip:!base},async()=>{
 const fresh=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget:500})});
 assert(fresh.ok);
 const {token}=await fresh.json();
 const read=async()=>{const response=await fetch(base+'/api/cart',{headers:{Authorization:'Bearer '+token}});assert(response.ok);return response.json()};
 const before=await read();
 const result=await checkMcp(base+'/mcp',token,AbortSignal.timeout(10000));
 assert.equal(result.server,'twiggy-genie');assert(result.tools.length>=8);assert(result.elapsedMs>=0);
 assert.deepEqual(await read(),before);
 await assert.rejects(()=>checkMcp(base+'/mcp','invalid-token',AbortSignal.timeout(10000)),/Authentication failed/);
 const denied=await fetch(base+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:'https://untrusted.example','Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'test',version:'1'}}})});
 assert.equal(denied.status,403);
 const browser=await fetch(base+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:process.env.TEST_WEB_ORIGIN??new URL(base!).origin,'Content-Type':'application/json',Accept:'application/json, text/event-stream','MCP-Protocol-Version':'2025-11-25'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'browser-test',version:'1'}}})});
 assert(browser.ok);assert.equal((await browser.json()).result.serverInfo.name,'twiggy-genie');
});
test('configured web origin can preflight MCP requests',{skip:!base||!process.env.TEST_WEB_ORIGIN},async()=>{
 const origin=process.env.TEST_WEB_ORIGIN!;
 const response=await fetch(base+'/mcp',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type,mcp-protocol-version'}});
 assert(response.ok);assert.equal(response.headers.get('access-control-allow-origin'),origin);assert(response.headers.get('access-control-allow-headers')?.toLowerCase().includes('mcp-protocol-version'));
});

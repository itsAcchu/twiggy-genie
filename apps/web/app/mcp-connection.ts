// Read-only diagnostic for Twiggy's stateless Streamable HTTP MCP transport.
const requiredTools=['search_restaurants','get_menu','add_to_cart','view_cart','preview_order','place_order','track_order','cancel_order'];
export type DiscoveredTool={name:string;description?:string;inputSchema:object;outputSchema?:object;annotations?:{readOnlyHint?:boolean}};
export type ConnectionResult={server:string;version:string;protocol:string;tools:DiscoveredTool[];elapsedMs:number};
export async function checkMcp(endpoint:string,token:string,signal?:AbortSignal):Promise<ConnectionResult>{
 const started=Date.now();
 let id=0,protocol='2025-11-25';
 async function request(method:string,params?:object,notification=false):Promise<any>{
  const requestId=notification?undefined:++id;
  const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,Accept:'application/json, text/event-stream','Content-Type':'application/json','MCP-Protocol-Version':protocol},body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params}),cache:'no-store',redirect:'error',credentials:'omit',signal});
  if(!response.ok){
   if(response.status===401)throw Error('Authentication failed. Sign in again to refresh your token.');
   if(response.status===403)throw Error('This browser origin is not allowed by the MCP server.');
   if(response.status===429)throw Error('Too many requests. Wait a minute and try again.');
   throw Error('MCP request failed (HTTP '+response.status+').');
  }
  if(notification){if(response.status!==202)throw Error('MCP initialization notification was not accepted.');return}
  if(!response.headers.get('content-type')?.includes('application/json'))throw Error('Unexpected MCP response format. Check the server URL.');
  const message=await response.json();
  if(message.jsonrpc!=='2.0'||message.id!==requestId||message.error||!message.result)throw Error('MCP '+method+' did not return a valid result.');
  return message.result;
 }
 const init=await request('initialize',{protocolVersion:protocol,capabilities:{},clientInfo:{name:'twiggy-web-diagnostic',version:'1.0.0'}});
 if(!init.serverInfo?.name||!init.capabilities?.tools||typeof init.protocolVersion!=='string')throw Error('MCP initialization returned incomplete capabilities.');
 protocol=init.protocolVersion;
 await request('notifications/initialized',undefined,true);
 const tools:DiscoveredTool[]=[];
 let cursor:string|undefined;const seen=new Set<string>();
 do{
  const result=await request('tools/list',cursor?{cursor}:{});
  if(!Array.isArray(result.tools))throw Error('Tool discovery returned an invalid result.');
  tools.push(...result.tools);
  cursor=result.nextCursor;
  if(cursor&&(seen.has(cursor)||seen.size>=20))throw Error('Tool discovery pagination did not complete.');
  if(cursor)seen.add(cursor);
 }while(cursor);
 if(requiredTools.some(name=>!tools.some(tool=>tool.name===name&&tool.inputSchema&&tool.outputSchema)))throw Error('A required MCP tool or typed schema is missing.');
 const cart=await request('tools/call',{name:'view_cart',arguments:{}});
 if(cart.isError||!Array.isArray(cart.structuredContent?.items))throw Error('The authenticated cart tool did not return a valid cart.');
 return {server:init.serverInfo.name,version:init.serverInfo.version,protocol,tools,elapsedMs:Date.now()-started};
}

'use client';
import {useEffect,useRef,useState} from 'react';
import {checkMcp,type ConnectionResult} from './mcp-connection';
type Props={origin:string;token:string};
const clients=[['chatgpt','ChatGPT'],['claude','Claude'],['cursor','Cursor'],['gemini','Gemini CLI'],['claudecode','Claude Code'],['inspector','MCP Inspector']] as const;
type Client=typeof clients[number][0];
type LinkRecord={id:string;client:string;created_at:string;expires_at:string};
const capabilities=[
 ['⌕','Discover food','Search restaurants and menus with diet, price and delivery filters.'],
 ['▣','Manage your cart','Add, replace or remove food and review the total.'],
 ['✓','Confirm orders','Preview first, then confirm using the short-lived confirmation ID.'],
 ['↗','Track deliveries','Check your order status or cancel eligible orders.']
];
export default function McpPage({origin,token}:Props){
 const endpoint=(origin||window.location.origin).replace(/\/+$/,'')+'/mcp';
 const local=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(endpoint).hostname);
 const [copied,setCopied]=useState(''),[copyError,setCopyError]=useState(''),[client,setClient]=useState<Client>('chatgpt'),[state,setState]=useState<'idle'|'checking'|'success'|'error'>('idle'),[result,setResult]=useState<ConnectionResult|null>(null),[error,setError]=useState('');
 const [links,setLinks]=useState<LinkRecord[]>([]),[linksError,setLinksError]=useState(''),[linkBusy,setLinkBusy]=useState('');
 const [oauthStatus,setOauthStatus]=useState<'checking'|'ready'|'unavailable'>('checking');
 useEffect(()=>{const ctl=new AbortController();setOauthStatus('checking');void fetch(endpoint.replace(/\/mcp$/,'/.well-known/oauth-protected-resource/mcp'),{signal:ctl.signal,cache:'no-store'}).then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(data.resource!==endpoint||!data.authorization_servers?.length)throw Error();const issuer=new URL(data.authorization_servers[0]);if(issuer.origin!==new URL(endpoint).origin)throw Error();const meta=await fetch(issuer.origin+'/.well-known/oauth-authorization-server',{signal:ctl.signal,cache:'no-store'});if(!meta.ok)throw Error();const json=await meta.json();if(!json.registration_endpoint||!json.code_challenge_methods_supported?.includes('S256'))throw Error();if(!ctl.signal.aborted)setOauthStatus('ready')}).catch(()=>{if(!ctl.signal.aborted)setOauthStatus('unavailable')});return ()=>ctl.abort()},[endpoint]);
 useEffect(()=>{const ctl=new AbortController();setLinks([]);setLinksError('');void fetch(origin+'/api/mcp/connections',{headers:{Authorization:'Bearer '+token},signal:ctl.signal,cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('Cannot load connected assistants.');const rows=await r.json();if(!ctl.signal.aborted)setLinks(rows)}).catch(e=>{if(!ctl.signal.aborted)setLinksError(e.message)});return ()=>ctl.abort()},[origin,token]);
 async function disconnect(id:string){setLinkBusy(id);setLinksError('');try{const r=await fetch(origin+'/api/mcp/connections/'+encodeURIComponent(id),{method:'DELETE',headers:{Authorization:'Bearer '+token}});if(!r.ok)throw Error('Disconnect failed. Please retry.');setLinks(list=>list.filter(x=>x.id!==id))}catch(e){setLinksError((e as Error).message)}finally{setLinkBusy('')}}
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 useEffect(()=>{setResult(null);setState('idle');setError('');setCopied('');active.current?.abort();active.current=null},[token,endpoint]);
 async function copy(value:string,key:string){try{await navigator.clipboard.writeText(value);setCopied(key);setCopyError('')}catch{setCopyError('Clipboard unavailable. You can select the endpoint manually; use a secure browser context to copy credentials.');setCopied('')}}
 async function test(){
  if(active.current)return;
  const controller=new AbortController();active.current=controller;setState('checking');setError('');setResult(null);
  const timeout=setTimeout(()=>controller.abort(),12000);
  try{const data=await checkMcp(endpoint,token,controller.signal);if(active.current!==controller)return;setResult(data);setState('success')}
  catch(e){if(active.current!==controller)return;setError(controller.signal.aborted?'Connection timed out. Check that the server is running.':(e as Error).message);setState('error')}
  finally{clearTimeout(timeout);if(active.current===controller)active.current=null}
 }
 const config=JSON.stringify({mcpServers:{twiggy:{url:endpoint}}},null,2);
 const gemini='gemini mcp add twiggy '+endpoint+' --transport http';
 const claudeCode='claude mcp add --transport http twiggy '+endpoint;
 const codeRow=(value:string,key:string)=><div className="connect-code-row code-block"><pre>{value}</pre><button className="secondary" onClick={()=>copy(value,key)}>{copied===key?'Copied ✓':'Copy'}</button></div>;
 return <section className="content connect-page">
  <div className="connect-intro"><div><h2>Connect your AI assistant</h2><p>Order from Twiggy using an MCP-compatible assistant, with the same account, food preferences and cart.</p></div><span className="connect-mark" aria-hidden="true">⌘</span></div>
  <div className="connect-grid">
   <article className="connect-card connect-setup">
    <h3>Server connection</h3><p>Use the same HTTPS URL for compatible assistants. OAuth connects your account without copying a token.</p>
    <div className="connect-meta"><span>Streamable HTTP</span><span>OAuth 2.1 · PKCE</span><span>Bearer fallback</span></div>
    <label htmlFor="mcp-url">MCP endpoint</label><div className="connect-copy"><input id="mcp-url" readOnly value={endpoint} onFocus={e=>e.currentTarget.select()}/><button className="secondary" onClick={()=>copy(endpoint,'endpoint')}>{copied==='endpoint'?'Copied ✓':'Copy'}</button></div>
    <details className="mcp-manual-auth"><summary>Manual bearer authentication (advanced)</summary><label>Authorization</label><div className="connect-copy"><input aria-label="Hidden authorization token" readOnly value="Bearer ••••••••••••••••"/><button className="secondary" onClick={()=>copy('Bearer '+token,'auth')}>{copied==='auth'?'Copied ✓':'Copy header'}</button></div>
    <button className="connect-text-button" onClick={()=>copy(token,'token')}>{copied==='token'?'Token copied ✓':'Copy raw token instead'}</button>
    <p className="connect-note">Keep credentials private. This token grants access to your own account, cart and orders. Never commit it to Git.</p></details>
    {copyError&&<p role="alert" className="connect-error">{copyError}</p>}
    {local&&<p className="connect-note connect-local"><strong>Local development.</strong> This address works on your machine. Remote cloud assistants require a deployed HTTPS endpoint.</p>}
   </article>
   <article className="connect-card connect-diagnostic">
    <div className="connect-status-line"><h3>Connection check</h3><span className={'connect-status '+state}><i/>{state==='success'?'Verified':state==='checking'?'Testing':state==='error'?'Failed':'Not tested'}</span></div>
    <div className={'connect-result '+(oauthStatus==='unavailable'?'connect-error':'')} role="status">{oauthStatus==='ready'?'OAuth discovery ready':oauthStatus==='checking'?'Checking OAuth discovery…':'OAuth discovery unavailable. Check PUBLIC_ORIGIN and deployment.'}</div>
    <p>Runs a real MCP handshake, discovers typed tools and reads your cart. No order is placed.</p>
    <ul className="connect-checks">{['Initialize server','Discover required tool schemas','Read authenticated cart'].map(step=><li key={step}><span aria-hidden="true">{state==='success'?'✓':'○'}</span>{step}</li>)}</ul>
    {result&&<div className="connect-result" role="status"><strong>{result.tools.length} tools discovered</strong><span>{result.server} · v{result.version}</span><span>Protocol {result.protocol} · {result.elapsedMs} ms</span></div>}
    {error&&<p role="alert" className="connect-error">{error}</p>}
    <button className="primary" disabled={state==='checking'||!token} onClick={test}>{state==='checking'?'Checking connection…':state==='success'?'Run again':'Test MCP connection'}</button>
   </article>
  <article className="connect-card connect-clients">
   <h3>Set up your client</h3>
   <div className="connect-tabs" aria-label="Connection instructions">{clients.map(([c,name])=><button key={c} type="button" aria-pressed={client===c} onClick={()=>setClient(c)}>{name}</button>)}</div>
   {client==='chatgpt'?<><p>In ChatGPT Plugins, choose Add custom MCP server.</p><ol><li>Name it Twiggy Genie and paste the endpoint above.</li><li>Select OAuth, then automatic client registration (DCR) if asked. No manual client ID is needed.</li><li>Create the plugin, sign in to Twiggy, and allow the connection. Ask to show your cart.</li></ol></>:client==='claude'?<><p>In Claude Connectors, add a custom web connector.</p><ol><li>Paste the endpoint and select OAuth.</li><li>Choose automatic registration (DCR), not published client identity.</li><li>Sign in, approve the connection, then enable the connector in your chat.</li></ol></>:client==='cursor'?<><p>Add this to Cursor MCP settings or <code>.cursor/mcp.json</code>. Connect and approve the browser sign-in.</p>{codeRow(config,'cursor-config')}</>:client==='gemini'?<><p>In Gemini CLI, add this Streamable HTTP server.</p>{codeRow(gemini,'gemini-command')}<p className="connect-note">Run <code>/mcp auth twiggy</code> if prompted. Sign in using the browser. Gemini consumer web app is not the same as Gemini CLI.</p></>:client==='claudecode'?<><p>In Claude Code, add the remote server:</p>{codeRow(claudeCode,'claude-command')}<p className="connect-note">Open <code>/mcp</code> and authenticate when prompted.</p></>:<><p>Recommended for direct protocol debugging.</p>{codeRow('npx @modelcontextprotocol/inspector','command')}<ol><li>Select Streamable HTTP and paste the endpoint.</li><li>Use OAuth if supported or the manual Authorization header above.</li><li>Connect, list tools, and run <code>view_cart</code>.</li></ol></>}
   <p className="connect-note">A compatible client version and workspace permission are required. Keep tool confirmations enabled.</p>
  </article>
  </div>
  <article className="connect-card connect-tools"><h3>Connected assistants</h3><p>Revoke OAuth access here at any time. Manual website bearer tokens are not listed.</p>{linksError&&<p className="connect-error" role="alert">{linksError}</p>}{links.length?links.map(link=><div className="mcp-link-row" key={link.id}><div><strong>{link.client}</strong><small>Expires {new Date(link.expires_at).toLocaleDateString()}</small></div><button className="secondary" disabled={!!linkBusy} onClick={()=>disconnect(link.id)}>{linkBusy===link.id?'Disconnecting…':'Disconnect'}</button></div>):!linksError&&<p className="connect-note">No active OAuth connections.</p>}</article>
  <h3 className="connect-subheading">What your assistant can do</h3>
  <div className="connect-capabilities">{capabilities.map(([icon,title,desc])=><article key={title}><span aria-hidden="true">{icon}</span><h4>{title}</h4><p>{desc}</p></article>)}</div>
  {result&&<article className="connect-card connect-tools"><h3>Discovered MCP tools</h3><div className="connect-tool-grid">{result.tools.map(tool=><details key={tool.name}><summary><code>{tool.name}</code><span>{tool.annotations?.readOnlyHint?'Read only':'Action'}</span></summary><p>{tool.description}</p></details>)}</div></article>}
 </section>
}

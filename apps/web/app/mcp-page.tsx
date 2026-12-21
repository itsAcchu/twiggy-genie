'use client';
import {useEffect,useRef,useState} from 'react';
import {checkMcp,type ConnectionResult} from './mcp-connection';
type Props={origin:string;token:string};
const capabilities=[
 ['⌕','Discover food','Search restaurants and menus with diet, price and delivery filters.'],
 ['▣','Manage your cart','Add, replace or remove food and review the total.'],
 ['✓','Confirm orders','Preview first, then confirm using the short-lived confirmation ID.'],
 ['↗','Track deliveries','Check your order status or cancel eligible orders.']
];
export default function McpPage({origin,token}:Props){
 const endpoint=(origin||window.location.origin).replace(/\/+$/,'')+'/mcp';
 const local=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(endpoint).hostname);
 const [copied,setCopied]=useState(''),[copyError,setCopyError]=useState(''),[client,setClient]=useState<'inspector'|'cursor'>('inspector'),[state,setState]=useState<'idle'|'checking'|'success'|'error'>('idle'),[result,setResult]=useState<ConnectionResult|null>(null),[error,setError]=useState('');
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
 const config=JSON.stringify({mcpServers:{twiggy:{url:endpoint,headers:{Authorization:'Bearer YOUR_TOKEN'}}}},null,2);
 return <section className="content connect-page">
  <div className="connect-intro"><div><h2>Connect your AI assistant</h2><p>Order from Twiggy using an MCP-compatible assistant, with the same account, food preferences and cart.</p></div><span className="connect-mark" aria-hidden="true">⌘</span></div>
  <div className="connect-grid">
   <article className="connect-card connect-setup">
    <h3>Server connection</h3><p>Copy the endpoint and your account token into your MCP client.</p>
    <div className="connect-meta"><span>Streamable HTTP</span><span>Bearer token</span></div>
    <label htmlFor="mcp-url">MCP endpoint</label><div className="connect-copy"><input id="mcp-url" readOnly value={endpoint} onFocus={e=>e.currentTarget.select()}/><button className="secondary" onClick={()=>copy(endpoint,'endpoint')}>{copied==='endpoint'?'Copied ✓':'Copy'}</button></div>
    <label>Authorization</label><div className="connect-copy"><input aria-label="Hidden authorization token" readOnly value="Bearer ••••••••••••••••"/><button className="secondary" onClick={()=>copy('Bearer '+token,'auth')}>{copied==='auth'?'Copied ✓':'Copy header'}</button></div>
    <button className="connect-text-button" onClick={()=>copy(token,'token')}>{copied==='token'?'Token copied ✓':'Copy raw token instead'}</button>
    <p className="connect-note">Keep credentials private. This token grants access to your own account, cart and orders. Never commit it to Git.</p>
    {copyError&&<p role="alert" className="connect-error">{copyError}</p>}
    {local&&<p className="connect-note connect-local"><strong>Local development.</strong> This address works on your machine. Remote cloud assistants require a deployed HTTPS endpoint.</p>}
   </article>
   <article className="connect-card connect-diagnostic">
    <div className="connect-status-line"><h3>Connection check</h3><span className={'connect-status '+state}><i/>{state==='success'?'Verified':state==='checking'?'Testing':state==='error'?'Failed':'Not tested'}</span></div>
    <p>Runs a real MCP handshake, discovers typed tools and reads your cart. No order is placed.</p>
    <ul className="connect-checks">{['Initialize server','Discover required tool schemas','Read authenticated cart'].map(step=><li key={step}><span aria-hidden="true">{state==='success'?'✓':'○'}</span>{step}</li>)}</ul>
    {result&&<div className="connect-result" role="status"><strong>{result.tools.length} tools discovered</strong><span>{result.server} · v{result.version}</span><span>Protocol {result.protocol} · {result.elapsedMs} ms</span></div>}
    {error&&<p role="alert" className="connect-error">{error}</p>}
    <button className="primary" disabled={state==='checking'||!token} onClick={test}>{state==='checking'?'Checking connection…':state==='success'?'Run again':'Test MCP connection'}</button>
   </article>
  <article className="connect-card connect-clients">
   <h3>Set up your client</h3>
   <div className="connect-tabs" aria-label="Connection instructions">{(['inspector','cursor'] as const).map(c=><button key={c} type="button" aria-pressed={client===c} onClick={()=>setClient(c)}>{c==='inspector'?'MCP Inspector':'Cursor'}</button>)}</div>
   {client==='inspector'?<><p>Recommended for evaluating and debugging the MCP server.</p><div className="connect-code-row"><code>npx @modelcontextprotocol/inspector</code><button className="secondary" onClick={()=>copy('npx @modelcontextprotocol/inspector','command')}>{copied==='command'?'Copied ✓':'Copy'}</button></div><ol><li>Launch Inspector, then select Streamable HTTP.</li><li>Paste the MCP endpoint. Set the Authorization header using the copied Bearer header (or paste the raw token if the client adds Bearer automatically).</li><li>Connect, list tools and run <code>view_cart</code> to verify your account.</li></ol></>:<><p>Add this server configuration in your Cursor MCP settings or <code>.cursor/mcp.json</code>. Replace the placeholder privately with your raw token.</p><div className="connect-code-row code-block"><pre>{config}</pre><button className="secondary" onClick={()=>copy(config,'config')}>{copied==='config'?'Copied ✓':'Copy config'}</button></div><p className="connect-note">Use a client version that supports remote Streamable HTTP and custom headers. Do not share a config containing your actual token.</p></>}
  </article>
  </div>
  <h3 className="connect-subheading">What your assistant can do</h3>
  <div className="connect-capabilities">{capabilities.map(([icon,title,desc])=><article key={title}><span aria-hidden="true">{icon}</span><h4>{title}</h4><p>{desc}</p></article>)}</div>
  {result&&<article className="connect-card connect-tools"><h3>Discovered MCP tools</h3><div className="connect-tool-grid">{result.tools.map(tool=><details key={tool.name}><summary><code>{tool.name}</code><span>{tool.annotations?.readOnlyHint?'Read only':'Action'}</span></summary><p>{tool.description}</p></details>)}</div></article>}
 </section>
}

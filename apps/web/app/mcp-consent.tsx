'use client';
import {useEffect,useState} from 'react';
type Consent={client:string;callback:string;account:string};
export default function McpConsent({origin,token,request,onClose}:{origin:string;token:string;request:string;onClose:()=>void}){
 const [details,setDetails]=useState<Consent|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const endpoint=origin+'/api/mcp/consent/'+encodeURIComponent(request);
 useEffect(()=>{const ctl=new AbortController();setDetails(null);setError('');
  void fetch(endpoint,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:ctl.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.message||'Connection request expired');if(!ctl.signal.aborted)setDetails(data)}).catch(e=>{if(!ctl.signal.aborted)setError(e.message)});
  return ()=>ctl.abort();
 },[endpoint,token]);
 async function decide(allow:boolean){
  setBusy(true);setError('');
  try{const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({allow}),cache:'no-store'});const data=await r.json();if(!r.ok)throw Error(data.message||'Unable to complete connection');sessionStorage.removeItem('twiggy-mcp-connect');window.location.assign(data.redirect)}
  catch(e){setError((e as Error).message);setBusy(false)}
 }
 return <main className="mcp-consent-screen"><section className="connect-card mcp-consent-card"><div className="brand"><span className="mark">✳</span> twiggy<span>genie</span></div><h2>Connect your assistant</h2>
  {details?<><p><strong>{details.client}</strong> is requesting access to your Twiggy Genie account.</p><dl><dt>Signed in as</dt><dd>{details.account}</dd><dt>Return address</dt><dd>{details.callback}</dd></dl><ul><li>Read menu, preferences, delivery details and cart.</li><li>Manage cart, preview, place and cancel simulated orders using the MCP tools.</li></ul><p className="connect-note">Only approve a request you started and a client you trust. You can revoke this connection from MCP integration. It cannot access your password or account security settings.</p><div className="mcp-consent-actions"><button className="secondary" disabled={busy} onClick={()=>decide(false)}>Deny</button><button className="primary" disabled={busy} onClick={()=>decide(true)}>{busy?'Connecting…':'Allow connection'}</button></div></>:!error?<p role="status">Checking connection request…</p>:null}
  {error&&<p className="connect-error" role="alert">{error}</p>}
  {!busy&&<button className="connect-text-button" onClick={onClose}>Return to Twiggy without connecting</button>}
 </section></main>
}

'use client';
import {useState} from 'react';
import {passwordChecks,strongPassword} from '../../../packages/security/password';

export function PasswordFields({password,confirm,email='',onPassword,onConfirm,id='new'}:{password:string;confirm:string;email?:string;onPassword:(p:string)=>void;onConfirm:(p:string)=>void;id?:string}){
 const [show,setShow]=useState(false);
 const checks=passwordChecks(password,email);
 const count=checks.filter(c=>c.ok).length;
 function generate(){const chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';const bytes=crypto.getRandomValues(new Uint8Array(24));const p=Array.from(bytes,b=>chars[b%chars.length]).join('');onPassword(p);onConfirm(p);setShow(true)}
 return <div className="password-fields">
  <label htmlFor={id+'-password'}>Password</label><div className="password-input"><input id={id+'-password'} type={show?'text':'password'} required minLength={15} maxLength={128} autoComplete="new-password" value={password} onChange={e=>onPassword(e.target.value)}/><button type="button" className="secondary" onClick={()=>setShow(!show)}>{show?'Hide':'Show'}</button></div>
  <div className="password-meter" aria-label={'Password requirements '+count+' of '+checks.length}>{checks.map((c,i)=><span key={i} className={password&&i<count?'filled':''}/>)}</div>
  <ul className="password-checks">{checks.map(c=><li key={c.label} className={password&&c.ok?'passed':''}>{password&&c.ok?'✓':'○'} {c.label}</li>)}</ul>
  <button type="button" className="link generate-password" onClick={generate}>Generate a strong password</button>
  <label htmlFor={id+'-confirm'}>Confirm password<input id={id+'-confirm'} type={show?'text':'password'} required autoComplete="new-password" maxLength={128} value={confirm} onChange={e=>onConfirm(e.target.value)} aria-invalid={!!confirm&&confirm!==password}/></label>
  {confirm&&<small role="status" className={confirm===password?'password-match':'password-mismatch'}>{confirm===password?'✓ Passwords match':'Passwords do not match'}</small>}
 </div>
}

export default function SecuritySettings({token,profile,available,api,onToken}:{token:string;profile:any;available:boolean;api:(path:string,token:string,method?:string,body?:unknown)=>Promise<any>;onToken:(t:string)=>void}){
 const [action,setAction]=useState<'enroll'|'disable'|'password'|null>(null),[current,setCurrent]=useState(''),[code,setCode]=useState(''),[setup,setSetup]=useState<any>(null),[recovery,setRecovery]=useState<string[]>([]),[next,setNext]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 function clear(){setCurrent('');setCode('');setNext('');setConfirm('');setSetup(null);setAction(null);setError('')}
 async function submit(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');
  try{
   if(action==='enroll'&&!setup){setSetup(await api('/api/auth/mfa/setup',token,'POST',{password:current||undefined}));setCurrent('');return}
   const result=action==='enroll'?await api('/api/auth/mfa/enable',token,'POST',{challenge:setup.challenge,code}):action==='disable'?await api('/api/auth/mfa/disable',token,'POST',{password:current||undefined,code}):await api('/api/auth/mfa/change-password',token,'POST',{password:current,new_password:next,confirm_password:confirm,code});
   if(result.recovery_codes)setRecovery(result.recovery_codes);onToken(result.token);setNotice(action==='enroll'?'Two-step verification enabled. Other sessions were signed out.':action==='disable'?'Two-step verification disabled. Other sessions were signed out.':'Password updated. Other sessions were signed out.');clear()
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 if(profile.is_eval)return null;
 return <div className="settings-card security-card"><div className="security-heading"><div><h3>Account security</h3><small>Protect access to your orders and MCP tools.</small></div><span className={'pill '+(profile.mfa_enabled?'security-on':'')}>{profile.mfa_enabled?'2FA enabled':'2FA off'}</span></div>
  {notice&&<p role="status" className="google-verified">{notice}</p>}
  {!!recovery.length&&<div className="recovery-panel"><h4>Save your recovery codes now</h4><p>Each code works once if you lose your authenticator. These will not be shown again.</p><div className="recovery-grid">{recovery.map(c=><code key={c}>{c}</code>)}</div><button type="button" className="secondary" onClick={()=>{const a=document.createElement('a');const url=URL.createObjectURL(new Blob([recovery.join('\n')],{type:'text/plain'}));a.href=url;a.download='twiggy-recovery-codes.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}>Download recovery codes</button><button type="button" className="link" onClick={()=>setRecovery([])}>I saved my codes</button></div>}
  {!action&&<><p>Use Google Authenticator or another compatible app to generate your six-digit sign-in codes.</p>{available?<button className="secondary" onClick={()=>{setNotice('');setAction(profile.mfa_enabled?'disable':'enroll')}}>{profile.mfa_enabled?'Manage / disable authenticator':'Set up authenticator app'}</button>:<small>Authenticator setup requires server configuration.</small>}{profile.has_password&&<button className="secondary" onClick={()=>{setNotice('');setAction('password')}}>Change password</button>}</>}
  {action&&<form onSubmit={submit}>
   <h4>{action==='enroll'?'Set up two-step verification':action==='disable'?'Disable two-step verification':'Change password'}</h4>
   {!setup&&profile.has_password&&<label>Current password<input type="password" required autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)}/></label>}
   {!setup&&!profile.has_password&&<small>You must have signed in with Google in the last five minutes.</small>}
   {setup&&<div className="qr-setup"><ol><li>Open Google Authenticator on your phone.</li><li>Tap + and choose Scan a QR code.</li><li>Enter the six-digit code from the app.</li></ol><img src={setup.qr} alt="Scan this private authenticator setup QR code" width={240} height={240}/><details><summary>Can’t scan? Enter a setup key</summary><code>{setup.manual_key}</code></details><small>Setup expires after ten minutes. Keep this key private.</small></div>}
   {action==='password'&&<PasswordFields password={next} confirm={confirm} onPassword={setNext} onConfirm={setConfirm} id="change"/>}
   {(setup||action==='disable'||(action==='password'&&profile.mfa_enabled))&&<label>{setup?'Six-digit authenticator code':'Authenticator or recovery code'}<input required autoComplete="one-time-code" inputMode={setup?'numeric':'text'} maxLength={setup?6:32} value={code} onChange={e=>setCode(e.target.value)} pattern={setup?'[0-9]{6}':undefined}/></label>}
   <button className="primary" disabled={busy||(action==='password'&&(!strongPassword(next)||next!==confirm))}>{busy?'Please wait…':action==='enroll'?(setup?'Verify and enable':'Continue'):action==='disable'?'Disable authenticator':'Save new password'}</button><button type="button" className="link" disabled={busy} onClick={clear}>Cancel</button>
  </form>}{error&&<p className="error" role="alert">{error}</p>}
 </div>
}
